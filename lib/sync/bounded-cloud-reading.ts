/** Read-only scheduling. Never use this helper for event writers or outbox drains. */
export const CLOUD_READ_PAGE_SIZE = 500;

export async function readCloudPages<T>(
  readPage: (start: number, end: number) => Promise<T[]>,
  options: { assertActive?: () => void; onPage?: (count: number) => void; concurrency?: 1 | 2; pageSize?: number } = {},
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = options.pageSize ?? CLOUD_READ_PAGE_SIZE;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) throw new Error('Invalid cloud page size');
  // Small accounts still use one request. Only a full first page enables lookahead.
  for (let offset = 0; ; ) {
    const concurrency = offset === 0 ? 1 : options.concurrency ?? 2;
    options.assertActive?.();
    const pages = await Promise.allSettled(Array.from({ length: concurrency }, async (_, index) => {
      options.assertActive?.();
      const start = offset + index * pageSize;
      return readPage(start, start + pageSize - 1);
    }));
    options.assertActive?.();
    for (const page of pages) if (page.status === 'rejected') throw page.reason;
    for (const page of pages) {
      if (page.status !== 'fulfilled') continue;
      if (page.value.length > pageSize) throw new Error('Invalid cloud page size');
      rows.push(...page.value);
      options.onPage?.(rows.length);
      if (page.value.length < pageSize) return rows;
    }
    offset += concurrency * pageSize;
  }
}

/** Keep URL filters bounded and at most two read requests in flight. */
export async function readCloudIdBatches<T>(ids: readonly string[], read: (ids: string[]) => Promise<T[]>, assertActive: () => void): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; offset < ids.length; offset += 200) {
    assertActive();
    const groups = [ids.slice(offset, offset + 100), ids.slice(offset + 100, offset + 200)].filter(group => group.length);
    const results = await Promise.allSettled(groups.map(async group => read(group)));
    assertActive();
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    for (const result of results) if (result.status === 'fulfilled') rows.push(...result.value);
  }
  return rows;
}

export interface CountedCloudPage<T> { rows: T[]; count: number | null }

/** Exact count fixes the remaining segment offsets, so they can be read two
 * at a time without ever requesting an empty terminal page. Segment width is
 * the actual length of the page that revealed the count, because the server
 * may cap a page below the requested range. A later short page leaves a gap
 * that is repaired serially by actual returned rows; an over-long page is
 * sliced to its segment so segments never overlap. Without a count, fall
 * back to serial advance-by-actual-rows and require an empty terminal page.
 * Reject changing counts rather than checkpointing an observed partial set. */
export async function readOwnerCountedPages<T>(
  readPage: (start: number, end: number) => Promise<CountedCloudPage<T>>,
  options: { pageSize: number; assertActive?: () => void; onPage?: (count: number) => void },
): Promise<T[]> {
  const rows: T[] = [];
  let expected: number | null = null;
  const acceptCount = (page: CountedCloudPage<T>) => {
    if (page.rows.length > options.pageSize) throw new Error('Invalid cloud page size');
    if (page.count != null) {
      if (!Number.isSafeInteger(page.count) || page.count < 0 || (expected != null && expected !== page.count)) throw new Error('Owner cloud history count changed');
      expected = page.count;
    }
  };
  const readAt = async (start: number) => {
    options.assertActive?.();
    const page = await readPage(start, start + options.pageSize - 1);
    options.assertActive?.();
    acceptCount(page);
    return page;
  };
  // Serial phase: until an exact count is known or the history ends. This is
  // also the whole read when the count stays unavailable.
  let stride = 0;
  for (;;) {
    const page = await readAt(rows.length);
    stride = page.rows.length;
    rows.push(...page.rows);
    options.onPage?.(rows.length);
    if (expected != null && rows.length > expected) throw new Error('Owner cloud history count exceeded');
    if (expected != null && rows.length === expected) return rows;
    if (!page.rows.length) {
      if (expected != null) throw new Error('Owner cloud history truncated');
      return rows;
    }
    if (expected != null) break;
  }
  const total: number = expected;
  const starts: number[] = [];
  for (let start = rows.length; start < total; start += stride) starts.push(start);
  for (let offset = 0; offset < starts.length; offset += 2) {
    const batch = starts.slice(offset, offset + 2);
    options.assertActive?.();
    const pages = await Promise.allSettled(batch.map(async start => readAt(start)));
    options.assertActive?.();
    for (const page of pages) if (page.status === 'rejected') throw page.reason;
    for (let index = 0; index < batch.length; index++) {
      const page = pages[index];
      if (page.status !== 'fulfilled') continue;
      const segmentEnd = Math.min(batch[index] + stride, total);
      rows.push(...page.value.rows.slice(0, segmentEnd - batch[index]));
      options.onPage?.(rows.length);
      // Repair a short page serially, advancing by actual returned rows.
      while (rows.length < segmentEnd) {
        const repair = await readAt(rows.length);
        if (!repair.rows.length) throw new Error('Owner cloud history truncated');
        rows.push(...repair.rows.slice(0, segmentEnd - rows.length));
        options.onPage?.(rows.length);
      }
    }
  }
  if (rows.length !== total) throw new Error('Owner cloud history truncated');
  return rows;
}

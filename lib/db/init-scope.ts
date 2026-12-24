/**
 * PNR: session-scoped database initialization cache.
 *
 * The full integrity check reads every local table, so re-running it on
 * every page mount stalls navigation. Within one authenticated session the
 * check only needs to run once per identity; repeat page entries reuse the
 * in-flight promise / successful result.
 *
 * Safety contract (PNR R01-R08):
 * - The cache key binds the actual user, the data owner and the integrity
 *   profile. A different account or owner never reuses another key's result.
 * - `invalidateDatabaseInitCache()` starts a new generation: every cached
 *   entry is dropped, and a promise from an older generation that settles
 *   late can neither publish nor evict entries of the new generation.
 * - Failures are never cached as success: once a failed run settles, its
 *   entry is removed so the next caller retries the real check.
 * - Callers without a complete identity must not use this cache at all
 *   (see initializeDatabaseSafely); they always run the real check.
 */

export interface DatabaseInitIdentity {
  /** Authenticated user id. */
  userId: string;
  /** Owner of the local data scope (the user themself, or the staff owner). */
  ownerId: string;
  /** Integrity profile: 'owner_full' | 'staff_scoped'. */
  profile: string;
}

interface InitEntry<T> {
  generation: number;
  promise: Promise<T>;
}

let generation = 0;
const entries = new Map<string, InitEntry<unknown>>();

export function databaseInitGeneration(): number {
  return generation;
}

export function databaseInitCacheKey(identity: DatabaseInitIdentity): string {
  return `${identity.profile}:${identity.userId}:${identity.ownerId}`;
}

/**
 * Start a new generation. Called on sign-out, identity/role switch, data
 * import/restore and local-data clearing, so the next page entry re-runs
 * initialization (including the dates migration) against the new data.
 */
export function invalidateDatabaseInitCache(): void {
  generation += 1;
  entries.clear();
}

/**
 * Run `run` once per identity per generation. Concurrent and repeat callers
 * with the same identity share the same promise; a settled failure is
 * evicted so a later caller retries instead of replaying the failure.
 */
export function runCachedDatabaseInit<T extends { ok: boolean }>(
  identity: DatabaseInitIdentity,
  run: () => Promise<T>,
): Promise<T> {
  const key = databaseInitCacheKey(identity);
  const existing = entries.get(key) as InitEntry<T> | undefined;
  if (existing && existing.generation === generation) {
    return existing.promise;
  }

  const entry: InitEntry<T> = {
    generation,
    promise: (async () => run())(),
  };
  entries.set(key, entry as InitEntry<unknown>);

  const evictIfFailed = (failed: boolean) => {
    // Only evict our own entry: if invalidation already replaced it, a late
    // settle from the old generation must not touch the new generation.
    if (failed && entries.get(key) === (entry as InitEntry<unknown>)) {
      entries.delete(key);
    }
  };
  entry.promise.then(
    (result) => evictIfFailed(!result.ok),
    () => evictIfFailed(true),
  );

  return entry.promise;
}

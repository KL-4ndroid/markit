import assert from 'node:assert/strict';
import {
  databaseInitCacheKey,
  invalidateDatabaseInitCache,
  runCachedDatabaseInit,
  type DatabaseInitIdentity,
} from '../lib/db/init-scope';

const ownerA: DatabaseInitIdentity = { userId: 'user-a', ownerId: 'user-a', profile: 'owner_full' };
const ownerB: DatabaseInitIdentity = { userId: 'user-b', ownerId: 'user-b', profile: 'owner_full' };
const staffOfA: DatabaseInitIdentity = { userId: 'staff-1', ownerId: 'user-a', profile: 'staff_scoped' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

async function main() {
  // Same identity: concurrent + repeat callers share one run.
  invalidateDatabaseInitCache();
  let runs = 0;
  const gate = deferred<{ ok: boolean }>();
  const run = () => { runs += 1; return gate.promise; };
  const first = runCachedDatabaseInit(ownerA, run);
  const second = runCachedDatabaseInit(ownerA, run);
  assert.equal(first, second);
  gate.resolve({ ok: true });
  assert.deepEqual(await first, { ok: true });
  assert.deepEqual(await runCachedDatabaseInit(ownerA, run), { ok: true });
  assert.equal(runs, 1, 'repeat entry must not re-run the integrity check');

  // Different account / staff scope never reuse another identity's result.
  let otherRuns = 0;
  const otherRun = async () => { otherRuns += 1; return { ok: true }; };
  await runCachedDatabaseInit(ownerB, otherRun);
  await runCachedDatabaseInit(staffOfA, otherRun);
  assert.equal(otherRuns, 2);
  assert.notEqual(databaseInitCacheKey(ownerA), databaseInitCacheKey(ownerB));
  assert.notEqual(databaseInitCacheKey(ownerA), databaseInitCacheKey(staffOfA));

  // Failure is not cached: the next caller retries the real check.
  invalidateDatabaseInitCache();
  let attempts = 0;
  const flaky = async () => { attempts += 1; return { ok: attempts > 1 }; };
  assert.deepEqual(await runCachedDatabaseInit(ownerA, flaky), { ok: false });
  assert.deepEqual(await runCachedDatabaseInit(ownerA, flaky), { ok: true });
  assert.equal(attempts, 2);

  // Invalidation (sign-out / import / clear) forces a fresh run.
  invalidateDatabaseInitCache();
  let genRuns = 0;
  const genRun = async () => { genRuns += 1; return { ok: true }; };
  await runCachedDatabaseInit(ownerA, genRun);
  invalidateDatabaseInitCache();
  await runCachedDatabaseInit(ownerA, genRun);
  assert.equal(genRuns, 2);

  // A late-settling promise from an old generation must not evict or
  // overwrite the new generation's entry (identity-switch race, R02).
  invalidateDatabaseInitCache();
  const staleGate = deferred<{ ok: boolean }>();
  const stale = runCachedDatabaseInit(ownerA, () => staleGate.promise);
  invalidateDatabaseInitCache();
  let freshRuns = 0;
  const fresh = runCachedDatabaseInit(ownerA, async () => { freshRuns += 1; return { ok: true }; });
  assert.deepEqual(await fresh, { ok: true });
  staleGate.resolve({ ok: false }); // old generation fails late
  assert.deepEqual(await stale, { ok: false });
  // New generation's cached success survives the stale failure.
  assert.deepEqual(
    await runCachedDatabaseInit(ownerA, async () => { freshRuns += 1; return { ok: true }; }),
    { ok: true },
  );
  assert.equal(freshRuns, 1, 'stale settle must not evict the new generation');

  console.log('db-init-scope: all assertions passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import assert from 'node:assert/strict';
import { installSessionStatePort } from '../lib/platform/session-state-capability';
import { marketListStateKey, readMarketListState, writeMarketListState, clampMarketListScroll } from '../lib/markets/market-list-return-state';

const values = new Map<string, string>();
const restore = installSessionStatePort({ read: key => values.get(key) ?? null, write: (key, value) => { values.set(key, value); } });
try {
  const key = marketListStateKey('actor-a', 'owner-a', 'owner');
  const state = { view: 'preparing', preparationFilter: 'payment_due', searchQuery: '聖誕市集', scrollY: 670 } as const;
  values.set('market-list:return-state:v1', JSON.stringify(state));
  assert.equal(readMarketListState(key), null, 'never adopt an unscoped search');
  writeMarketListState(key, state);
  assert.deepEqual(readMarketListState(key), state);
  for (const other of [
    marketListStateKey('actor-b', 'owner-a', 'owner'),
    marketListStateKey('actor-a', 'owner-b', 'owner'),
    marketListStateKey('actor-a', 'owner-a', 'staff:viewer'),
  ]) assert.equal(readMarketListState(other), null);
  assert.notEqual(marketListStateKey('a:b', 'c', 'owner'), marketListStateKey('a', 'b:c', 'owner'));
  assert.notEqual(marketListStateKey('a', 'b', 'staff:viewer'), marketListStateKey('a', 'b', 'staff:manager'));
  for (const malformed of ['{', 'null', '{"view":"unknown"}']) {
    values.set(key, malformed);
    assert.equal(readMarketListState(key), null);
  }
  values.set(key, JSON.stringify({view:'ended',preparationFilter:'bad',searchQuery:42,scrollY:-3}));
  assert.deepEqual(readMarketListState(key), {view:'ended',preparationFilter:'all',searchQuery:'',scrollY:0});
  assert.equal(clampMarketListScroll(670, 2000, 500), 670);
  assert.equal(clampMarketListScroll(670, 700, 500), 200);
  assert.equal(clampMarketListScroll(670, 100, 500), 0);
  assert.equal(clampMarketListScroll(-3, 1000, 500), 0);
  assert.equal(clampMarketListScroll(Infinity, 1000, 500), 0);
} finally { restore(); }
const blocked = installSessionStatePort({read: () => { throw Error('blocked'); }, write: () => { throw Error('blocked'); }});
try {
  assert.equal(readMarketListState('blocked'), null);
  assert.doesNotThrow(() => writeMarketListState('blocked', {view:'active',preparationFilter:'all',searchQuery:'',scrollY:0}));
} finally { blocked(); }
console.log('PASS scoped market list return state and scroll bounds');

import test from 'node:test';
import assert from 'node:assert/strict';
import { initialPreview, nextPreview } from '../app/design-preview/login/flow.mjs';

const run = (...actions) => actions.reduce(nextPreview, initialPreview());
test('first-use preview requires confirmation and setup before code', () => {
  assert.equal(run('continue').step, 'consent');
  assert.equal(run('continue', 'demo-success').step, 'consent');
  assert.equal(run('continue', 'confirm').step, 'setup');
  assert.equal(run('continue', 'confirm', 'demo-success').step, 'setup');
  assert.equal(run('continue', 'confirm', 'continue').step, 'code');
  assert.equal(run('continue', 'confirm', 'continue', 'demo-success').step, 'finished');
});
test('returning preview skips enrollment', () => {
  assert.deepEqual(run('returning', 'continue'), { scenario: 'returning', step: 'code' });
  assert.equal(run('returning', 'continue', 'demo-success').step, 'finished');
});
test('failure, expiry and cancellation reset only to account preview', () => {
  for (const action of ['demo-failure', 'demo-expiry']) {
    const state = run('returning', 'continue', action);
    assert.equal(state.step, action === 'demo-failure' ? 'failed' : 'expired');
    assert.equal(nextPreview(state, 'demo-success'), state);
    assert.deepEqual(nextPreview(state, 'reset'), { scenario: 'returning', step: 'account' });
  }
  assert.deepEqual(run('continue', 'reset'), initialPreview());
});
test('no credential, role or authorization state is created', () => {
  const state = run('returning', 'continue', 'demo-success');
  assert.deepEqual(Object.keys(state).sort(), ['scenario', 'step']);
  assert.equal(nextPreview(state, 'admin'), state);
});

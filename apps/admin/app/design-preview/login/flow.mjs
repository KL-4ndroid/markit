// Pure, synthetic preview transitions. This is not an authentication flow.
/** @typedef {'first'|'returning'} Scenario */
/** @typedef {'account'|'consent'|'setup'|'code'|'failed'|'expired'|'finished'} Step */
/** @typedef {{scenario: Scenario, step: Step}} State */
/** @returns {State} */
export function initialPreview() { return { scenario: 'first', step: 'account' }; }
/** @param {State} state @param {string} action @returns {State} */
export function nextPreview(state, action) {
  const { step, scenario } = state;
  if (action === 'reset') return { scenario, step: 'account' };
  if (step === 'account') {
    if (action === 'first' || action === 'returning') return { scenario: action, step };
    if (action === 'continue') return { scenario, step: scenario === 'first' ? 'consent' : 'code' };
  }
  if (step === 'consent' && action === 'confirm') return { scenario, step: 'setup' };
  if (step === 'setup' && action === 'continue') return { scenario, step: 'code' };
  if (step === 'code') {
    if (action === 'demo-success') return { scenario, step: 'finished' };
    if (action === 'demo-failure') return { scenario, step: 'failed' };
    if (action === 'demo-expiry') return { scenario, step: 'expired' };
  }
  return state;
}

// Called inside the app. Observe the real form and navigation, never force a route.
export function drive(step) {
  const state = window.__probe;
  if (!state || !document.body || document.readyState !== 'complete') return 'loading';
  if (state.errors.length) return 'error_' + state.errors[0];
  if (window.Capacitor?.getPlatform?.() !== 'ios' || !window.Capacitor.isNativePlatform()) return 'bridge';
  const visible = node => node && node.getClientRects().length > 0;
  const email = document.querySelector('input[name="email"]');
  const password = document.querySelector('input[name="password"]');
  const text = document.body.innerText;
  if (/安裝拾光日子|加到主畫面|加入主畫面/.test(text)) return 'error_install';
  if (step === 0) {
    if (!visible(email) || !visible(password)) {
      const open = [...document.querySelectorAll('button')].find(b => visible(b) && b.innerText.trim() === '開始使用');
      if (open && (!state.opened || Date.now() - state.opened > 1500)) {
        state.opened = Date.now();
        open.click();
      }
      return open ? 'opening' : 'welcome';
    }
    if (email.value || password.value) return 'error_prefill';
    return visible(email.form?.querySelector('button[type=submit]')) ? 'ready' : 'form';
  }
  if (step === 1 && visible(email) && visible(password)) {
    if (!state.filled) {
      state.filled = true;
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (const [field, value] of [[email, 'owner@fixture.invalid'], [password, 'local-probe-only']]) {
        set.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return 'filled';
    }
    const submit = email.form?.querySelector('button[type=submit]');
    if (!submit || submit.disabled) return 'submit';
    if (!state.submitted) {
      state.submitted = true;
      submit.click();
    }
    return 'authenticating';
  }
  if (step === 1) {
    if (!state.signedIn || !state.plan) return 'account';
    sessionStorage.setItem('fixture-account-verified', 'yes');
  }
  if (sessionStorage.getItem('fixture-account-verified') !== 'yes') return 'error_session';
  const screens = [
    ['/', '今天沒有排定市集', '查看市集安排'],
    ['/markets/', '新增營業', '尚無已結束的市集'],
    ['/products/', '新增商品', '這個分類目前沒有商品'],
    ['/analytics/', '分析範圍', '目前範圍沒有可分析的市集'],
  ];
  const [path, primary, secondary] = screens[step - 1];
  const link = [...document.querySelectorAll('nav[aria-label="主要導覽"] a')]
    .find(a => a.pathname === path && visible(a));
  if (!link) return 'navigation';
  if (location.pathname !== path) {
    if (step > 1 && location.pathname === screens[step - 2][0] && state.clicked !== step) {
      state.clicked = step;
      link.click();
    }
    return 'navigating';
  }
  if (link.getAttribute('aria-current') !== 'page') return 'selection';
  if (visible(document.querySelector('[role=dialog],dialog[open]'))) return 'dialog';
  if (!text.includes(primary) || !text.includes(secondary)) return 'content';
  return 'ready';
}

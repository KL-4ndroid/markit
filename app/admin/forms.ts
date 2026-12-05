import type { submitAdminAuth } from '../../apps/admin/contracts/admin-auth-client';

const password = '<h2>管理員登入</h2><form method="post"><input type="hidden" name="action" value="begin"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><button>登入</button></form>';
const confirm = '<h2>設定驗證器</h2><p>首次綁定可能使此帳號其他工作階段登出。</p><form method="post"><button name="action" value="enroll">確認設定</button></form>';
const prepare = '<h2>雙重驗證</h2><form method="post"><button name="action" value="challenge">繼續驗證</button></form>';

export function renderAdminAuthForm(stage: unknown, secret?: unknown) {
  if (stage === 'mfa_required') return prepare;
  if (stage === 'mfa_enrollment_required' || stage === 'confirm_enrollment') return confirm;
  if (stage === 'challenge_required') {
    const setup = typeof secret === 'string' && /^[A-Z2-7]{16,128}$/i.test(secret)
      ? `<p>驗證器設定金鑰 <code id="enrollment-secret">${secret}</code></p>` : '';
    return `<h2>輸入驗證碼</h2>${setup}<form method="post"><input type="hidden" name="action" value="complete"><label for="code">驗證碼</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required><button>驗證</button></form>`;
  }
  return password;
}

export function readAdminAuthForm(form: URLSearchParams): Parameters<typeof submitAdminAuth>[0] | null {
  switch (form.get('action')) {
    case 'begin': {
      const email = form.get('email');
      const password = form.get('password');
      return form.size === 3 && email && password ? {action:'begin', email, password} : null;
    }
    case 'discard': return form.size === 1 ? {action:'logout'} : null;
    case 'challenge': return form.size === 1 ? {action:'prepare', confirmEnrollment:false} : null;
    case 'enroll': return form.size === 1 ? {action:'prepare', confirmEnrollment:true} : null;
    case 'complete': {
      const code = form.get('code');
      return form.size === 2 && code ? {action:'complete', code} : null;
    }
    default: return null;
  }
}

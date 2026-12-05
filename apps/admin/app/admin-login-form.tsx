'use client';

import React, { useEffect, useRef, useState, type FormEvent } from 'react';
import { submitAdminAuth } from '../contracts/admin-auth-client';

type Stage = 'password' | 'prepare' | 'consent' | 'code' | 'signed_in';
const headings: Record<Stage, string> = {
  password: '管理員登入', prepare: '雙重驗證', consent: '設定驗證器', code: '輸入驗證碼', signed_in: '已登入',
};

/** Mount only from a reviewed Admin runtime. The current routes do not mount it. */
export function AdminLoginForm() {
  const [stage, setStage] = useState<Stage>('password');
  const [message, setMessage] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const inFlight = useRef(false);
  useEffect(() => { heading.current?.focus(); }, [stage]);

  async function submit(action: Parameters<typeof submitAdminAuth>[0]) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setSecret('');
    try {
      const result = await submitAdminAuth(action);
      if (!result.ok) {
        switch (result.reason) {
          case 'denied':
            setStage('password');
            setMessage('無法完成驗證，請重新登入。');
            break;
          case 'already_signed_in':
            setStage('signed_in');
            setMessage('已有管理員工作階段，可先登出再重試。');
            break;
          case 'rate_limited':
            if (action.action === 'complete') setStage('password');
            setMessage('操作次數過多，請稍後再試。');
            break;
          case 'unavailable':
            if (action.action !== 'logout') setStage('password');
            setMessage('管理後台目前無法確認操作結果，請稍後再試。');
        }
        return;
      }
      if (result.step === 'mfa_required') setStage('prepare');
      if (result.step === 'mfa_enrollment_required' || result.step === 'confirm_enrollment') setStage('consent');
      if (result.step === 'challenge_required') {
        setSecret(result.enrollmentSecret ?? '');
        setStage('code');
        if (action.action === 'complete') setMessage('驗證未通過，請等下一組六位數驗證碼再試。');
        else if (action.action === 'prepare' && action.confirmEnrollment && !result.enrollmentSecret)
          setMessage('已有尚未完成的驗證器設定，請使用先前新增的驗證器。');
      }
      if (result.step === 'signed_in') setStage('signed_in');
      if (result.step === 'signed_out') setStage('password');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    event.currentTarget.reset();
    void submit({ action: 'begin', email: String(data.get('email') ?? ''), password: String(data.get('password') ?? '') });
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    event.currentTarget.reset();
    void submit({ action: 'complete', code: String(data.get('code') ?? '') });
  }

  return (
    <section className="access-card" aria-labelledby="admin-login-heading" aria-busy={busy}>
      <h1 id="admin-login-heading" ref={heading} tabIndex={-1}>{headings[stage]}</h1>
      {message && <p role="alert">{message}</p>}
      {stage === 'password' && <form method="post" action="/api/admin/v1/auth" onSubmit={submitPassword}>
        <fieldset disabled={busy}>
          <label>帳號 <input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
          <label>密碼 <input name="password" type="password" autoComplete="current-password" required maxLength={1024} /></label>
          <button type="submit">登入</button>
        </fieldset>
      </form>}
      {stage === 'prepare' && <button type="button" disabled={busy}
        onClick={() => void submit({ action: 'prepare', confirmEnrollment: false })}>進行驗證</button>}
      {stage === 'consent' && <>
        <p>首次完成驗證器設定後，其他裝置可能需要重新登入。確認後會顯示手動設定金鑰。</p>
        <button type="button" disabled={busy}
          onClick={() => void submit({ action: 'prepare', confirmEnrollment: true })}>確認設定</button>
      </>}
      {stage === 'code' && <>
        {secret && <p>在驗證器新增時間型動態碼帳號，輸入設定金鑰 <code>{secret}</code></p>}
        <form method="post" action="/api/admin/v1/auth" onSubmit={submitCode}>
          <fieldset disabled={busy}>
            <label>六位數動態碼 <input name="code" type="text" inputMode="numeric"
              autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
            <button type="submit">確認驗證碼</button>
          </fieldset>
        </form>
      </>}
      {stage !== 'password' && <button type="button" disabled={busy}
        onClick={() => void submit({ action: 'logout' })}>{stage === 'signed_in' ? '登出' : '取消登入'}</button>}
    </section>
  );
}

'use client';

import React, { Component } from 'react';
import { initialPreview, nextPreview } from './flow.mjs';

type State = ReturnType<typeof initialPreview>;
const headings: Record<State['step'], string> = {
  account: '管理員登入', consent: '首次設定雙重驗證', setup: '設定手機驗證器',
  code: '雙重驗證', failed: '驗證未完成', expired: '驗證已逾時', finished: '預覽流程完成',
};

// No input accepting credentials, form submission, API, provider SDK, storage,
// or permission changes. The buttons only illustrate the user experience.
export class LoginPreview extends Component<Record<string, never>, State> {
  state = initialPreview();
  private heading: HTMLHeadingElement | null = null;

  componentDidUpdate(_previousProps: Record<string, never>, previousState: State) {
    if (previousState.step !== this.state.step) this.heading?.focus();
  }

  private advance = (action: string) => {
    this.setState(previous => nextPreview(previous, action));
  };

  render() {
    const { step, scenario } = this.state;
    const first = scenario === 'first';
    const position = step === 'account' ? 1 : step === 'finished' ? 3 : 2;
    const resetLabel = step === 'finished' ? '回到登入預覽' : '重新開始';
    return (
      <div className="access-page login-demo-page" data-preview="STALLIGHT_ADMIN_LOGIN_PREVIEW_A01_02">
        <a className="skip-link" href="#login-preview-main">跳至主要內容</a>
        <main id="login-preview-main" tabIndex={-1} className="access-card login-demo" aria-labelledby="login-preview-title">
          <div className="login-demo-brand"><span className="brand-mark" aria-hidden="true">拾</span><span className="pill">本機設計預覽</span></div>
          <p className="eyebrow">STALLIGHT DAYS · ADMIN</p>
          <p className="fine-print">步驟 {position} / 3 · {first ? '首次設定' : '日常登入'}</p>
          <h1 id="login-preview-title" tabIndex={-1} ref={element => { this.heading = element; }}>{headings[step]}</h1>
          <p className="login-demo-notice">僅供介面驗收，不會連接帳號或建立管理員權限。請勿使用真實憑證。</p>
          {step === 'account' && <section className="login-demo-stack" aria-label="登入情境">
            <p className="muted">使用原有拾光日子帳號的登入體驗示意。</p>
            <div className="login-demo-options" role="group" aria-label="選擇預覽情境">
              <button type="button" aria-pressed={first} onClick={() => this.advance('first')}>首次設定</button>
              <button type="button" aria-pressed={!first} onClick={() => this.advance('returning')}>日常登入</button>
            </div>
            <dl className="login-demo-fields"><div><dt>Email（示意）</dt><dd>fixture@example.invalid</dd></div><div><dt>既有密碼（示意）</dt><dd aria-label="隱藏的示意值">••••••••</dd></div></dl>
            <button className="login-demo-primary" type="button" onClick={() => this.advance('continue')}>預覽下一步</button>
          </section>}
          {step === 'consent' && <section className="login-demo-stack" aria-label="首次設定確認">
            <p>正式使用時，需先確認手機可使用驗證器。首次完成驗證器綁定可能使同帳號其他裝置登出，請確認能重新登入原有 App。</p>
            <button className="login-demo-primary" type="button" onClick={() => this.advance('confirm')}>確認並預覽設定</button>
            <button className="login-demo-secondary" type="button" onClick={() => this.advance('reset')}>取消設定</button>
          </section>}
          {step === 'setup' && <section className="login-demo-stack" aria-label="驗證器設定示意">
            <div className="login-demo-placeholder" aria-label="設定資訊示意區">正式流程的設定資訊將顯示於此<br /><small>本預覽不產生 QR Code 或設定密鑰</small></div>
            <p>在正式環境中，依指示加入驗證器，再進行動態碼確認。</p>
            <button className="login-demo-primary" type="button" onClick={() => this.advance('continue')}>預覽驗證步驟</button>
          </section>}
          {step === 'code' && <section className="login-demo-stack" aria-label="動態碼驗證示意">
            <p>正式使用時，從手機驗證器取得六位數動態碼。</p>
            <div className="login-demo-code" aria-label="六位數示意，非真實驗證碼">{Array.from({length:6},(_,i) => <span key={i} aria-hidden="true">–</span>)}</div>
            <button className="login-demo-primary" type="button" onClick={() => this.advance('demo-success')}>演示驗證成功</button>
            <div className="login-demo-options"><button type="button" onClick={() => this.advance('demo-failure')}>演示驗證失敗</button><button type="button" onClick={() => this.advance('demo-expiry')}>演示逾時</button></div>
          </section>}
          {(step === 'failed' || step === 'expired') && <section className="login-demo-stack" role="status">
            <p>{step === 'failed' ? '驗證未完成，請重新開始登入。' : '登入暫存已失效，請重新開始登入。'}</p>
            <p className="fine-print">示意狀態，沒有發出任何驗證請求。</p>
          </section>}
          {step === 'finished' && <section className="login-demo-stack" role="status">
            <p>登入操作流程演示完畢。</p><p>未建立真正的工作階段、未授予權限，也沒有讀取營運資料。</p>
          </section>}
          {!['account','consent'].includes(step) && <button className="login-demo-secondary login-demo-reset" type="button" onClick={() => this.advance('reset')}>{resetLabel}</button>}
          <p className="fine-print login-demo-footer">拾光日子 · Admin Console · 僅供本機介面設計</p>
        </main>
      </div>
    );
  }
}

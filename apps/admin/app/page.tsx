// Until the dedicated identity and runtime gates pass, no private surface is rendered.
export const dynamic = 'force-dynamic';

export default function AdminUnavailable() {
  return (
    <main className="access-page" data-isolation="STALLIGHT_ADMIN_ISOLATION_A00_06_PAGE">
      <section className="access-card" aria-labelledby="access-title">
        <div className="brand-mark" aria-hidden="true">拾</div>
        <p className="eyebrow">STALLIGHT DAYS</p>
        <h1 id="access-title">平台營運管理中心</h1>
        <p className="muted">管理員專用的獨立工作空間</p>
        <div className="notice" role="status"><strong>尚未開放登入</strong><p>管理員身分與安全驗收尚未完成。此頁不會讀取任何帳號、營業或訂閱資料。</p></div>
        <p className="fine-print">拾光日子 · Admin Console</p>
      </section>
    </main>
  );
}

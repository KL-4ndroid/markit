const groups = [
  { label: '平台營運', items: ['營運總覽', '會員管理', '訂閱與帳務', '客服管理', '公告管理'] },
  { label: '產品與成長', items: ['成長分析', '產品分析', '內測管理', '功能發布', '行銷管理'] },
  { label: '系統維運', items: ['系統監控', '安全與稽核', '帳號生命週期', '資源與成本'] },
] as const;

const metrics = ['註冊帳號', '活躍品牌', '付費訂閱', '每月經常性收入'] as const;
const gates = [
  ['獨立建置', '已通過基準驗收'],
  ['管理員身分', '待實作'],
  ['資料來源', '未連接'],
  ['正式環境', '未啟用'],
] as const;

// Static illustration, not a dashboard reading live information or offering admin actions.
export function DesignPreview() {
  return (
    <div className="admin-shell" data-preview="STALLIGHT_ADMIN_DESIGN_PREVIEW_A01_01">
      <a className="skip-link" href="#workspace">跳至主要內容</a>
      <aside className="sidebar" aria-label="模組配置預覽">
        <div className="sidebar-brand"><span className="brand-mark" aria-hidden="true">拾</span><div><strong>拾光日子</strong><small>STALLIGHT DAYS</small></div></div>
        <p className="sidebar-caption">平台營運管理中心</p>
        {groups.map(group => (
          <section className="nav-group" key={group.label}>
            <h2>{group.label}</h2>
            <ul>{group.items.map(item => <li key={item} className={item === '營運總覽' ? 'nav-current' : ''}>{item}</li>)}</ul>
          </section>
        ))}
        <div className="sidebar-footer">V0.1 · 設計預覽</div>
      </aside>
      <main id="workspace" tabIndex={-1} className="workspace">
        <header className="topbar"><span>平台營運 / 營運總覽</span><span className="pill">本機預覽</span></header>
        <div className="workspace-content">
          <div className="preview-banner" role="status">設計預覽 · 非正式環境 · 無真實資料或管理操作</div>
          <div className="heading"><p className="eyebrow">OVERVIEW</p><h1>營運總覽</h1><p className="muted">掌握平台成長、會員使用情形及系統運作狀態。</p></div>
          <section aria-labelledby="metrics-title"><h2 id="metrics-title" className="section-title">核心指標</h2><div className="metric-grid">{metrics.map(label => <article className="metric-card" key={label}><h3>{label}</h3><p className="metric-value">—</p><small>尚未連接資料來源</small></article>)}</div></section>
          <div className="panel-grid">
            <section className="panel" aria-labelledby="trend-title"><h2 id="trend-title">平台成長趨勢</h2><div className="empty-state"><span aria-hidden="true" className="empty-icon">↗</span><strong>目前無可驗證的統計資料</strong><p>完成事件規格及資料來源驗收後顯示趨勢。</p></div></section>
            <section className="panel" aria-labelledby="readiness-title"><h2 id="readiness-title">開發與安全狀態</h2><dl className="gate-list">{gates.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p className="fine-print">以上為固定的設計示意，不是即時監控結果。</p></section>
          </div>
          <section className="panel" aria-labelledby="modules-title"><h2 id="modules-title">營運模組</h2><p className="muted">目前僅建立介面架構，各項模組將依發布閘門開放。</p><div className="module-grid">{groups.flatMap(g => g.items).map(item => <div className="module-tile" key={item}><span>{item}</span><small>未啟用</small></div>)}</div></section>
        </div>
        <footer className="workspace-footer">拾光日子 · 僅供本機介面開發</footer>
      </main>
    </div>
  );
}

// app/components/PageHeader.jsx
// Page title row of the admin redesign (December 2026): large title on the
// left, optional subtitle under it, actions (buttons / badge) on the right.
export default function PageHeader({ title, subtitle, children }) {
  return (
    <div className="tr-page-head">
      <div style={{ minWidth: 0 }}>
        <h1 className="tr-page-title">{title}</h1>
        {subtitle && <p className="tr-page-sub">{subtitle}</p>}
      </div>
      {children && <div className="tr-page-actions">{children}</div>}
      <style>{`
        .tr-page-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin:4px 0 4px}
        .tr-page-title{margin:0;font-size:24px;line-height:1.25;font-weight:700;color:#303030}
        .tr-page-sub{margin:4px 0 0;font-size:14px;line-height:1.4;color:#616161}
        .tr-page-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
      `}</style>
    </div>
  );
}

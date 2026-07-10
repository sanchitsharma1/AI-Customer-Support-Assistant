const PageHeader = ({ title, subtitle, children }) => (
  <div className="page-header">
    <div className="page-header-text">
      <h1 className="page-title">{title}</h1>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
    {children && <div className="page-header-actions">{children}</div>}
  </div>
);

export default PageHeader;
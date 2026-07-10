import PageHeader from './PageHeader';

const PageLayout = ({ title, subtitle, headerActions, children }) => (
  <div className="container page-layout">
    <PageHeader title={title} subtitle={subtitle}>
      {headerActions}
    </PageHeader>
    <div className="page-content">{children}</div>
  </div>
);

export default PageLayout;
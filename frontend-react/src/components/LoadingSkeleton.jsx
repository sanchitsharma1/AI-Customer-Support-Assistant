const LoadingSkeleton = ({ rows = 4, type = 'table' }) => {
  if (type === 'list') {
    return (
      <div className="skeleton-list">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="skeleton-list-item">
            <div className="skeleton skeleton-circle" />
            <div className="skeleton-list-content">
              <div className="skeleton skeleton-line skeleton-line-lg" />
              <div className="skeleton skeleton-line skeleton-line-sm" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="skeleton-table">
      <div className="skeleton skeleton-line skeleton-header" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton-table-row">
          <div className="skeleton skeleton-line" style={{ width: '30%' }} />
          <div className="skeleton skeleton-line" style={{ width: '20%' }} />
          <div className="skeleton skeleton-line" style={{ width: '35%', marginLeft: 'auto' }} />
        </div>
      ))}
    </div>
  );
};

export default LoadingSkeleton;
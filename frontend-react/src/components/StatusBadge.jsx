import { CheckCircle, Clock, AlertCircle, CircleDashed } from 'lucide-react';

const STATUS_CONFIG = {
  Ready: { icon: CheckCircle, className: 'status-ready', label: 'Ready' },
  Processing: { icon: Clock, className: 'status-processing', label: 'Processing' },
  Failed: { icon: AlertCircle, className: 'status-failed', label: 'Failed' },
  Pending: { icon: CircleDashed, className: 'status-pending', label: 'Pending' },
};

const StatusBadge = ({ status }) => {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.Pending;
  const Icon = config.icon;

  return (
    <span className={`status-badge ${config.className}`}>
      <Icon size={14} />
      {config.label}
    </span>
  );
};

export default StatusBadge;
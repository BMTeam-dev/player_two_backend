import type { ReportPriority, ReportStatus, UserStatus } from '../../../functions/src/types';
import { PRIORITY_LABELS, STATUS_SINGULAR, USER_STATUS_LABELS } from '../labels';

export const PriorityBadge = ({ priority }: { priority: ReportPriority | undefined }) => (
  <span className={`badge priority-${priority ?? 'normal'}`}>{PRIORITY_LABELS[priority ?? 'normal']}</span>
);

export const ReportStatusBadge = ({ status }: { status: ReportStatus }) => (
  <span className={`badge report-${status}`}>{STATUS_SINGULAR[status]}</span>
);

export const UserStatusBadge = ({ status }: { status: UserStatus | null }) =>
  status ? (
    <span className={`badge user-${status}`}>{USER_STATUS_LABELS[status]}</span>
  ) : (
    <span className="badge user-deleted">Conta excluída</span>
  );

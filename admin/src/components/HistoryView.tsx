import { Link } from 'react-router-dom';
import type { History } from '../api';
import { ACTION_LABELS, REASON_LABELS, TARGET_LABELS, formatDate } from '../labels';
import { PriorityBadge, ReportStatusBadge } from './Badges';

export function HistoryView({ history, emptyReports = 'Nenhuma outra denúncia.' }: { history: History; emptyReports?: string }) {
  return (
    <div className="history">
      <h3>Ações de moderação</h3>
      {history.actions.length === 0 ? (
        <p className="muted">Nenhuma ação até agora.</p>
      ) : (
        <ul className="timeline">
          {history.actions.map(a => (
            <li key={a.id}>
              <strong>{ACTION_LABELS[a.type]}</strong>
              {a.type === 'suspend' && a.until && <> até {formatDate(a.until)}</>}
              {a.reason && <> · {REASON_LABELS[a.reason]}</>}
              {a.automatic && <span className="muted"> · automática</span>}
              <div className="muted small">
                {formatDate(a.createdAt)}
                {a.type === 'suspend' && a.liftedAt != null && <> · encerrada em {formatDate(a.liftedAt)}</>}
                {a.type === 'suspend' && a.liftedAt == null && <> · em vigor</>}
              </div>
              {a.note && <div className="note">{a.note}</div>}
            </li>
          ))}
        </ul>
      )}

      <h3>Denúncias contra a pessoa</h3>
      {history.reports.length === 0 ? (
        <p className="muted">{emptyReports}</p>
      ) : (
        <ul className="timeline">
          {history.reports.map(({ report, reporter }) => (
            <li key={report.id}>
              <Link to={`/denuncias/${report.id}`}>
                <PriorityBadge priority={report.priority} /> {REASON_LABELS[report.reason]}
              </Link>{' '}
              <ReportStatusBadge status={report.status} />
              <div className="muted small">
                {TARGET_LABELS[report.targetType]} · por {reporter.displayName ?? 'conta excluída'} · {formatDate(report.createdAt)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

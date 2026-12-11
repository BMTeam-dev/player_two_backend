import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ReportPriority, ReportStatus } from '../../../functions/src/types';
import { api, errorMessage, type ReportRow } from '../api';
import { PriorityBadge, UserStatusBadge } from '../components/Badges';
import { UserLink } from '../components/UserLink';
import { PRIORITY_LABELS, REASON_LABELS, STATUS_LABELS, TARGET_LABELS, formatDate, timeAgo } from '../labels';
import { useAsync } from '../useAsync';

const TABS: ReportStatus[] = ['open', 'reviewing', 'actioned', 'dismissed'];
const PRIORITIES: (ReportPriority | null)[] = [null, 'high', 'normal', 'low'];

export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const status = (TABS.includes(params.get('status') as ReportStatus) ? params.get('status') : 'open') as ReportStatus;
  const priority = (PRIORITIES.includes(params.get('prioridade') as ReportPriority) ? params.get('prioridade') : null) as ReportPriority | null;
  const navigate = useNavigate();
  const [more, setMore] = useState<{ rows: ReportRow[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const { data, error, loading, reload } = useAsync(() => {
    setMore(null);
    return api.listReports({ status, priority });
  }, [status, priority]);

  const rows = [...(data?.reports ?? []), ...(more?.rows ?? [])];
  const cursor = more ? more.cursor : (data?.nextCursor ?? null);
  const closed = status === 'actioned' || status === 'dismissed';

  const select = (next: { status?: ReportStatus; priority?: ReportPriority | null }) => {
    const p = new URLSearchParams();
    p.set('status', next.status ?? status);
    const pr = next.priority === undefined ? priority : next.priority;
    if (pr) p.set('prioridade', pr);
    setParams(p);
  };

  async function loadMore() {
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.listReports({ status, priority, cursor });
      setMore(m => ({ rows: [...(m?.rows ?? []), ...page.reports], cursor: page.nextCursor }));
    } catch (e) {
      setMoreError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section>
      <div className="page-head">
        <h1>Denúncias</h1>
        <button className="btn ghost" onClick={reload} disabled={loading}>
          {loading ? 'Carregando…' : 'Atualizar'}
        </button>
      </div>

      <nav className="tabs">
        {TABS.map(t => (
          <button key={t} className={`tab ${t === status ? 'active' : ''}`} onClick={() => select({ status: t })}>
            {STATUS_LABELS[t]}
            {t === 'open' && data && <span className="count">{data.counts.open}</span>}
            {t === 'reviewing' && data && <span className="count">{data.counts.reviewing}</span>}
          </button>
        ))}
      </nav>

      <div className="row gap-s wrap filters">
        {PRIORITIES.map(p => (
          <button key={p ?? 'all'} className={`chip ${p === priority ? 'selected' : ''}`} onClick={() => select({ priority: p })}>
            {p ? PRIORITY_LABELS[p] : 'Todas as prioridades'}
            {p === 'high' && status === 'open' && data && data.counts.openHigh > 0 && <span className="count high">{data.counts.openHigh}</span>}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {!loading && !error && rows.length === 0 && <p className="empty">Nada por aqui.</p>}

      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="reports">
            <thead>
              <tr>
                <th>Prioridade</th>
                <th>Motivo</th>
                <th>Denunciado</th>
                <th>Denunciante</th>
                <th>{closed ? 'Decidida' : 'Recebida'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ report, reporter, target }) => (
                <tr key={report.id} onClick={() => navigate(`/denuncias/${report.id}`)}>
                  <td>
                    <PriorityBadge priority={report.priority} />
                  </td>
                  <td>
                    {REASON_LABELS[report.reason]}
                    <div className="muted small">{TARGET_LABELS[report.targetType]}</div>
                  </td>
                  <td>
                    <UserLink user={target} />
                    <div>
                      <UserStatusBadge status={target.status} />
                    </div>
                  </td>
                  <td>
                    <UserLink user={reporter} />
                  </td>
                  <td title={formatDate(closed ? report.updatedAt : report.createdAt)}>{timeAgo(closed ? report.updatedAt : report.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {cursor && (
        <button className="btn ghost load-more" onClick={loadMore} disabled={loadingMore}>
          {loadingMore ? 'Carregando…' : 'Carregar mais'}
        </button>
      )}
      {moreError && <p className="error">{moreError}</p>}
    </section>
  );
}

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorMessage, type ReportDetail } from '../api';
import { PriorityBadge, ReportStatusBadge } from '../components/Badges';
import { ConversationView } from '../components/ConversationView';
import { HistoryView } from '../components/HistoryView';
import { ModerationPanel } from '../components/ModerationPanel';
import { ReportedContentView } from '../components/ReportedContentView';
import { UserCardView } from '../components/UserCardView';
import { UserLink } from '../components/UserLink';
import { REASON_LABELS, TARGET_LABELS, formatDate } from '../labels';
import { useAsync } from '../useAsync';

export function ReportPage() {
  const { reportId = '' } = useParams();
  const { data, error, loading, reload } = useAsync(() => api.getReport({ reportId }), [reportId]);

  if (loading && !data) {
    return <p className="muted">Carregando…</p>;
  }
  if (error && !data) {
    return <p className="error">{error}</p>;
  }
  if (!data) {
    return null;
  }

  const { report, reporter, target, content, conversation, history } = data;
  const isOpen = report.status === 'open' || report.status === 'reviewing';
  // Esta denúncia (se ainda aberta) e as outras abertas contra a mesma pessoa.
  const openReports = [
    ...(isOpen ? [{ report, reporter, target }] : []),
    ...history.reports.filter(r => r.report.status === 'open' || r.report.status === 'reviewing'),
  ];

  return (
    <section>
      <Link to="/denuncias" className="back">
        ← Denúncias
      </Link>
      <div className="page-head">
        <h1>{REASON_LABELS[report.reason]}</h1>
        <div className="row gap-s">
          <PriorityBadge priority={report.priority} />
          <ReportStatusBadge status={report.status} />
        </div>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="grid">
        <div className="col-main">
          <div className="card">
            <dl className="facts">
              <dt>Denunciado</dt>
              <dd>{TARGET_LABELS[report.targetType]}</dd>
              <dt>Por</dt>
              <dd>
                <UserLink user={reporter} />
              </dd>
              <dt>Recebida</dt>
              <dd>{formatDate(report.createdAt)}</dd>
              {report.resolution && (
                <>
                  <dt>Decidida</dt>
                  <dd>
                    {formatDate(report.resolution.at)}
                    {report.resolution.note && <div className="note">{report.resolution.note}</div>}
                  </dd>
                </>
              )}
            </dl>
            <h3>O que a pessoa contou</h3>
            {report.details ? <blockquote className="quote">{report.details}</blockquote> : <p className="muted">Sem descrição.</p>}
            <h3>Conteúdo denunciado</h3>
            <ReportedContentView content={content} />
          </div>

          {conversation && (
            <div className="card">
              <h3>Conversa</h3>
              <ConversationView conversation={conversation} highlight={report.evidence.messageIds} targetUid={target.uid} />
            </div>
          )}
        </div>

        <aside className="col-side">
          <div className="card">
            <h3>Decisão</h3>
            {isOpen ? (
              <ReportActions detail={data} onDone={reload} />
            ) : (
              <p className="muted">Já decidida. Para mudar a punição, use os botões abaixo ou a página da pessoa.</p>
            )}
          </div>

          <div className="card">
            <h3>Pessoa denunciada</h3>
            <UserCardView user={target} />
            <ModerationPanel
              key={`${target.status}-${report.status}`}
              user={target}
              openReports={openReports}
              preselected={isOpen ? [report.id] : []}
              defaultReason={report.reason}
              onDone={reload}
            />
          </div>

          <div className="card">
            <HistoryView history={history} />
          </div>
        </aside>
      </div>
    </section>
  );
}

/** Em análise / devolver para a fila / arquivar sem ação. */
function ReportActions({ detail, onDone }: { detail: ReportDetail; onDone(): void }) {
  const { report } = detail;
  const [dismissing, setDismissing] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function update(status: 'open' | 'reviewing' | 'dismissed') {
    setBusy(true);
    setError(null);
    try {
      await api.updateReport({ reportId: report.id, status, note: status === 'dismissed' ? note : null });
      setDismissing(false);
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="muted small">Para punir, use "Suspender" ou "Banir" no cartão da pessoa: a denúncia é resolvida junto.</p>
      {dismissing ? (
        <div className="panel-form">
          <label className="field">
            Por que arquivar sem ação?
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={1000} placeholder="Ex.: sem evidência na conversa" />
          </label>
          <div className="row gap-s">
            <button className="btn primary" disabled={busy || note.trim().length < 3} onClick={() => update('dismissed')}>
              Arquivar
            </button>
            <button className="btn ghost" onClick={() => setDismissing(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="row gap-s wrap">
          {report.status === 'open' ? (
            <button className="btn" disabled={busy} onClick={() => update('reviewing')}>
              Marcar em análise
            </button>
          ) : (
            <button className="btn ghost" disabled={busy} onClick={() => update('open')}>
              Devolver para a fila
            </button>
          )}
          <button className="btn ghost" disabled={busy} onClick={() => setDismissing(true)}>
            Arquivar sem ação
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

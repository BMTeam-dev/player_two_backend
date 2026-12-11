import { useState } from 'react';
import type { ReportReason } from '../../../functions/src/types';
import { api, errorMessage, type ReportRow, type UserCard } from '../api';
import { REASONS, REASON_LABELS } from '../labels';

const DAY_PRESETS = [1, 3, 7, 30];

interface Props {
  user: UserCard;
  /** Denúncias abertas contra a pessoa que a ação pode resolver; as de `preselected` vêm marcadas. */
  openReports: ReportRow[];
  preselected?: string[];
  defaultReason?: ReportReason;
  onDone(): void;
}

/**
 * Suspender, banir ou reativar. O efeito (trancar conversas, cancelar
 * sessões, tirar anúncios, desativar o login) é do trigger do backend:
 * aqui só se decide e registra.
 */
export function ModerationPanel({ user, openReports, preselected = [], defaultReason = 'other', onDone }: Props) {
  const [mode, setMode] = useState<'suspend' | 'ban' | 'restore' | null>(null);
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState<ReportReason>(defaultReason);
  const [note, setNote] = useState('');
  const [reportIds, setReportIds] = useState<string[]>(preselected);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user.status === null) {
    return <p className="muted">A conta foi excluída: não há o que suspender.</p>;
  }

  const restricted = user.status !== 'active';
  const toggle = (id: string) => setReportIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'restore') {
        await api.restoreUser({ uid: user.uid, note });
      } else if (mode) {
        await api.moderateUser({ uid: user.uid, type: mode, reason, note, days: mode === 'suspend' ? days : null, reportIds });
      }
      setMode(null);
      setNote('');
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!mode) {
    return (
      <div className="row gap-s wrap">
        {user.status !== 'banned' && (
          <button className="btn warn" onClick={() => setMode('suspend')}>
            {user.status === 'suspended' ? 'Mudar suspensão' : 'Suspender'}
          </button>
        )}
        {user.status !== 'banned' && (
          <button className="btn danger" onClick={() => setMode('ban')}>
            Banir
          </button>
        )}
        {restricted && (
          <button className="btn" onClick={() => setMode('restore')}>
            Reativar conta
          </button>
        )}
      </div>
    );
  }

  const title = { suspend: 'Suspender', ban: 'Banir', restore: 'Reativar' }[mode];
  return (
    <div className="panel-form">
      <h3>
        {title} {user.displayName}
      </h3>

      {mode === 'suspend' && (
        <label className="field">
          Prazo
          <div className="row gap-s wrap">
            {DAY_PRESETS.map(d => (
              <button key={d} type="button" className={`chip ${days === d ? 'selected' : ''}`} onClick={() => setDays(d)}>
                {d} {d === 1 ? 'dia' : 'dias'}
              </button>
            ))}
            <input type="number" min={1} max={365} value={days} onChange={e => setDays(Number(e.target.value))} className="days-input" />
            <span className="muted">dias</span>
          </div>
          <span className="muted small">A conta volta sozinha ao fim do prazo (checagem de hora em hora).</span>
        </label>
      )}

      {mode !== 'restore' && (
        <>
          <label className="field">
            Motivo
            <select value={reason} onChange={e => setReason(e.target.value as ReportReason)}>
              {REASONS.map(r => (
                <option key={r} value={r}>
                  {REASON_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
          {openReports.length > 0 && (
            <fieldset className="field">
              <legend>Denúncias que esta ação resolve</legend>
              {openReports.map(({ report, reporter }) => (
                <label key={report.id} className="check">
                  <input type="checkbox" checked={reportIds.includes(report.id)} onChange={() => toggle(report.id)} />
                  <span>
                    {REASON_LABELS[report.reason]} <span className="muted">· por {reporter.displayName ?? 'conta excluída'}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <p className="muted small">
            Efeitos: tranca as conversas, cancela sessões pedidas ou aceitas, desativa os anúncios e o login. Reativar depois não
            desfaz isso.
          </p>
        </>
      )}

      <label className="field">
        Nota (fica no histórico)
        <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} rows={3} placeholder="O que você viu e por que decidiu assim" />
      </label>

      {error && <p className="error">{error}</p>}
      <div className="row gap-s">
        <button className={`btn ${mode === 'ban' ? 'danger' : mode === 'suspend' ? 'warn' : 'primary'}`} disabled={busy || note.trim().length < 3} onClick={submit}>
          {busy ? 'Salvando…' : `Confirmar: ${title.toLowerCase()}`}
        </button>
        <button className="btn ghost" disabled={busy} onClick={() => (setMode(null), setError(null))}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

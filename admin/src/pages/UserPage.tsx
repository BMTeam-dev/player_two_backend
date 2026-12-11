import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../api';
import { HistoryView } from '../components/HistoryView';
import { ModerationPanel } from '../components/ModerationPanel';
import { UserCardView } from '../components/UserCardView';
import { useAsync } from '../useAsync';

export function UserPage() {
  const { uid = '' } = useParams();
  const { data, error, loading, reload } = useAsync(() => api.getUser({ uid }), [uid]);

  return (
    <section>
      <UserSearch />
      {loading && !data && <p className="muted">Carregando…</p>}
      {error && <p className="error">{error}</p>}
      {data && (
        <div className="grid">
          <div className="col-main">
            <div className="card">
              <HistoryView history={data.history} emptyReports="Nenhuma denúncia contra esta pessoa." />
            </div>
          </div>
          <aside className="col-side">
            <div className="card">
              <UserCardView user={data.user} />
              <ModerationPanel
                key={data.user.status ?? 'deleted'}
                user={data.user}
                openReports={data.history.reports.filter(r => r.report.status === 'open' || r.report.status === 'reviewing')}
                onDone={reload}
              />
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}

export function UserSearch() {
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    setError(null);
    try {
      // Username tem até 20 caracteres (USERNAME_PATTERN no backend); uid do Auth tem 28.
      const byUsername = q.startsWith('@') || q.length <= 20;
      const { user } = await api.getUser(byUsername ? { username: q } : { uid: q });
      navigate(`/usuarios/${user.uid}`);
      setQuery('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="search" onSubmit={submit}>
      <h1>Usuários</h1>
      <div className="row gap-s">
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="@username ou uid" aria-label="Buscar usuário" />
        <button className="btn primary" disabled={busy}>
          Buscar
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

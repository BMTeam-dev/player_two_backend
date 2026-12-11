import { useState } from 'react';
import { useAuth } from '../auth';
import { usingEmulators } from '../firebase';

export function LoginPage() {
  const { state, signIn, signOut } = useAuth();
  const [error, setError] = useState<string | null>(null);

  async function enter() {
    setError(null);
    try {
      await signIn();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError('Não foi possível entrar. Tente de novo.');
      }
    }
  }

  return (
    <main className="login">
      <div className="login-box">
        <h1>
          MyNoobPro <span className="accent">Moderação</span>
        </h1>
        {state.status === 'notModerator' ? (
          <>
            <p>
              A conta <strong>{state.user.email}</strong> não tem acesso de moderação.
            </p>
            <p className="muted small">
              Quem administra o projeto libera com <code>npm run admin:set-moderator -- {state.user.email}</code>.
            </p>
            <button className="btn" onClick={signOut}>
              Entrar com outra conta
            </button>
          </>
        ) : (
          <>
            <p className="muted">Acesso restrito à equipe de moderação.</p>
            <button className="btn primary" onClick={enter}>
              Entrar com Google
            </button>
          </>
        )}
        {error && <p className="error">{error}</p>}
        {usingEmulators && <p className="muted small">Usando os emuladores locais.</p>}
      </div>
    </main>
  );
}

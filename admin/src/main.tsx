import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

// Sem a config do app web, o Firebase Auth quebra no carregamento
// (auth/invalid-api-key) e a página fica em branco. Melhor dizer o que falta.
if (!import.meta.env.VITE_FIREBASE_API_KEY || !import.meta.env.VITE_FIREBASE_APP_ID) {
  root.render(
    <main className="login">
      <div className="login-box">
        <h1>
          MyNoobPro <span className="accent">Moderação</span>
        </h1>
        <p>Falta a config do app web do Firebase.</p>
        <p className="muted small">
          Copie <code>admin/.env.example</code> para <code>admin/.env.local</code> e preencha com a config do app web (Console do
          Firebase &gt; Configurações do projeto &gt; Seus apps). Para testar sem produção: <code>npm run dev:emulators</code>.
        </p>
      </div>
    </main>,
  );
} else {
  const { App } = await import('./App');
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

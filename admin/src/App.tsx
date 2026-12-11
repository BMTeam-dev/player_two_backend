import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { usingEmulators } from './firebase';
import { LoginPage } from './pages/LoginPage';
import { ReportPage } from './pages/ReportPage';
import { ReportsPage } from './pages/ReportsPage';
import { UserPage, UserSearch } from './pages/UserPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Gate />
      </BrowserRouter>
    </AuthProvider>
  );
}

function Gate() {
  const { state, signOut } = useAuth();
  if (state.status === 'loading') {
    return <p className="muted center">Carregando…</p>;
  }
  if (state.status !== 'moderator') {
    return <LoginPage />;
  }
  return (
    <>
      <header className="topbar">
        <span className="brand">
          MyNoobPro <span className="accent">Moderação</span>
          {usingEmulators && <span className="badge user-suspended">emuladores</span>}
        </span>
        <nav>
          <NavLink to="/denuncias">Denúncias</NavLink>
          <NavLink to="/usuarios">Usuários</NavLink>
        </nav>
        <span className="row gap-s">
          <span className="muted small hide-mobile">{state.user.email}</span>
          <button className="btn ghost small" onClick={signOut}>
            Sair
          </button>
        </span>
      </header>
      <main className="content">
        <Routes>
          <Route path="/denuncias" element={<ReportsPage />} />
          <Route path="/denuncias/:reportId" element={<ReportPage />} />
          <Route path="/usuarios" element={<UserSearch />} />
          <Route path="/usuarios/:uid" element={<UserPage />} />
          <Route path="*" element={<Navigate to="/denuncias" replace />} />
        </Routes>
      </main>
    </>
  );
}

import { Link } from 'react-router-dom';
import type { UserRef } from '../api';

/** Nome e @username, com link para a página do usuário. */
export function UserLink({ user }: { user: UserRef }) {
  return (
    <Link to={`/usuarios/${user.uid}`} className="user-link" onClick={e => e.stopPropagation()}>
      {user.displayName ?? <em>Conta excluída</em>}
      {user.username && <span className="muted"> @{user.username}</span>}
    </Link>
  );
}

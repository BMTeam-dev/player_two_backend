import type { UserCard } from '../api';
import { formatDate } from '../labels';
import { UserStatusBadge } from './Badges';
import { UserLink } from './UserLink';

export function UserCardView({ user }: { user: UserCard }) {
  return (
    <div className="user-card">
      <div className="user-card-head">
        {user.avatarUrl ? <img src={user.avatarUrl} alt="" className="avatar" /> : <div className="avatar placeholder" />}
        <div>
          <div className="user-card-name">
            <UserLink user={user} />
          </div>
          <div className="row gap-s">
            <UserStatusBadge status={user.status} />
            {user.activeSuspension && <span className="muted">até {formatDate(user.activeSuspension.until)}</span>}
          </div>
        </div>
      </div>
      {user.bio && <p className="bio">{user.bio}</p>}
      <dl className="facts">
        <dt>Na plataforma desde</dt>
        <dd>{formatDate(user.createdAt)}</dd>
        {user.stats && (
          <>
            <dt>Sessões concluídas</dt>
            <dd>
              {user.stats.sessionsCompleted} ({Math.round(user.stats.completionRate * 100)}% de conclusão)
            </dd>
            <dt>Nota</dt>
            <dd>{user.stats.ratingCount > 0 ? `${user.stats.ratingAvg.toFixed(1)} (${user.stats.ratingCount})` : '—'}</dd>
          </>
        )}
        <dt>Denúncias que fez</dt>
        <dd className={user.reportsFiled >= 10 ? 'warn-text' : undefined}>{user.reportsFiled}</dd>
        <dt>uid</dt>
        <dd className="mono">{user.uid}</dd>
      </dl>
    </div>
  );
}

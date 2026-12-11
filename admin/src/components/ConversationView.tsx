import type { ReportDetail } from '../api';
import { formatDate } from '../labels';

/** A conversa da evidência; as mensagens citadas na denúncia ficam destacadas. */
export function ConversationView({ conversation, highlight, targetUid }: { conversation: NonNullable<ReportDetail['conversation']>; highlight: string[]; targetUid: string }) {
  if (conversation.messages.length === 0) {
    return <p className="muted">A conversa não tem mensagens.</p>;
  }
  return (
    <ol className="chat">
      {conversation.messages.map(m => {
        const sender = m.senderId ? conversation.people[m.senderId] : null;
        const classes = ['msg', m.senderId === null ? 'system' : m.senderId === targetUid ? 'target' : 'other', highlight.includes(m.id) ? 'cited' : '']
          .filter(Boolean)
          .join(' ');
        return (
          <li key={m.id} className={classes}>
            {m.senderId !== null && <div className="small muted">{sender?.displayName ?? 'conta excluída'}</div>}
            <div>{m.text}</div>
            <div className="small muted">
              {formatDate(m.createdAt)}
              {m.flagged && ' · sinalizada pelo filtro'}
              {highlight.includes(m.id) && ' · citada na denúncia'}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

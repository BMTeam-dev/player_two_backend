import type { ReportedContent } from '../api';
import { formatDate, formatPrice } from '../labels';

export function ReportedContentView({ content }: { content: ReportedContent }) {
  switch (content.targetType) {
    case 'user':
      return <p className="muted">O perfil inteiro foi denunciado: veja o cartão da pessoa e a conversa, se houver.</p>;
    case 'message':
      return content.message ? (
        <blockquote className="quote">
          {content.message.text}
          <footer className="muted small">{formatDate(content.message.createdAt)}</footer>
        </blockquote>
      ) : (
        <Gone />
      );
    case 'listing': {
      const l = content.listing;
      return l ? (
        <div className="quote">
          <strong>{l.title}</strong> {!l.active && <span className="badge user-deleted">inativo</span>}
          <p>{l.description}</p>
          <footer className="muted small">
            {formatPrice(l.priceCents)} por {l.pricingUnit === 'hour' ? 'hora' : 'sessão'} · {l.gameId} · criado em {formatDate(l.createdAt)}
          </footer>
        </div>
      ) : (
        <Gone />
      );
    }
    case 'review': {
      const r = content.review;
      return r ? (
        <div className="quote">
          <strong>{'★'.repeat(r.rating)}</strong> {!r.visible && <span className="badge user-deleted">ainda cega</span>}
          {r.comment && <p>{r.comment}</p>}
          {r.tags.length > 0 && <p className="muted small">{r.tags.join(', ')}</p>}
          <footer className="muted small">{formatDate(r.createdAt)}</footer>
        </div>
      ) : (
        <Gone />
      );
    }
    case 'session': {
      const s = content.session;
      return s ? (
        <dl className="facts quote">
          <dt>Status</dt>
          <dd>{s.status}</dd>
          <dt>Jogo</dt>
          <dd>{s.gameId}</dd>
          <dt>Início marcado</dt>
          <dd>{formatDate(s.scheduledStart)}</dd>
          <dt>Preço combinado</dt>
          <dd>{formatPrice(s.listedPriceCents)}</dd>
          {s.message && (
            <>
              <dt>Mensagem do pedido</dt>
              <dd>{s.message}</dd>
            </>
          )}
          {s.noShow && (
            <>
              <dt>Ausência</dt>
              <dd>{s.participantSnapshots[s.noShow.absentUid]?.displayName ?? s.noShow.absentUid} não apareceu</dd>
            </>
          )}
        </dl>
      ) : (
        <Gone />
      );
    }
    case 'lfg_post':
      return <p className="muted">Grupos são da v0.1.</p>;
  }
}

const Gone = () => <p className="muted">O conteúdo não existe mais (apagado ou conta excluída).</p>;

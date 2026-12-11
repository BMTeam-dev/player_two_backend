import type {
  ModerationType,
  ReportPriority,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  UserStatus,
} from '../../functions/src/types';

// Mesmos textos e ordem da tela de denúncia do app (src/shared/labels.ts no
// repo do app): o moderador lê o que a pessoa escolheu.
export const REASON_LABELS: Record<ReportReason, string> = {
  fraud: 'Golpe ou cobrança indevida',
  underage: 'Menor de idade',
  sexual_content: 'Conteúdo sexual',
  harassment: 'Assédio ou ameaça',
  hate_speech: 'Discurso de ódio',
  toxicity: 'Toxicidade',
  cheating: 'Trapaça (cheat, hack)',
  boosting_or_account_sharing: 'Boosting ou compartilhar conta',
  spam: 'Spam',
  other: 'Outro motivo',
};
export const REASONS = Object.keys(REASON_LABELS) as ReportReason[];

export const STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'Abertas',
  reviewing: 'Em análise',
  actioned: 'Com ação',
  dismissed: 'Arquivadas',
};

export const STATUS_SINGULAR: Record<ReportStatus, string> = {
  open: 'Aberta',
  reviewing: 'Em análise',
  actioned: 'Com ação',
  dismissed: 'Arquivada',
};

export const PRIORITY_LABELS: Record<ReportPriority, string> = { high: 'Alta', normal: 'Normal', low: 'Baixa' };

export const TARGET_LABELS: Record<ReportTargetType, string> = {
  user: 'Perfil',
  message: 'Mensagem',
  listing: 'Anúncio',
  session: 'Sessão',
  review: 'Avaliação',
  lfg_post: 'Grupo',
};

export const USER_STATUS_LABELS: Record<UserStatus, string> = { active: 'Ativa', suspended: 'Suspensa', banned: 'Banida' };

export const ACTION_LABELS: Record<ModerationType, string> = {
  warn: 'Aviso',
  hide_content: 'Conteúdo ocultado',
  suspend: 'Suspensão',
  ban: 'Banimento',
  revoke_companion: 'Companion revogado',
  restore: 'Reativação',
};

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });

export const formatDate = (ms: number | null | undefined) => (ms ? dateTime.format(ms) : '—');

export function timeAgo(ms: number, now = Date.now()) {
  const minutes = Math.round((ms - now) / 60_000);
  if (Math.abs(minutes) < 60) {
    return relative.format(minutes, 'minute');
  }
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) {
    return relative.format(hours, 'hour');
  }
  return relative.format(Math.round(hours / 24), 'day');
}

export const formatPrice = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

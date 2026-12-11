// Contrato das callables `admin*` (portal de moderação, pasta `admin/`). Sem
// SDK nenhum: o portal importa estes tipos direto daqui. Datas vão como
// milissegundos (`Plain<T>`), porque o JSON das callables não leva Timestamp.
import type {
  Listing,
  Message,
  ModerationAction,
  Report,
  ReportPriority,
  ReportReason,
  ReportStatus,
  Review,
  Session,
  TimestampLike,
  UserStats,
  UserStatus,
  CompanionStatus,
} from '../types.js';

export type Plain<T> = T extends TimestampLike
  ? number
  : T extends readonly (infer U)[]
    ? Plain<U>[]
    : T extends object
      ? { [K in keyof T]: Plain<T[K]> }
      : T;

export type PlainReport = Plain<Report>;
export type PlainAction = Plain<ModerationAction>;
export type PlainMessage = Plain<Message>;

/** Quem é a pessoa, em uma linha. `null` nos campos = perfil não existe mais (conta excluída). */
export interface UserRef {
  uid: string;
  username: string | null;
  displayName: string | null;
  status: UserStatus | null;
}

export interface UserCard extends UserRef {
  avatarUrl: string | null;
  bio: string | null;
  companionStatus: CompanionStatus | null;
  stats: UserStats | null;
  createdAt: number | null;
  /** Suspensão em vigor feita pelo portal (a que tem prazo); `null` se não houver. */
  activeSuspension: { actionId: string; until: number | null } | null;
  /** Quantas denúncias a pessoa fez: muitas pode ser denúncia em massa. */
  reportsFiled: number;
}

export interface ReportRow {
  report: PlainReport;
  reporter: UserRef;
  target: UserRef;
}

export interface History {
  /** Denúncias contra a pessoa, mais recentes primeiro (até 20). */
  reports: ReportRow[];
  /** Ações de moderação sobre a pessoa, mais recentes primeiro (até 20). */
  actions: PlainAction[];
}

export type ReportedContent =
  | { targetType: 'user' }
  | { targetType: 'message'; message: PlainMessage | null }
  | { targetType: 'listing'; listing: Plain<Listing> | null }
  | { targetType: 'review'; review: Plain<Review> | null }
  | { targetType: 'session'; session: Plain<Session> | null }
  | { targetType: 'lfg_post' };

// ------------------------------------------------------------ requisições

export interface ListReportsRequest {
  status: ReportStatus;
  priority?: ReportPriority | null;
  /** `nextCursor` da página anterior. */
  cursor?: string | null;
}

export interface ListReportsResponse {
  reports: ReportRow[];
  nextCursor: string | null;
  counts: { open: number; reviewing: number; openHigh: number };
}

export interface GetReportRequest {
  reportId: string;
}

export interface ReportDetail {
  report: PlainReport;
  reporter: UserRef;
  target: UserCard;
  content: ReportedContent;
  /** Conversa da evidência: as últimas mensagens, mais as citadas na denúncia. */
  conversation: { id: string; messages: PlainMessage[]; people: Record<string, UserRef> } | null;
  history: History;
}

/** Por uid ou por @username (com ou sem o @). */
export interface GetUserRequest {
  uid?: string | null;
  username?: string | null;
}

export interface UserDetail {
  user: UserCard;
  history: History;
}

export interface UpdateReportRequest {
  reportId: string;
  /** `open` ↔ `reviewing`, ou arquivar (`dismissed`). `actioned` só vem de adminModerateUser. */
  status: 'open' | 'reviewing' | 'dismissed';
  note?: string | null;
}

export interface ModerateUserRequest {
  uid: string;
  type: 'suspend' | 'ban';
  reason: ReportReason;
  note: string;
  /** Obrigatório em `suspend` (1 a 365); ignorado em `ban`. */
  days?: number | null;
  /** Denúncias que esta ação resolve: viram `actioned`. */
  reportIds: string[];
}

export interface RestoreUserRequest {
  uid: string;
  note: string;
}

export interface ActionResponse {
  actionId: string;
}

export type AdminErrorReason =
  | 'not_moderator'
  | 'invalid_input'
  | 'report_not_found'
  | 'report_closed'
  | 'report_mismatch'
  | 'user_not_found'
  | 'already_banned'
  | 'not_restricted';

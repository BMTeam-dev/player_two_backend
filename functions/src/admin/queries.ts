import type { Firestore, Query } from 'firebase-admin/firestore';
import type {
  Conversation,
  Listing,
  Message,
  ModerationAction,
  Report,
  ReportPriority,
  ReportStatus,
  Review,
  Session,
  User,
  Username,
} from '../types.js';
import type {
  History,
  ListReportsRequest,
  ListReportsResponse,
  PlainAction,
  ReportDetail,
  ReportedContent,
  ReportRow,
  UserCard,
  UserDetail,
  UserRef,
} from './api.js';
import { asRecord, fail, isId, toPlain } from './shared.js';

export const PAGE_SIZE = 30;
const HISTORY_SIZE = 20;
const CONVERSATION_TAIL = 60;

const STATUSES: ReportStatus[] = ['open', 'reviewing', 'actioned', 'dismissed'];
const PRIORITIES: ReportPriority[] = ['high', 'normal', 'low'];

export function parseListReports(data: unknown): ListReportsRequest {
  const raw = asRecord(data);
  if (!STATUSES.includes(raw.status as ReportStatus)) {
    throw fail('invalid-argument', 'invalid_input', 'Status inválido.');
  }
  if (raw.priority != null && !PRIORITIES.includes(raw.priority as ReportPriority)) {
    throw fail('invalid-argument', 'invalid_input', 'Prioridade inválida.');
  }
  if (raw.cursor != null && !isId(raw.cursor)) {
    throw fail('invalid-argument', 'invalid_input', 'Cursor inválido.');
  }
  return {
    status: raw.status as ReportStatus,
    priority: (raw.priority as ReportPriority | null | undefined) ?? null,
    cursor: (raw.cursor as string | null | undefined) ?? null,
  };
}

/**
 * Uma página da fila. Abertas e em análise: as mais antigas primeiro (quem
 * espera há mais tempo é atendido antes; a prioridade é um filtro, não a
 * ordem, para uma denúncia `normal` não ficar esquecida no fim). Resolvidas
 * e arquivadas: as decididas mais recentemente primeiro.
 */
export async function listReports(db: Firestore, input: ListReportsRequest): Promise<ListReportsResponse> {
  const closed = input.status === 'actioned' || input.status === 'dismissed';
  let query: Query = db.collection('reports').where('status', '==', input.status);
  if (input.priority) {
    query = query.where('priority', '==', input.priority);
  }
  query = closed ? query.orderBy('updatedAt', 'desc') : query.orderBy('createdAt', 'asc');
  if (input.cursor) {
    const cursor = await db.doc(`reports/${input.cursor}`).get();
    if (cursor.exists) {
      query = query.startAfter(cursor);
    }
  }

  const reportsCol = db.collection('reports');
  const [snap, open, reviewing, openHigh] = await Promise.all([
    query.limit(PAGE_SIZE + 1).get(),
    reportsCol.where('status', '==', 'open').count().get(),
    reportsCol.where('status', '==', 'reviewing').count().get(),
    reportsCol.where('status', '==', 'open').where('priority', '==', 'high').count().get(),
  ]);
  const page = snap.docs.slice(0, PAGE_SIZE).map(d => d.data() as Report);
  return {
    reports: await toRows(db, page),
    nextCursor: snap.size > PAGE_SIZE ? page[page.length - 1]!.id : null,
    counts: { open: open.data().count, reviewing: reviewing.data().count, openHigh: openHigh.data().count },
  };
}

export function parseGetReport(data: unknown) {
  const raw = asRecord(data);
  if (!isId(raw.reportId)) {
    throw fail('invalid-argument', 'invalid_input', 'reportId inválido.');
  }
  return { reportId: raw.reportId };
}

export async function getReportDetail(db: Firestore, reportId: string): Promise<ReportDetail> {
  const report = (await db.doc(`reports/${reportId}`).get()).data() as Report | undefined;
  if (!report) {
    throw fail('not-found', 'report_not_found', 'Denúncia não encontrada.');
  }
  const conversationId = report.evidence?.conversationId ?? null;
  const [refs, target, content, conversation, hist] = await Promise.all([
    userRefs(db, [report.reporterId]),
    userCard(db, report.targetUserId),
    reportedContent(db, report),
    conversationId ? evidenceConversation(db, conversationId, report.evidence.messageIds) : Promise.resolve(null),
    history(db, report.targetUserId),
  ]);
  return {
    report: toPlain(report),
    reporter: refs.get(report.reporterId)!,
    target,
    content,
    conversation,
    history: { ...hist, reports: hist.reports.filter(r => r.report.id !== report.id) },
  };
}

export async function parseGetUser(db: Firestore, data: unknown): Promise<string> {
  const raw = asRecord(data);
  if (isId(raw.uid)) {
    return raw.uid;
  }
  const username = typeof raw.username === 'string' ? raw.username.trim().replace(/^@/, '').toLowerCase() : '';
  if (!isId(username)) {
    throw fail('invalid-argument', 'invalid_input', 'Informe o uid ou o @username.');
  }
  const entry = (await db.doc(`usernames/${username}`).get()).data() as Username | undefined;
  if (!entry) {
    throw fail('not-found', 'user_not_found', `Nenhum usuário com o @${username}.`);
  }
  return entry.uid;
}

export async function getUserDetail(db: Firestore, uid: string): Promise<UserDetail> {
  const [user, hist] = await Promise.all([userCard(db, uid), history(db, uid)]);
  // Sem perfil e sem histórico: o uid não diz respeito a ninguém.
  if (user.status === null && hist.reports.length === 0 && hist.actions.length === 0) {
    throw fail('not-found', 'user_not_found', 'Usuário não encontrado.');
  }
  return { user, history: hist };
}

// ------------------------------------------------------------- pedaços

async function userRefs(db: Firestore, uids: string[]): Promise<Map<string, UserRef>> {
  const unique = [...new Set(uids)];
  const snaps = unique.length > 0 ? await db.getAll(...unique.map(uid => db.doc(`users/${uid}`))) : [];
  return new Map(
    snaps.map((snap, i) => {
      const user = snap.data() as User | undefined;
      const ref: UserRef = {
        uid: unique[i]!,
        username: user?.username ?? null,
        displayName: user?.displayName ?? null,
        status: user?.status ?? null,
      };
      return [ref.uid, ref];
    }),
  );
}

async function toRows(db: Firestore, reports: Report[]): Promise<ReportRow[]> {
  const refs = await userRefs(db, reports.flatMap(r => [r.reporterId, r.targetUserId]));
  return reports.map(r => ({ report: toPlain(r), reporter: refs.get(r.reporterId)!, target: refs.get(r.targetUserId)! }));
}

async function userCard(db: Firestore, uid: string): Promise<UserCard> {
  const [snap, suspensions, filed] = await Promise.all([
    db.doc(`users/${uid}`).get(),
    activeSuspensions(db, uid).get(),
    db.collection('reports').where('reporterId', '==', uid).count().get(),
  ]);
  const user = snap.data() as User | undefined;
  // Se houver mais de uma (não deveria: cada punição nova encerra a anterior), vale a de prazo maior.
  const active = suspensions.docs
    .map(d => d.data() as ModerationAction)
    .sort((a, b) => (b.until?.toDate().getTime() ?? 0) - (a.until?.toDate().getTime() ?? 0))[0];
  return {
    uid,
    username: user?.username ?? null,
    displayName: user?.displayName ?? null,
    status: user?.status ?? null,
    avatarUrl: user?.avatarUrl ?? null,
    bio: user?.bio ?? null,
    companionStatus: user?.companionStatus ?? null,
    stats: user?.stats ?? null,
    createdAt: user?.createdAt ? user.createdAt.toDate().getTime() : null,
    activeSuspension: active ? { actionId: active.id, until: active.until ? active.until.toDate().getTime() : null } : null,
    reportsFiled: filed.data().count,
  };
}

/** Suspensões do portal ainda em vigor. Só igualdades: o Firestore resolve sem índice composto. */
export const activeSuspensions = (db: Firestore, uid: string) =>
  db.collection('moderationActions').where('targetUserId', '==', uid).where('type', '==', 'suspend').where('liftedAt', '==', null);

async function history(db: Firestore, uid: string): Promise<History> {
  const [reports, actions] = await Promise.all([
    db.collection('reports').where('targetUserId', '==', uid).orderBy('createdAt', 'desc').limit(HISTORY_SIZE).get(),
    db.collection('moderationActions').where('targetUserId', '==', uid).orderBy('createdAt', 'desc').limit(HISTORY_SIZE).get(),
  ]);
  return {
    reports: await toRows(db, reports.docs.map(d => d.data() as Report)),
    actions: actions.docs.map(d => toPlain(d.data() as ModerationAction) as PlainAction),
  };
}

async function reportedContent(db: Firestore, report: Report): Promise<ReportedContent> {
  const read = async <T>(path: string) => ((await db.doc(path).get()).data() as T | undefined) ?? null;
  switch (report.targetType) {
    case 'message': {
      const conversationId = report.evidence?.conversationId;
      const message = conversationId ? await read<Message>(`conversations/${conversationId}/messages/${report.targetId}`) : null;
      return { targetType: 'message', message: message && toPlain(message) };
    }
    case 'listing': {
      const listing = await read<Listing>(`listings/${report.targetId}`);
      return { targetType: 'listing', listing: listing && toPlain(listing) };
    }
    case 'review': {
      const review = await read<Review>(`reviews/${report.targetId}`);
      return { targetType: 'review', review: review && toPlain(review) };
    }
    case 'session': {
      const session = await read<Session>(`sessions/${report.targetId}`);
      return { targetType: 'session', session: session && toPlain(session) };
    }
    case 'lfg_post':
      return { targetType: 'lfg_post' };
    default:
      return { targetType: 'user' };
  }
}

/**
 * As últimas mensagens da conversa, mais as citadas como evidência mesmo
 * que sejam mais antigas: a moderação vê o contexto e o que foi apontado.
 */
async function evidenceConversation(db: Firestore, conversationId: string, messageIds: string[]) {
  const conversationRef = db.doc(`conversations/${conversationId}`);
  const [conversationSnap, tail, ...cited] = await Promise.all([
    conversationRef.get(),
    conversationRef.collection('messages').orderBy('createdAt', 'desc').limit(CONVERSATION_TAIL).get(),
    ...messageIds.map(id => conversationRef.collection('messages').doc(id).get()),
  ]);
  const conversation = conversationSnap.data() as Conversation | undefined;
  if (!conversation) {
    return null;
  }
  const byId = new Map<string, Message>();
  for (const snap of [...tail.docs, ...cited]) {
    if (snap.exists) {
      byId.set(snap.id, { ...(snap.data() as Message), id: snap.id });
    }
  }
  const messages = [...byId.values()].sort((a, b) => a.createdAt.toDate().getTime() - b.createdAt.toDate().getTime());
  const people = await userRefs(db, conversation.participantIds);
  return { id: conversationId, messages: messages.map(m => toPlain(m)), people: Object.fromEntries(people) };
}

import type { DocumentReference, Firestore, Timestamp, Transaction } from 'firebase-admin/firestore';
import { REPORT_REASONS, type ModerationAction, type Report, type ReportReason, type User } from '../types.js';
import type { ModerateUserRequest, RestoreUserRequest, UpdateReportRequest } from './api.js';
import { activeSuspensions } from './queries.js';
import { DAY_MS, asRecord, fail, isId, parseNote } from './shared.js';

export const MAX_SUSPENSION_DAYS = 365;
const MAX_REPORTS_PER_ACTION = 50;
const LIFT_BATCH = 100;

// Os efeitos de suspender/banir (trancar conversas, cancelar sessões, tirar
// anúncios, desativar o login) continuam no trigger onUserStatusChanged:
// aqui só se muda `users/{uid}.status`, como a moderação fazia no Console.
// Assim o portal, o Console e a agendada de fim de prazo passam pelo mesmo
// caminho.

// ---------------------------------------------------------- denúncia

const OPEN_STATUSES = ['open', 'reviewing'];

export function parseUpdateReport(data: unknown): UpdateReportRequest {
  const raw = asRecord(data);
  if (!isId(raw.reportId)) {
    throw fail('invalid-argument', 'invalid_input', 'reportId inválido.');
  }
  if (!['open', 'reviewing', 'dismissed'].includes(raw.status as string)) {
    throw fail('invalid-argument', 'invalid_input', 'Status inválido.');
  }
  const status = raw.status as UpdateReportRequest['status'];
  return { reportId: raw.reportId, status, note: parseNote(raw.note, status === 'dismissed') };
}

/**
 * Marca em análise, devolve para a fila ou arquiva. Denúncia já decidida não
 * muda mais: o registro do que foi feito é o histórico da moderação.
 */
export async function updateReport(db: Firestore, moderatorId: string, input: UpdateReportRequest, now: Timestamp) {
  const ref = db.doc(`reports/${input.reportId}`);
  await db.runTransaction(async tx => {
    const report = (await tx.get(ref)).data() as Report | undefined;
    if (!report) {
      throw fail('not-found', 'report_not_found', 'Denúncia não encontrada.');
    }
    if (!OPEN_STATUSES.includes(report.status)) {
      throw fail('failed-precondition', 'report_closed', 'Esta denúncia já foi decidida.');
    }
    tx.update(ref, {
      status: input.status,
      resolution: input.status === 'dismissed' ? { moderatorId, actionId: null, note: input.note ?? null, at: now } : null,
      updatedAt: now,
    });
  });
}

// ---------------------------------------------------- suspender/banir

export function parseModerateUser(data: unknown): ModerateUserRequest {
  const raw = asRecord(data);
  if (!isId(raw.uid)) {
    throw fail('invalid-argument', 'invalid_input', 'uid inválido.');
  }
  if (raw.type !== 'suspend' && raw.type !== 'ban') {
    throw fail('invalid-argument', 'invalid_input', 'Ação inválida.');
  }
  if (!REPORT_REASONS.includes(raw.reason as ReportReason)) {
    throw fail('invalid-argument', 'invalid_input', 'Motivo inválido.');
  }
  let days: number | null = null;
  if (raw.type === 'suspend') {
    days = raw.days as number;
    if (!Number.isInteger(days) || days < 1 || days > MAX_SUSPENSION_DAYS) {
      throw fail('invalid-argument', 'invalid_input', `A suspensão deve ter de 1 a ${MAX_SUSPENSION_DAYS} dias.`);
    }
  }
  const reportIds = raw.reportIds ?? [];
  if (!Array.isArray(reportIds) || reportIds.length > MAX_REPORTS_PER_ACTION || !reportIds.every(isId)) {
    throw fail('invalid-argument', 'invalid_input', 'Lista de denúncias inválida.');
  }
  return {
    uid: raw.uid,
    type: raw.type,
    reason: raw.reason as ReportReason,
    note: parseNote(raw.note, true)!,
    days,
    reportIds: [...new Set(reportIds as string[])],
  };
}

/**
 * Suspende (com prazo) ou bane, numa transaction:
 * - grava a ação em `moderationActions`;
 * - troca `users/{uid}.status` (o trigger aplica os efeitos);
 * - encerra a suspensão anterior, se houver: a punição nova substitui a
 *   velha, e a agendada não reativa por causa de um prazo antigo;
 * - resolve as denúncias citadas (`actioned`), que precisam ser contra esta
 *   pessoa e estar abertas.
 *
 * Suspender quem já está suspenso troca o prazo (pode encurtar ou alongar).
 * Banido não é rebaixado para suspenso: reative antes, para ficar registrado.
 */
export async function moderateUser(db: Firestore, moderatorId: string, input: ModerateUserRequest, now: Timestamp) {
  const userRef = db.doc(`users/${input.uid}`);
  const actionRef = db.collection('moderationActions').doc();
  const reportRefs = input.reportIds.map(id => db.doc(`reports/${id}`));

  return db.runTransaction(async tx => {
    const [userSnap, active, ...reportSnaps] = await Promise.all([
      tx.get(userRef),
      tx.get(activeSuspensions(db, input.uid)),
      ...reportRefs.map(ref => tx.get(ref)),
    ]);
    const user = userSnap.data() as User | undefined;
    if (!user) {
      throw fail('not-found', 'user_not_found', 'Usuário não encontrado (a conta pode ter sido excluída).');
    }
    if (user.status === 'banned') {
      throw fail('failed-precondition', 'already_banned', 'Esta conta já está banida. Reative antes de aplicar outra punição.');
    }
    for (const snap of reportSnaps) {
      const report = snap.data() as Report | undefined;
      if (!report) {
        throw fail('not-found', 'report_not_found', `Denúncia ${snap.id} não encontrada.`);
      }
      if (report.targetUserId !== input.uid) {
        throw fail('invalid-argument', 'report_mismatch', `A denúncia ${snap.id} é contra outra pessoa.`);
      }
      if (!OPEN_STATUSES.includes(report.status)) {
        throw fail('failed-precondition', 'report_closed', `A denúncia ${snap.id} já foi decidida.`);
      }
    }

    const action: ModerationAction = {
      id: actionRef.id,
      targetUserId: input.uid,
      type: input.type,
      reason: input.reason,
      note: input.note,
      reportIds: input.reportIds,
      contentRef: null,
      // `Date`, não Timestamp.fromMillis: ver docs/10-testes.md, 10.3.
      until: input.type === 'suspend' ? (new Date(now.toMillis() + input.days! * DAY_MS) as unknown as Timestamp) : null,
      liftedAt: null,
      moderatorId,
      automatic: false,
      createdAt: now,
    };
    tx.set(actionRef, action);
    for (const doc of active.docs) {
      tx.update(doc.ref, { liftedAt: now });
    }
    tx.update(userRef, { status: input.type === 'suspend' ? 'suspended' : 'banned', updatedAt: now });
    resolveReports(tx, reportRefs, moderatorId, action.id, input.note, now);
    return action;
  });
}

function resolveReports(tx: Transaction, refs: DocumentReference[], moderatorId: string, actionId: string, note: string, now: Timestamp) {
  for (const ref of refs) {
    tx.update(ref, { status: 'actioned', resolution: { moderatorId, actionId, note, at: now }, updatedAt: now });
  }
}

// ------------------------------------------------------------ reativar

export function parseRestoreUser(data: unknown): RestoreUserRequest {
  const raw = asRecord(data);
  if (!isId(raw.uid)) {
    throw fail('invalid-argument', 'invalid_input', 'uid inválido.');
  }
  return { uid: raw.uid, note: parseNote(raw.note, true)! };
}

/** Volta a conta para `active` pelo portal (antes do prazo, ou desfazendo um banimento). */
export async function restoreUser(db: Firestore, moderatorId: string, input: RestoreUserRequest, now: Timestamp) {
  const userRef = db.doc(`users/${input.uid}`);
  const actionRef = db.collection('moderationActions').doc();
  return db.runTransaction(async tx => {
    const [userSnap, active] = await Promise.all([tx.get(userRef), tx.get(activeSuspensions(db, input.uid))]);
    const user = userSnap.data() as User | undefined;
    if (!user) {
      throw fail('not-found', 'user_not_found', 'Usuário não encontrado (a conta pode ter sido excluída).');
    }
    if (user.status === 'active') {
      throw fail('failed-precondition', 'not_restricted', 'Esta conta já está ativa.');
    }
    for (const doc of active.docs) {
      tx.update(doc.ref, { liftedAt: now });
    }
    const action = restoreAction(actionRef.id, input.uid, moderatorId, input.note, now);
    tx.set(actionRef, action);
    tx.update(userRef, { status: 'active', updatedAt: now });
    return action;
  });
}

const restoreAction = (id: string, uid: string, moderatorId: string | null, note: string | null, now: Timestamp): ModerationAction => ({
  id,
  targetUserId: uid,
  type: 'restore',
  reason: null,
  note,
  reportIds: [],
  contentRef: null,
  until: null,
  moderatorId,
  automatic: moderatorId === null,
  createdAt: now,
});

// ------------------------------------------------- fim do prazo (agendada)

/**
 * Encerra as suspensões do portal cujo prazo passou: a conta volta para
 * `active` (o trigger reativa o login) e fica uma ação `restore` automática
 * no histórico. Cada uma numa transaction própria, que relê a ação e o
 * perfil: se a moderação agiu no meio (baniu, reativou, trocou o prazo), a
 * ação já tem `liftedAt` e é pulada. Se o status mudou por fora (o Console),
 * a suspensão só é encerrada, sem mexer no status.
 *
 * Suspensões feitas direto no Console não têm ação nem prazo: continuam
 * manuais.
 */
export async function liftExpiredSuspensions(db: Firestore, now: Timestamp) {
  const due = await db
    .collection('moderationActions')
    .where('type', '==', 'suspend')
    .where('liftedAt', '==', null)
    .where('until', '<=', now)
    .orderBy('until', 'asc')
    .limit(LIFT_BATCH)
    .get();

  let restored = 0;
  for (const doc of due.docs) {
    const didRestore = await db.runTransaction(async tx => {
      const action = (await tx.get(doc.ref)).data() as ModerationAction | undefined;
      if (!action || action.liftedAt != null) {
        return false;
      }
      const userRef = db.doc(`users/${action.targetUserId}`);
      const user = (await tx.get(userRef)).data() as User | undefined;
      tx.update(doc.ref, { liftedAt: now });
      if (user?.status !== 'suspended') {
        return false;
      }
      const restoreRef = db.collection('moderationActions').doc();
      tx.set(restoreRef, restoreAction(restoreRef.id, action.targetUserId, null, 'Fim do prazo da suspensão.', now));
      tx.update(userRef, { status: 'active', updatedAt: now });
      return true;
    });
    if (didRestore) {
      restored++;
    }
  }
  return { checked: due.size, restored };
}

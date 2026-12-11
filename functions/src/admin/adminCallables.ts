import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db } from '../lib/admin.js';
import {
  liftExpiredSuspensions as lift,
  moderateUser,
  parseModerateUser,
  parseRestoreUser,
  parseUpdateReport,
  restoreUser,
  updateReport,
} from './actions.js';
import type { ActionResponse, ListReportsResponse, ReportDetail, UserDetail } from './api.js';
import { getReportDetail, getUserDetail, listReports, parseGetReport, parseGetUser, parseListReports } from './queries.js';
import { requireModerator } from './shared.js';

// Callables do portal de moderação (pasta `admin/` deste repo). Todas exigem
// a claim `moderator`; as regras de `reports` e `moderationActions`
// continuam fechadas, então este é o único caminho para ler e decidir.

export const adminListReports = onCall(async (request): Promise<ListReportsResponse> => {
  requireModerator(request.auth);
  return listReports(db, parseListReports(request.data));
});

export const adminGetReport = onCall(async (request): Promise<ReportDetail> => {
  requireModerator(request.auth);
  return getReportDetail(db, parseGetReport(request.data).reportId);
});

export const adminGetUser = onCall(async (request): Promise<UserDetail> => {
  requireModerator(request.auth);
  return getUserDetail(db, await parseGetUser(db, request.data));
});

export const adminUpdateReport = onCall(async request => {
  const moderatorId = requireModerator(request.auth);
  const input = parseUpdateReport(request.data);
  await updateReport(db, moderatorId, input, Timestamp.now());
  logger.info(`adminUpdateReport: ${input.reportId} → ${input.status}`, { moderatorId });
  return { ok: true };
});

export const adminModerateUser = onCall(async (request): Promise<ActionResponse> => {
  const moderatorId = requireModerator(request.auth);
  const input = parseModerateUser(request.data);
  const action = await moderateUser(db, moderatorId, input, Timestamp.now());
  logger.info(`adminModerateUser: ${input.type} ${input.uid}`, { moderatorId, actionId: action.id, reportIds: input.reportIds });
  return { actionId: action.id };
});

export const adminRestoreUser = onCall(async (request): Promise<ActionResponse> => {
  const moderatorId = requireModerator(request.auth);
  const input = parseRestoreUser(request.data);
  const action = await restoreUser(db, moderatorId, input, Timestamp.now());
  logger.info(`adminRestoreUser: ${input.uid}`, { moderatorId, actionId: action.id });
  return { actionId: action.id };
});

// De hora em hora: o prazo é em dias, uma hora a mais não muda nada.
export const liftExpiredSuspensions = onSchedule({ schedule: 'every 60 minutes', timeZone: 'America/Sao_Paulo' }, async () => {
  const { checked, restored } = await lift(db, Timestamp.now());
  if (checked > 0) {
    logger.info(`liftExpiredSuspensions: ${restored} conta(s) reativada(s) de ${checked} suspensão(ões) vencida(s)`);
  }
});

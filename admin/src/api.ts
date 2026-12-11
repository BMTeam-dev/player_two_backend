import { FirebaseError } from 'firebase/app';
import { httpsCallable } from 'firebase/functions';
import type {
  ActionResponse,
  AdminErrorReason,
  GetReportRequest,
  GetUserRequest,
  ListReportsRequest,
  ListReportsResponse,
  ModerateUserRequest,
  ReportDetail,
  RestoreUserRequest,
  UpdateReportRequest,
  UserDetail,
} from '../../functions/src/admin/api';
import { functions } from './firebase';

export type * from '../../functions/src/admin/api';

const call =
  <Req, Res>(name: string) =>
  async (data: Req): Promise<Res> =>
    (await httpsCallable<Req, Res>(functions, name)(data)).data;

export const api = {
  listReports: call<ListReportsRequest, ListReportsResponse>('adminListReports'),
  getReport: call<GetReportRequest, ReportDetail>('adminGetReport'),
  getUser: call<GetUserRequest, UserDetail>('adminGetUser'),
  updateReport: call<UpdateReportRequest, { ok: true }>('adminUpdateReport'),
  moderateUser: call<ModerateUserRequest, ActionResponse>('adminModerateUser'),
  restoreUser: call<RestoreUserRequest, ActionResponse>('adminRestoreUser'),
};

/** A mensagem do servidor já vem em português; o resto vira uma genérica. */
export function errorMessage(error: unknown): string {
  if (error instanceof FirebaseError) {
    const reason = (error as FirebaseError & { details?: { reason?: AdminErrorReason } }).details?.reason;
    if (reason || ['functions/permission-denied', 'functions/not-found', 'functions/invalid-argument', 'functions/failed-precondition'].includes(error.code)) {
      return error.message;
    }
    if (error.code === 'functions/unauthenticated') {
      return 'Sua sessão expirou. Entre de novo.';
    }
  }
  return 'Algo deu errado. Confira a conexão e tente de novo.';
}

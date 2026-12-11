// Testes do portal de moderação: callables `admin*` e a agendada
// liftExpiredSuspensions, contra o emulador do Firestore (`npm test`). Os
// efeitos de trocar o status (trancar conversas, desativar o login) são do
// trigger, testado em moderation.test.ts: aqui só se confere o status.
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  liftExpiredSuspensions,
  moderateUser,
  parseModerateUser,
  parseUpdateReport,
  restoreUser,
  updateReport,
} from '../functions/src/admin/actions.js';
import { getReportDetail, getUserDetail, listReports, parseGetUser, PAGE_SIZE } from '../functions/src/admin/queries.js';
import { requireModerator, toPlain } from '../functions/src/admin/shared.js';
import type { ReportPriority, ReportStatus } from '../functions/src/types.js';

const NOW = Timestamp.fromMillis(Date.parse('2026-12-10T15:00:00Z'));
const at = (minutes: number) => Timestamp.fromMillis(NOW.toMillis() + minutes * 60_000);
const DAY_MIN = 24 * 60;
const MOD = 'mod1';

const reason = (e: unknown) => (e as { details?: { reason?: string } }).details?.reason;
const expectReason = async (p: Promise<unknown>, r: string) => {
  const error = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(reason(error)).toBe(r);
};

describe('requireModerator', () => {
  it('exige login e a claim moderator', () => {
    expect(() => requireModerator(undefined)).toThrow();
    expect(reason(catchSync(() => requireModerator({ uid: 'x', token: {} })))).toBe('not_moderator');
    expect(reason(catchSync(() => requireModerator({ uid: 'x', token: { moderator: 'true' } })))).toBe('not_moderator');
    expect(requireModerator({ uid: 'x', token: { moderator: true } })).toBe('x');
  });
});

describe('toPlain', () => {
  it('troca Timestamp por milissegundos em qualquer profundidade', () => {
    expect(toPlain({ a: NOW, b: [{ c: NOW }], d: null, e: 'x' })).toEqual({
      a: NOW.toMillis(),
      b: [{ c: NOW.toMillis() }],
      d: null,
      e: 'x',
    });
  });
});

describe('validação', () => {
  it('suspensão exige prazo inteiro de 1 a 365 dias e nota', () => {
    const base = { uid: 'mallory', type: 'suspend', reason: 'fraud', note: 'golpe confirmado', reportIds: [] };
    expect(parseModerateUser({ ...base, days: 7 })).toMatchObject({ days: 7 });
    for (const days of [0, 366, 1.5, '7', undefined]) {
      expect(reason(catchSync(() => parseModerateUser({ ...base, days })))).toBe('invalid_input');
    }
    expect(reason(catchSync(() => parseModerateUser({ ...base, days: 7, note: ' ' })))).toBe('invalid_input');
    expect(parseModerateUser({ ...base, type: 'ban', days: 9 })).toMatchObject({ days: null });
  });

  it('arquivar exige nota; marcar em análise não', () => {
    expect(reason(catchSync(() => parseUpdateReport({ reportId: 'r1', status: 'dismissed' })))).toBe('invalid_input');
    expect(parseUpdateReport({ reportId: 'r1', status: 'reviewing' })).toMatchObject({ note: null });
    expect(reason(catchSync(() => parseUpdateReport({ reportId: 'r1', status: 'actioned', note: 'xxx' })))).toBe('invalid_input');
  });
});

describe('portal de moderação (emulador)', () => {
  let app: App;
  let db: Firestore;
  let n = 0;

  const seedUser = (uid: string, status = 'active') =>
    db.doc(`users/${uid}`).set({ uid, username: uid, displayName: uid.toUpperCase(), avatarUrl: null, status, createdAt: NOW });

  const seedReport = async (fields: { status?: ReportStatus; priority?: ReportPriority; createdAt?: Timestamp; target?: string; reporter?: string } = {}) => {
    const id = `r${String(++n).padStart(3, '0')}`;
    await db.doc(`reports/${id}`).set({
      id,
      reporterId: fields.reporter ?? 'alice',
      targetType: 'user',
      targetId: fields.target ?? 'mallory',
      targetUserId: fields.target ?? 'mallory',
      reason: 'harassment',
      details: null,
      evidence: { conversationId: null, messageIds: [] },
      status: fields.status ?? 'open',
      priority: fields.priority ?? 'normal',
      resolution: null,
      createdAt: fields.createdAt ?? at(n),
      updatedAt: fields.createdAt ?? at(n),
    });
    return id;
  };
  const get = async (path: string) => (await db.doc(path).get()).data();
  const actionsOf = async (uid: string) =>
    (await db.collection('moderationActions').where('targetUserId', '==', uid).get()).docs.map(d => d.data());

  beforeAll(() => {
    app = initializeApp({ projectId: 'demo-mynoobpro' }, 'admin-test');
    db = getFirestore(app);
  });

  afterAll(async () => {
    await deleteApp(app);
  });

  beforeEach(async () => {
    await Promise.all(
      ['users', 'usernames', 'reports', 'moderationActions', 'conversations', 'listings'].map(c => db.recursiveDelete(db.collection(c))),
    );
    await Promise.all([seedUser('alice'), seedUser('mallory'), seedUser('bob')]);
  });

  describe('listReports', () => {
    it('abertas das mais antigas para as mais novas, com nomes e contagens', async () => {
      const newer = await seedReport({ createdAt: at(10), priority: 'high' });
      const older = await seedReport({ createdAt: at(1) });
      await seedReport({ status: 'reviewing' });
      await seedReport({ status: 'dismissed' });

      const res = await listReports(db, { status: 'open' });
      expect(res.reports.map(r => r.report.id)).toEqual([older, newer]);
      expect(res.reports[0]).toMatchObject({
        reporter: { uid: 'alice', displayName: 'ALICE' },
        target: { uid: 'mallory', status: 'active' },
        report: { createdAt: at(1).toMillis() },
      });
      expect(res.counts).toEqual({ open: 2, reviewing: 1, openHigh: 1 });
      expect(res.nextCursor).toBeNull();
    });

    it('filtra por prioridade e pagina', async () => {
      await seedReport({ priority: 'low' });
      for (let i = 0; i < PAGE_SIZE + 2; i++) {
        await seedReport({ priority: 'high' });
      }
      const first = await listReports(db, { status: 'open', priority: 'high' });
      expect(first.reports).toHaveLength(PAGE_SIZE);
      expect(first.reports.every(r => r.report.priority === 'high')).toBe(true);
      const second = await listReports(db, { status: 'open', priority: 'high', cursor: first.nextCursor });
      expect(second.reports).toHaveLength(2);
      expect(second.nextCursor).toBeNull();
    });

    it('denunciado com conta excluída aparece sem nome', async () => {
      await seedReport({ target: 'ghost' });
      const res = await listReports(db, { status: 'open' });
      expect(res.reports[0]!.target).toEqual({ uid: 'ghost', username: null, displayName: null, status: null });
    });
  });

  describe('getReportDetail', () => {
    it('traz o conteúdo, a conversa com a evidência antiga e o histórico do denunciado', async () => {
      await db.doc('conversations/c1').set({ id: 'c1', participantIds: ['alice', 'mallory'] });
      const msg = (id: string, minutes: number, senderId = 'mallory') =>
        db.doc(`conversations/c1/messages/${id}`).set({ id, senderId, type: 'text', text: id, systemEvent: null, flagged: false, createdAt: at(minutes) });
      await msg('m_old', -10_000);
      for (let i = 0; i < 65; i++) {
        await msg(`m${i}`, i, i % 2 ? 'alice' : 'mallory');
      }
      const id = await seedReport();
      await db.doc(`reports/${id}`).update({ targetType: 'message', targetId: 'm64', evidence: { conversationId: 'c1', messageIds: ['m64', 'm_old'] } });
      const other = await seedReport({ reporter: 'bob' });
      await seedReport({ target: 'bob' });

      const detail = await getReportDetail(db, id);
      expect(detail.content).toMatchObject({ targetType: 'message', message: { id: 'm64', text: 'm64' } });
      const ids = detail.conversation!.messages.map(m => m.id);
      expect(ids[0]).toBe('m_old'); // a citada mais antiga entra, em ordem
      expect(ids).toContain('m64');
      expect(ids).toHaveLength(61);
      expect(detail.conversation!.people.mallory).toMatchObject({ displayName: 'MALLORY' });
      // O histórico não repete a denúncia aberta.
      expect(detail.history.reports.map(r => r.report.id)).toEqual([other]);
      expect(detail.target).toMatchObject({ uid: 'mallory', activeSuspension: null, reportsFiled: 0 });
      expect(detail.reporter).toMatchObject({ uid: 'alice' });
    });

    it('denúncia inexistente', async () => {
      await expectReason(getReportDetail(db, 'nope'), 'report_not_found');
    });
  });

  describe('getUserDetail', () => {
    it('acha por @username e por uid', async () => {
      await db.doc('usernames/mallory').set({ uid: 'mallory', createdAt: NOW });
      expect(await parseGetUser(db, { username: '@Mallory' })).toBe('mallory');
      expect(await parseGetUser(db, { uid: 'mallory' })).toBe('mallory');
      await expectReason(parseGetUser(db, { username: 'ninguem' }), 'user_not_found');
    });

    it('conta excluída ainda abre se tiver histórico', async () => {
      await seedReport({ target: 'ghost' });
      expect((await getUserDetail(db, 'ghost')).user).toMatchObject({ status: null });
      await expectReason(getUserDetail(db, 'nobody'), 'user_not_found');
    });
  });

  describe('updateReport', () => {
    it('marca em análise, devolve e arquiva com nota; decidida não muda mais', async () => {
      const id = await seedReport();
      await updateReport(db, MOD, { reportId: id, status: 'reviewing', note: null }, NOW);
      expect(await get(`reports/${id}`)).toMatchObject({ status: 'reviewing', resolution: null });
      await updateReport(db, MOD, { reportId: id, status: 'dismissed', note: 'sem evidência' }, NOW);
      expect(await get(`reports/${id}`)).toMatchObject({
        status: 'dismissed',
        resolution: { moderatorId: MOD, actionId: null, note: 'sem evidência' },
      });
      await expectReason(updateReport(db, MOD, { reportId: id, status: 'open', note: null }, NOW), 'report_closed');
    });
  });

  describe('moderateUser', () => {
    it('suspende com prazo, grava a ação e resolve as denúncias citadas', async () => {
      const r1 = await seedReport();
      const r2 = await seedReport({ status: 'reviewing' });
      const untouched = await seedReport();

      const action = await moderateUser(
        db,
        MOD,
        { uid: 'mallory', type: 'suspend', reason: 'harassment', note: 'ofensas repetidas', days: 7, reportIds: [r1, r2] },
        NOW,
      );

      expect((await get('users/mallory'))!.status).toBe('suspended');
      expect(await get(`moderationActions/${action.id}`)).toMatchObject({
        type: 'suspend',
        moderatorId: MOD,
        automatic: false,
        liftedAt: null,
        reportIds: [r1, r2],
        until: at(7 * DAY_MIN),
      });
      for (const id of [r1, r2]) {
        expect(await get(`reports/${id}`)).toMatchObject({ status: 'actioned', resolution: { actionId: action.id, moderatorId: MOD } });
      }
      expect((await get(`reports/${untouched}`))!.status).toBe('open');
      expect((await getUserDetail(db, 'mallory')).user.activeSuspension).toEqual({ actionId: action.id, until: at(7 * DAY_MIN).toMillis() });
    });

    it('nova punição encerra a suspensão anterior; banido não é rebaixado', async () => {
      const first = await moderateUser(db, MOD, { uid: 'mallory', type: 'suspend', reason: 'spam', note: 'spam', days: 3, reportIds: [] }, NOW);
      const ban = await moderateUser(db, MOD, { uid: 'mallory', type: 'ban', reason: 'fraud', note: 'golpe', days: null, reportIds: [] }, at(5));
      expect((await get(`moderationActions/${first.id}`))!.liftedAt).toEqual(at(5));
      expect(await get(`moderationActions/${ban.id}`)).toMatchObject({ type: 'ban', until: null });
      expect((await get('users/mallory'))!.status).toBe('banned');
      await expectReason(
        moderateUser(db, MOD, { uid: 'mallory', type: 'suspend', reason: 'spam', note: 'spam', days: 1, reportIds: [] }, NOW),
        'already_banned',
      );
    });

    it('recusa denúncia contra outra pessoa, já decidida ou inexistente, sem gravar nada', async () => {
      const againstBob = await seedReport({ target: 'bob' });
      const closed = await seedReport({ status: 'dismissed' });
      const input = { uid: 'mallory', type: 'ban' as const, reason: 'fraud' as const, note: 'golpe', days: null };
      await expectReason(moderateUser(db, MOD, { ...input, reportIds: [againstBob] }, NOW), 'report_mismatch');
      await expectReason(moderateUser(db, MOD, { ...input, reportIds: [closed] }, NOW), 'report_closed');
      await expectReason(moderateUser(db, MOD, { ...input, reportIds: ['nope'] }, NOW), 'report_not_found');
      await expectReason(moderateUser(db, MOD, { ...input, uid: 'ghost', reportIds: [] }, NOW), 'user_not_found');
      expect((await get('users/mallory'))!.status).toBe('active');
      expect(await actionsOf('mallory')).toEqual([]);
    });
  });

  describe('restoreUser', () => {
    it('reativa, encerra a suspensão e registra; conta ativa é recusada', async () => {
      const suspension = await moderateUser(db, MOD, { uid: 'mallory', type: 'suspend', reason: 'spam', note: 'spam', days: 30, reportIds: [] }, NOW);
      const restore = await restoreUser(db, MOD, { uid: 'mallory', note: 'recurso aceito' }, at(60));
      expect((await get('users/mallory'))!.status).toBe('active');
      expect((await get(`moderationActions/${suspension.id}`))!.liftedAt).toEqual(at(60));
      expect(await get(`moderationActions/${restore.id}`)).toMatchObject({ type: 'restore', reason: null, moderatorId: MOD, automatic: false });
      await expectReason(restoreUser(db, MOD, { uid: 'mallory', note: 'de novo' }, NOW), 'not_restricted');
    });
  });

  describe('liftExpiredSuspensions', () => {
    it('reativa só as vencidas; encerra sem reativar se o status mudou por fora', async () => {
      await seedUser('carol');
      const due = await moderateUser(db, MOD, { uid: 'mallory', type: 'suspend', reason: 'spam', note: 'spam', days: 1, reportIds: [] }, NOW);
      await moderateUser(db, MOD, { uid: 'bob', type: 'suspend', reason: 'spam', note: 'spam', days: 10, reportIds: [] }, NOW);
      const outside = await moderateUser(db, MOD, { uid: 'carol', type: 'suspend', reason: 'spam', note: 'spam', days: 1, reportIds: [] }, NOW);
      await db.doc('users/carol').update({ status: 'banned' }); // banida pelo Console

      const later = at(DAY_MIN + 30);
      expect(await liftExpiredSuspensions(db, later)).toEqual({ checked: 2, restored: 1 });

      expect((await get('users/mallory'))!.status).toBe('active');
      expect((await get(`moderationActions/${due.id}`))!.liftedAt).toEqual(later);
      expect((await actionsOf('mallory')).find(a => a.type === 'restore')).toMatchObject({ automatic: true, moderatorId: null });
      expect((await get('users/bob'))!.status).toBe('suspended');
      expect((await get('users/carol'))!.status).toBe('banned');
      expect((await get(`moderationActions/${outside.id}`))!.liftedAt).toEqual(later);

      // Rodar de novo não acha mais nada.
      expect(await liftExpiredSuspensions(db, later)).toEqual({ checked: 0, restored: 0 });
    });
  });
});

function catchSync(fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return null;
}

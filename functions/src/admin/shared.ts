import { HttpsError, type FunctionsErrorCode } from 'firebase-functions/v2/https';
import type { AdminErrorReason, Plain } from './api.js';

export const NOTE_MAX = 1000;
export const DAY_MS = 24 * 60 * 60_000;

export const fail = (code: FunctionsErrorCode, reason: AdminErrorReason, message: string) =>
  new HttpsError(code, message, { reason });

/**
 * Só quem tem a custom claim `moderator` (scripts/set-moderator.ts). A claim
 * vem dentro do ID token: não custa leitura no banco, e tirar o acesso vale
 * assim que o token renova (até 1 h), ou na hora se o script revogar.
 */
export function requireModerator(auth: { uid: string; token: Record<string, unknown> } | undefined) {
  if (!auth) {
    throw new HttpsError('unauthenticated', 'Faça login para continuar.');
  }
  if (auth.token.moderator !== true) {
    throw fail('permission-denied', 'not_moderator', 'Sua conta não tem acesso de moderação.');
  }
  return auth.uid;
}

/** Timestamp → milissegundos, recursivo: o JSON das callables não leva Timestamp. */
export const toPlain = <T>(value: T) => convert(value) as Plain<T>;

// Pelo formato, não por `instanceof`: os testes usam outra cópia do
// firebase-admin (docs/10-testes.md, 10.3).
const isTimestamp = (v: object): v is { toMillis(): number } =>
  typeof (v as { toMillis?: unknown }).toMillis === 'function';

function convert(value: unknown): unknown {
  if (value !== null && typeof value === 'object' && isTimestamp(value)) {
    return value.toMillis();
  }
  if (Array.isArray(value)) {
    return value.map(convert);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convert(v)]));
  }
  return value;
}

export const asRecord = (data: unknown) => (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;

/** Nota da moderação: texto aparado, até NOTE_MAX; `required` exige pelo menos 3 caracteres. */
export function parseNote(raw: unknown, required: boolean): string | null {
  const note = typeof raw === 'string' ? raw.trim() : '';
  if (note.length > NOTE_MAX) {
    throw fail('invalid-argument', 'invalid_input', `A nota deve ter até ${NOTE_MAX} caracteres.`);
  }
  if (required && note.length < 3) {
    throw fail('invalid-argument', 'invalid_input', 'Escreva uma nota explicando a decisão.');
  }
  return note.length > 0 ? note : null;
}

export { isId } from '../sessions/shared.js';

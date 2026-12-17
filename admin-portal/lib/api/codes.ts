// Six-digit codes for two-step sign-in, email verification and password reset. Only a hash is stored;
// a code expires after 10 minutes and allows 5 wrong tries. In development (no RESEND_API_KEY) the code
// is always 123456, like the app's offline mode; otherwise it is random and emailed.
import { createHash, randomInt } from 'node:crypto';
import type { Db } from 'mongodb';
import type { StoredDoc } from '../db/mapping';
import { isDemoDb } from '../db/demo';
import { newId } from '../db/repository';
import { sendEmail } from '../email/send';
import { emails } from '../email/templates';

export type CodePurpose = 'two_factor' | 'verify_email' | 'reset_password';
type AuthCode = { _id: string; userId: string; purpose: CodePurpose; codeHash: string; expiresAt: Date; attempts: number };

const MINUTES = 10;
const MAX_ATTEMPTS = 5;
export const DEV_CODE = '123456';

const codes = (db: Db) => db.collection<AuthCode>('authCodes');
const hash = (userId: string, code: string) => createHash('sha256').update(`${userId}:${code.trim()}`).digest('hex');
// Demo data uses the dev code too, since its emails are never sent.
export const usesDevCodes = (db?: Db) => (!!db && isDemoDb(db)) || (!process.env.RESEND_API_KEY && process.env.NODE_ENV !== 'production');

export async function ensureCodeIndexes(db: Db) {
  await Promise.all([
    codes(db).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    codes(db).createIndex({ userId: 1, purpose: 1 }),
  ]);
}

const SUBJECT: Record<CodePurpose, string> = {
  two_factor: 'Your sign-in code',
  verify_email: 'Confirm your email',
  reset_password: 'Reset your password',
};

// Creates a code (replacing any earlier one for the same purpose) and emails it. Returns the challenge id.
export async function sendCode(db: Db, user: StoredDoc, purpose: CodePurpose) {
  const code = usesDevCodes(db) ? DEV_CODE : String(randomInt(0, 1_000_000)).padStart(6, '0');
  await codes(db).deleteMany({ userId: user._id, purpose });
  const id = newId();
  await codes(db).insertOne({ _id: id, userId: user._id, purpose, codeHash: hash(user._id, code), expiresAt: new Date(Date.now() + MINUTES * 60_000), attempts: 0 });
  const first = String(user.name ?? '').split(' ')[0] || 'there';
  await sendEmail(db, emails.generic(`code_${purpose}`, String(user.email), SUBJECT[purpose], SUBJECT[purpose], [
    `Hi ${first},`, `Your code is ${code}. It expires in ${MINUTES} minutes.`, 'If you didn’t ask for it, you can ignore this email.',
  ]));
  return id;
}

// true when the code is right (and consumes it). Wrong codes count towards the limit.
export async function checkCode(db: Db, userId: string, purpose: CodePurpose, code: string) {
  const doc = await codes(db).findOne({ userId, purpose, expiresAt: { $gt: new Date() } });
  if (!doc || doc.attempts >= MAX_ATTEMPTS) return false;
  if (doc.codeHash !== hash(userId, code)) {
    await codes(db).updateOne({ _id: doc._id }, { $inc: { attempts: 1 } });
    return false;
  }
  await codes(db).deleteOne({ _id: doc._id });
  return true;
}

export async function challengeUser(db: Db, challengeId: string, purpose: CodePurpose) {
  const doc = await codes(db).findOne({ _id: challengeId, purpose, expiresAt: { $gt: new Date() } });
  return doc?.userId ?? null;
}

// One-time setup codes: how an account created by an admin (no password yet) gets its password,
// and how an admin can let a locked-out user set a new one. Only a hash of the code is stored.
import { createHash, randomInt } from 'node:crypto';
import type { Db } from 'mongodb';
import { auditCollection, recordAudit } from '../audit';
import type { StoredDoc } from '../db/mapping';
import { hashPassword } from '../password';
import { emails } from '../email/templates';
import { ServiceError, type Actor } from './common';
import { emailUser } from './mail';

export const SETUP_CODE_DAYS = 7;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

type SetupToken = { _id: string; userId: string; createdAt: Date; expiresAt: Date; createdBy: string };

const tokens = (db: Db) => db.collection<SetupToken>('setupTokens');
const normalize = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const hashCode = (code: string) => createHash('sha256').update(normalize(code)).digest('hex');

export function generateCode() {
  const chars = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

// Issues a new code (any earlier code for the user stops working) and emails it. The plain code is
// also returned once, so the admin can pass it on if the email doesn't arrive.
export async function issueSetupCode(db: Db, actor: Actor, userId: string) {
  const user = await db.collection<StoredDoc>('users').findOne({ _id: userId });
  if (!user) throw new ServiceError('This account no longer exists.');
  if (user.role === 'admin') throw new ServiceError('Admin passwords cannot be reset with a setup code.');
  const code = generateCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SETUP_CODE_DAYS * 86400_000);
  await tokens(db).deleteMany({ userId });
  await tokens(db).insertOne({ _id: hashCode(code), userId, createdAt: now, expiresAt, createdBy: actor.id });
  await recordAudit(db, {
    action: 'update', event: 'setup_code.issued', actorId: actor.id, actorName: actor.name,
    collection: 'users', recordId: userId, summary: String(user.name), meta: { expiresAt: expiresAt.toISOString() },
  });
  const delivery = await emailUser(db, userId, (u) => emails.setupCode(u.email, u.name, code, expiresAt, u.role));
  return { code, expiresAt, delivery };
}

export async function pendingSetupCode(db: Db, userId: string) {
  const token = await tokens(db).findOne({ userId, expiresAt: { $gt: new Date() } });
  return token ? { createdAt: token.createdAt, expiresAt: token.expiresAt } : null;
}

// Used by the app (Phase 5): email + code + new password. Sets the password, marks the email as
// verified (the code reached them) and consumes the code. Same error for every kind of failure.
export async function redeemSetupCode(db: Db, emailInput: string, code: string, newPassword: string) {
  const email = emailInput.trim().toLowerCase();
  if (newPassword.length < 8) throw new ServiceError('Choose a password of at least 8 characters.', { password: 'At least 8 characters' });

  const since = new Date(Date.now() - LOCK_MINUTES * 60_000).toISOString();
  const failures = await auditCollection(db).countDocuments({ action: 'setup_code_failed', 'meta.email': email, at: { $gte: since } });
  if (failures >= MAX_FAILED) throw new ServiceError(`Too many attempts. Try again in ${LOCK_MINUTES} minutes.`);

  const user = await db.collection<StoredDoc>('users').findOne({ email });
  const token = user && (await tokens(db).findOne({ _id: hashCode(code), userId: user._id, expiresAt: { $gt: new Date() } }));
  if (!user || !token || user.suspended) {
    await recordAudit(db, { action: 'setup_code_failed', actorId: user?._id ?? null, actorName: null, meta: { email } });
    throw new ServiceError('That code is not valid. Ask the Shift & Thrive team for a new one.');
  }

  await db.collection<StoredDoc>('users').updateOne(
    { _id: user._id },
    { $set: { password: await hashPassword(newPassword), emailVerified: true, updatedAt: new Date().toISOString() } },
  );
  await tokens(db).deleteMany({ userId: user._id });
  await recordAudit(db, {
    action: 'update', event: 'setup_code.redeemed', actorId: user._id, actorName: String(user.name),
    collection: 'users', recordId: user._id, summary: String(user.name), changes: { password: { from: '[redacted]', to: '[redacted]' } },
  });
  return { id: user._id, role: String(user.role) };
}

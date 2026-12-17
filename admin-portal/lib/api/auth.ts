// App authentication (port of src/context/AuthContext.js, done on the server).
// Sign-in failures are rate-limited per email, and every error is worded so it never reveals
// whether an email is registered.
import type { Db } from 'mongodb';
import { auditCollection, recordAudit } from '../audit';
import type { StoredDoc } from '../db/mapping';
import { repository } from '../db/repository';
import { hashPassword, verifyPassword } from '../password';
import { asServiceError, ServiceError } from '../services/common';
import { redeemSetupCode } from '../services/setup-codes';
import { challengeUser, checkCode, sendCode } from './codes';
import { ApiError } from './http';
import { endAllSessions, issueTokens } from './tokens';

export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;
const users = (db: Db) => db.collection<StoredDoc>('users');
const norm = (e: string) => e.trim().toLowerCase();

export function passwordError(pw: string) {
  if (pw.length < 8) return 'Use at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use letters and numbers.';
  return null;
}

// Defaults for a therapist who signs up in the app. Not visible to clients until an admin approves.
const PRO_DEFAULTS = {
  proType: 'psychologist', title: '', verified: false, verificationStatus: 'not_submitted', rating: null, reviews: 0,
  price: 60, sessionLength: 45, about: '', specialties: [], services: [], ageGroups: [], modalities: [], gender: null,
  location: '', languages: ['English'], sessionTypes: ['online'], cancellationHours: 24,
  availability: { 0: [], 1: ['10:00', '11:00', '14:00', '15:00'], 2: ['10:00', '11:00', '14:00', '15:00'], 3: ['10:00', '11:00', '14:00', '15:00'], 4: ['10:00', '11:00', '14:00', '15:00'], 5: [], 6: [] },
};

export type SignUpInput = {
  name: string; email: string; password: string; role: 'client' | 'pro'; proType?: 'psychologist' | 'psychiatrist'; phone?: string; title?: string; license?: string;
};

export async function signUp(db: Db, input: SignUpInput, userAgent: string | null = null) {
  const email = norm(input.email);
  const pwErr = passwordError(input.password);
  if (pwErr) throw new ApiError(400, pwErr, { password: pwErr });
  if (await users(db).countDocuments({ email })) throw new ApiError(409, 'An account with this email already exists.', { email: 'Already registered' });
  const values: Record<string, unknown> = {
    ...(input.role === 'pro' ? {
      ...PRO_DEFAULTS, proType: input.proType ?? 'psychologist', title: input.title || (input.proType === 'psychiatrist' ? 'Psychiatrist' : 'Clinical Psychologist'),
      ...(input.license ? { license: input.license } : {}),
    } : {}),
    role: input.role, name: input.name.trim(), email, password: await hashPassword(input.password),
    emailVerified: false, consentedAt: null, ...(input.phone ? { phone: input.phone } : {}),
  };
  // A client never sets approval fields; a therapist always starts unapproved.
  const user = await repository(db, 'users').create(values).catch(asServiceError);
  await recordAudit(db, { action: 'create', event: 'account.signed_up', actorId: user.id, actorName: user.name, collection: 'users', recordId: user.id, summary: user.name });
  const stored = (await users(db).findOne({ _id: user.id }))!;
  await sendCode(db, stored, 'verify_email');
  return { user: stored, tokens: await issueTokens(db, user.id, userAgent) };
}

async function lockedOut(db: Db, email: string) {
  const since = new Date(Date.now() - LOCK_MINUTES * 60_000).toISOString();
  return (await auditCollection(db).countDocuments({ action: 'app_sign_in_failed', 'meta.email': email, at: { $gte: since } })) >= MAX_FAILED;
}

// → { user, tokens } or { needsTwoFactor, challengeId }. Admin accounts cannot use the app API.
export async function signIn(db: Db, emailInput: string, password: string, userAgent: string | null = null) {
  const email = norm(emailInput);
  if (await lockedOut(db, email)) throw new ApiError(429, `Too many attempts. Try again in ${LOCK_MINUTES} minutes.`);
  const user = await users(db).findOne({ email });
  const ok = await verifyPassword((user?.password as string | null) ?? null, password);
  if (!user || !ok || user.role === 'admin') {
    await recordAudit(db, { action: 'app_sign_in_failed', actorId: user?._id ?? null, actorName: null, meta: { email } });
    if (user && !user.password && user.role !== 'admin') throw new ApiError(401, 'This account has no password yet. Use the setup code you were sent.', { code: 'setup_required' });
    throw new ApiError(401, 'Incorrect email or password.');
  }
  if (user.suspended) throw new ApiError(403, 'This account has been suspended. Contact support.');
  if (user.twoFactor) return { needsTwoFactor: true as const, challengeId: await sendCode(db, user, 'two_factor') };
  return { user, tokens: await issueTokens(db, user._id, userAgent) };
}

export async function verifyTwoFactor(db: Db, challengeId: string, code: string, userAgent: string | null = null) {
  const userId = await challengeUser(db, challengeId, 'two_factor');
  if (!userId || !(await checkCode(db, userId, 'two_factor', code))) throw new ApiError(400, 'That code is incorrect or expired.', { code: 'Incorrect' });
  const user = await users(db).findOne({ _id: userId });
  if (!user || user.suspended) throw new ApiError(403, 'This account can’t sign in.');
  return { user, tokens: await issueTokens(db, userId, userAgent) };
}

// First sign-in for admin-added therapists and organizations: the setup code sets the password.
export async function signInWithSetupCode(db: Db, email: string, code: string, password: string, userAgent: string | null = null) {
  const pwErr = passwordError(password);
  if (pwErr) throw new ApiError(400, pwErr, { password: pwErr });
  const { id } = await redeemSetupCode(db, email, code, password);
  const user = (await users(db).findOne({ _id: id }))!;
  return { user, tokens: await issueTokens(db, id, userAgent) };
}

export async function verifyEmail(db: Db, user: StoredDoc, code: string) {
  if (user.emailVerified) return;
  if (!(await checkCode(db, user._id, 'verify_email', code))) throw new ApiError(400, 'That code is incorrect or expired.', { code: 'Incorrect' });
  await users(db).updateOne({ _id: user._id }, { $set: { emailVerified: true, updatedAt: new Date().toISOString() } });
}

export const resendEmailCode = (db: Db, user: StoredDoc) => (user.emailVerified ? null : sendCode(db, user, 'verify_email'));

// Always succeeds, so the response doesn't reveal whether the email is registered.
export async function requestPasswordReset(db: Db, emailInput: string) {
  const user = await users(db).findOne({ email: norm(emailInput) });
  if (user && !user.suspended && user.role !== 'admin') await sendCode(db, user, 'reset_password');
}

export async function resetPassword(db: Db, emailInput: string, code: string, password: string) {
  const pwErr = passwordError(password);
  if (pwErr) throw new ApiError(400, pwErr, { password: pwErr });
  const user = await users(db).findOne({ email: norm(emailInput) });
  if (!user || user.role === 'admin' || !(await checkCode(db, user._id, 'reset_password', code))) {
    throw new ApiError(400, 'That code is incorrect or expired.', { code: 'Incorrect' });
  }
  await users(db).updateOne({ _id: user._id }, { $set: { password: await hashPassword(password), updatedAt: new Date().toISOString() } });
  await endAllSessions(db, user._id); // sign out every device
  await recordAudit(db, { action: 'update', event: 'account.password_reset', actorId: user._id, actorName: String(user.name), collection: 'users', recordId: user._id, summary: String(user.name) });
}

export async function changePassword(db: Db, user: StoredDoc, current: string, next: string, userAgent: string | null = null) {
  if (!(await verifyPassword((user.password as string | null) ?? null, current))) throw new ApiError(400, 'Your current password is incorrect.', { current: 'Incorrect' });
  const pwErr = passwordError(next);
  if (pwErr) throw new ApiError(400, pwErr, { password: pwErr });
  await users(db).updateOne({ _id: user._id }, { $set: { password: await hashPassword(next), updatedAt: new Date().toISOString() } });
  await endAllSessions(db, user._id);
  return issueTokens(db, user._id, userAgent); // this device stays signed in
}

export async function setTwoFactor(db: Db, user: StoredDoc, enabled: boolean, password: string) {
  if (!(await verifyPassword((user.password as string | null) ?? null, password))) throw new ApiError(400, 'Your password is incorrect.', { password: 'Incorrect' });
  await users(db).updateOne({ _id: user._id }, { $set: { twoFactor: enabled, updatedAt: new Date().toISOString() } });
}

export { ServiceError };

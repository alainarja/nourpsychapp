// /auth/* and /me/*: sign-up, sign-in, tokens, codes, profile, consents, notifications, account deletion.
import { z } from 'zod';
import type { StoredDoc } from '../../db/mapping';
import { repository } from '../../db/repository';
import { verifyPassword } from '../../password';
import { deleteAccount } from '../../services/accounts';
import { asServiceError } from '../../services/common';
import { publishedConsents } from '../../services/content';
import * as auth from '../auth';
import { ApiError, actorOf, parse, publicUser, type ApiUser } from '../http';
import { api } from '../router';
import { pageOf } from '../shape';
import { endOtherSessions, endSession, refreshTokens } from '../tokens';

const email = z.email('Enter a valid email').max(200);
const password = z.string().min(1, 'Required').max(200);
const code = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');
const ua = (req: Request) => req.headers.get('user-agent')?.slice(0, 200) ?? null;
const session = (r: { user: StoredDoc; tokens: unknown }) => ({ user: publicUser(r.user), ...(r.tokens as object) });

// ── Public auth ─────────────────────────────────────────────────────────────

api.public('POST', '/auth/sign-up', async ({ req, db }) => {
  const body = await parse(req, z.strictObject({
    name: z.string().trim().min(1, 'Required').max(120), email, password, role: z.enum(['client', 'pro']),
    proType: z.enum(['psychologist', 'psychiatrist']).optional(), phone: z.string().max(40).optional(),
    title: z.string().trim().max(120).optional(), license: z.string().trim().max(80).optional(),
  }));
  const r = await auth.signUp(db, body, ua(req));
  return Response.json({ ...session(r), pendingApproval: body.role === 'pro' }, { status: 201 });
});

api.public('POST', '/auth/sign-in', async ({ req, db }) => {
  const body = await parse(req, z.strictObject({ email, password }));
  const r = await auth.signIn(db, body.email, body.password, ua(req));
  return 'needsTwoFactor' in r ? r : session(r);
});

api.public('POST', '/auth/two-factor', async ({ req, db }) => {
  const body = await parse(req, z.strictObject({ challengeId: z.string().min(1), code }));
  return session(await auth.verifyTwoFactor(db, body.challengeId, body.code, ua(req)));
});

api.public('POST', '/auth/setup-code', async ({ req, db }) => {
  const body = await parse(req, z.strictObject({ email, code: z.string().trim().min(1, 'Required').max(40), password }));
  return session(await auth.signInWithSetupCode(db, body.email, body.code, body.password, ua(req)));
});

api.public('POST', '/auth/refresh', async ({ req, db }) => {
  const body = await parse(req, z.strictObject({ refreshToken: z.string().min(1) }));
  const tokens = await refreshTokens(db, body.refreshToken);
  if (!tokens) throw new ApiError(401, 'Please sign in again.');
  return tokens;
});

api.public('POST', '/auth/forgot-password', async ({ req, db }) => {
  const body = await parse(req, z.strictObject({ email }));
  await auth.requestPasswordReset(db, body.email);
  return { ok: true, message: 'If this email has an account, we sent a code.' };
});

api.public('POST', '/auth/reset-password', async ({ req, db }) => {
  const body = await parse(req, z.strictObject({ email, code, password }));
  await auth.resetPassword(db, body.email, body.code, body.password);
  return { ok: true };
});

// ── Signed-in auth ──────────────────────────────────────────────────────────

api.user('POST', '/auth/sign-out', async ({ db, sessionId }) => {
  await endSession(db, sessionId);
  return { ok: true };
});

// Signs out every other device; this one stays signed in.
api.user('POST', '/auth/sign-out-others', async ({ db, user, sessionId }) => {
  const r = await endOtherSessions(db, user._id, sessionId);
  return { signedOut: r.deletedCount };
});

api.user('POST', '/auth/verify-email', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ code }));
  await auth.verifyEmail(db, user, body.code);
  return { ok: true };
});

api.user('POST', '/auth/verify-email/resend', async ({ db, user }) => {
  await auth.resendEmailCode(db, user);
  return { ok: true };
});

api.user('POST', '/auth/change-password', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ current: password, password }));
  return auth.changePassword(db, user, body.current, body.password, ua(req)); // new tokens; other devices are signed out
});

api.user('PUT', '/auth/two-factor', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ enabled: z.boolean(), password }));
  await auth.setTwoFactor(db, user, body.enabled, body.password);
  return { twoFactor: body.enabled };
});

// ── Profile ─────────────────────────────────────────────────────────────────

api.user('GET', '/me', async ({ db, user }) => {
  const extra: Record<string, unknown> = {};
  if (user.role === 'client' && user.orgId) {
    const [org, member] = await Promise.all([
      db.collection<StoredDoc>('users').findOne({ _id: String(user.orgId) }),
      db.collection<StoredDoc>('orgMembers').findOne({ orgId: String(user.orgId), userId: user._id, status: 'active' }),
    ]);
    if (org && member) extra.employerPlan = { orgName: org.name, sessionsPerMember: org.sessionsPerMember, sessionsUsed: member.sessionsUsed };
  }
  const consents = await publishedConsents(db, user.role);
  const accepted = (user.consents as Record<string, boolean> | undefined) ?? {};
  extra.consentsNeeded = consents.filter((c) => c.required && !accepted[c.key]).map((c) => ({ key: c.key, version: c.version, title: c.title }));
  return { user: publicUser(user), ...extra };
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const common = {
  name: z.string().trim().min(1).max(120), phone: z.string().max(40),
  notificationPrefs: z.record(z.string(), z.union([z.boolean(), z.string().max(20)])),
  privacy: z.record(z.string(), z.boolean()),
};
const PROFILE = {
  client: z.strictObject({ ...common, concern: z.string().max(500), approach: z.string().max(200), matchPrefs: z.record(z.string(), z.unknown()) }).partial(),
  pro: z.strictObject({
    ...common, title: z.string().max(120), license: z.string().max(80), about: z.string().max(3000),
    specialties: z.array(z.string().max(80)).max(30), services: z.array(z.string().max(80)).max(30), ageGroups: z.array(z.string().max(40)).max(10),
    modalities: z.array(z.string().max(80)).max(30), gender: z.string().max(40).nullable(), location: z.string().max(120),
    languages: z.array(z.string().max(40)).min(1).max(10), sessionTypes: z.array(z.enum(['online', 'in-person'])).min(1),
    price: z.number().min(0).max(10_000), sessionLength: z.number().int().min(15).max(180), cancellationHours: z.number().int().min(0).max(168),
    availability: z.record(z.enum(['0', '1', '2', '3', '4', '5', '6']), z.array(time).max(24)), timeZone: z.string().max(60),
    blockedDates: z.array(z.iso.date()).max(366), payoutSchedule: z.string().max(40),
    payoutMethod: z.strictObject({ holder: z.string().min(1).max(120), bank: z.string().min(1).max(120), iban: z.string().min(8).max(40), country: z.string().max(60) }),
  }).partial(),
  org: z.strictObject({ ...common, contactName: z.string().trim().min(1).max(120) }).partial(),
};

api.user('PATCH', '/me', async ({ req, db, user }) => {
  const patch: Record<string, unknown> = await parse(req, PROFILE[user.role]);
  if (patch.payoutMethod) {
    // Only the last 4 digits of the IBAN are stored.
    const m = patch.payoutMethod as { holder: string; bank: string; iban: string; country: string };
    patch.payoutMethod = { holder: m.holder, bank: m.bank, ibanLast4: m.iban.replace(/\s/g, '').slice(-4), country: m.country };
  }
  const updated = await repository(db, 'users').update(user._id, patch).catch(asServiceError);
  return { user: publicUser({ ...(updated as Record<string, unknown>), _id: user._id, password: user.password }) };
});

// Everything stored about me, as JSON (privacy settings → "Download my data").
const EXPORT: Record<string, (id: string) => Record<string, unknown>> = {
  appointments: (id) => ({ $or: [{ clientId: id }, { proId: id }] }),
  notes: (id) => ({ proId: id }),
  assessments: (id) => ({ $or: [{ userId: id }, { administeredBy: id }] }),
  moods: (id) => ({ userId: id }),
  goals: (id) => ({ userId: id }),
  chats: (id) => ({ userId: id }),
  messages: (id) => ({ $or: [{ fromId: id }, { toId: id }] }),
  notifications: (id) => ({ userId: id }),
  favorites: (id) => ({ userId: id }),
  orders: (id) => ({ $or: [{ buyerId: id }, { sellerId: id }] }),
  products: (id) => ({ sellerId: id }),
  reviews: (id) => ({ $or: [{ clientId: id }, { proId: id }] }),
  medications: (id) => ({ $or: [{ clientId: id }, { proId: id }] }),
  prescriptions: (id) => ({ $or: [{ clientId: id }, { proId: id }] }),
  medLogs: (id) => ({ userId: id }),
  medReminders: (id) => ({ userId: id }),
  payouts: (id) => ({ proId: id }),
  orgMembers: (id) => ({ $or: [{ orgId: id }, { userId: id }] }),
};

api.user('GET', '/me/export', async ({ db, user }) => {
  const data: Record<string, unknown> = { exportedAt: new Date().toISOString(), profile: publicUser(user) };
  for (const [name, filter] of Object.entries(EXPORT)) {
    const rows = await db.collection<StoredDoc>(name).find(filter(user._id) as never).limit(5000).toArray();
    if (rows.length) data[name] = rows.map(({ _id, ...r }) => ({ id: _id, ...r }));
  }
  return data;
});

api.user('POST', '/me/consents', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ consents: z.record(z.string(), z.boolean()) }));
  const docs = await publishedConsents(db, user.role);
  const missing = docs.filter((c) => c.required && !body.consents[c.key]);
  if (missing.length) throw new ApiError(400, `Please accept: ${missing.map((c) => c.title).join(', ')}.`);
  const known = new Set(docs.map((c) => c.key));
  const consents = Object.fromEntries(Object.entries(body.consents).filter(([k]) => known.has(k)));
  const versions = Object.fromEntries(docs.map((c) => [c.key, c.version]));
  await repository(db, 'users').update(user._id, { consents, consentedAt: new Date().toISOString() }).catch(asServiceError);
  return { consents, versions };
});

api.user('DELETE', '/me', async ({ req, db, user }) => {
  const body = await parse(req, z.strictObject({ password }));
  if (!(await verifyPassword((user.password as string | null) ?? null, body.password))) throw new ApiError(400, 'Your password is incorrect.', { password: 'Incorrect' });
  await deleteAccount(db, actorOf(user), user._id, { self: true });
  return { ok: true };
});

// ── Notifications ───────────────────────────────────────────────────────────

api.user('GET', '/me/notifications', async ({ db, user, url }) => {
  const [page, unread] = await Promise.all([
    pageOf(db, 'notifications', { userId: user._id }, url),
    db.collection('notifications').countDocuments({ userId: user._id, read: false }),
  ]);
  return { ...page, unread };
});

api.user('POST', '/me/notifications/:id/read', async ({ db, user, params }) => {
  const r = await db.collection<StoredDoc>('notifications').updateOne({ _id: params.id, userId: user._id }, { $set: { read: true } });
  if (!r.matchedCount) throw new ApiError(404, 'Not found.');
  return { ok: true };
});

api.user('POST', '/me/notifications/read-all', async ({ db, user }) => {
  const r = await db.collection('notifications').updateMany({ userId: user._id, read: false }, { $set: { read: true } });
  return { updated: r.modifiedCount };
});

export type { ApiUser };

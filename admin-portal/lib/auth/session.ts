// Admin sessions: a random token in an httpOnly cookie; MongoDB stores only its SHA-256 hash.
// Every request re-checks the user, so suspending or demoting an admin ends their access at once.
import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import { getLiveDb } from '../db/client';
import type { StoredDoc } from '../db/mapping';
import type { AdminUser } from './credentials';

export const SESSION_COOKIE = 'st_admin_session';
const SESSION_HOURS = 12;

type SessionDoc = { _id: string; userId: string; createdAt: Date; expiresAt: Date; ip: string | null; userAgent: string | null };

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
// Always the live database, so demo mode never signs an admin out (or lets a demo account in).
const sessions = async () => (await getLiveDb()).collection<SessionDoc>('adminSessions');

export async function requestMeta() {
  const h = await headers();
  return {
    ip: h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? null,
    userAgent: h.get('user-agent')?.slice(0, 200) ?? null,
  };
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 3600_000);
  await (await sessions()).insertOne({ _id: hashToken(token), userId, createdAt: now, expiresAt, ...(await requestMeta()) });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

// The signed-in admin for this request, or null. Deduplicated per request.
export const getAdmin = cache(async (): Promise<AdminUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await connection(); // the expiry check below uses the current time: always evaluate per request
  const session = await (await sessions()).findOne({ _id: hashToken(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await (await getLiveDb()).collection<StoredDoc>('users').findOne({ _id: session.userId });
  if (!user || user.role !== 'admin' || user.suspended) return null;
  return { id: user._id, name: String(user.name), email: String(user.email) };
});

// For pages, server actions and route handlers: the admin, or a redirect to the sign-in page.
export async function requireAdmin(): Promise<AdminUser> {
  const admin = await getAdmin();
  if (!admin) redirect('/login');
  return admin;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await (await sessions()).deleteOne({ _id: hashToken(token) });
  jar.delete(SESSION_COOKIE);
}

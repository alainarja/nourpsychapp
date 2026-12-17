// App sessions: an access token (1 hour) and a refresh token (30 days), both random and stored only
// as SHA-256 hashes. Refreshing rotates both; an old refresh token stops working. Every request
// re-checks the user, so suspending or deleting an account ends access at once.
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from 'mongodb';
import { newId } from '../db/repository';
import type { StoredDoc } from '../db/mapping';

const ACCESS_MINUTES = 60;
const REFRESH_DAYS = 30;

type AppSession = {
  _id: string; userId: string; accessHash: string; accessExpiresAt: Date; refreshHash: string; refreshExpiresAt: Date;
  createdAt: Date; lastUsedAt: Date; userAgent: string | null;
};

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const sessions = (db: Db) => db.collection<AppSession>('appSessions');

export async function ensureTokenIndexes(db: Db) {
  await Promise.all([
    sessions(db).createIndex({ accessHash: 1 }, { unique: true }),
    sessions(db).createIndex({ refreshHash: 1 }, { unique: true }),
    sessions(db).createIndex({ userId: 1 }),
    sessions(db).createIndex({ refreshExpiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

function newPair() {
  const access = randomBytes(32).toString('base64url');
  const refresh = randomBytes(32).toString('base64url');
  const now = Date.now();
  return {
    access, refresh,
    accessExpiresAt: new Date(now + ACCESS_MINUTES * 60_000),
    refreshExpiresAt: new Date(now + REFRESH_DAYS * 86_400_000),
  };
}

const publicTokens = (p: ReturnType<typeof newPair>) => ({
  accessToken: p.access, refreshToken: p.refresh, expiresAt: p.accessExpiresAt.toISOString(),
});

export async function issueTokens(db: Db, userId: string, userAgent: string | null = null) {
  const p = newPair();
  const now = new Date();
  await sessions(db).insertOne({
    _id: newId(), userId, accessHash: hashToken(p.access), accessExpiresAt: p.accessExpiresAt,
    refreshHash: hashToken(p.refresh), refreshExpiresAt: p.refreshExpiresAt, createdAt: now, lastUsedAt: now, userAgent,
  });
  return publicTokens(p);
}

// The active user behind an access token, or null.
export async function userForAccessToken(db: Db, token: string) {
  const s = await sessions(db).findOne({ accessHash: hashToken(token), accessExpiresAt: { $gt: new Date() } });
  if (!s) return null;
  const user = await db.collection<StoredDoc>('users').findOne({ _id: s.userId });
  if (!user || user.suspended || user.role === 'admin') return null;
  return { user, sessionId: s._id };
}

export async function refreshTokens(db: Db, refreshToken: string) {
  const s = await sessions(db).findOne({ refreshHash: hashToken(refreshToken), refreshExpiresAt: { $gt: new Date() } });
  if (!s) return null;
  const user = await db.collection<StoredDoc>('users').findOne({ _id: s.userId });
  if (!user || user.suspended) {
    await sessions(db).deleteOne({ _id: s._id });
    return null;
  }
  const p = newPair();
  // Conditional on the old hash, so two concurrent refreshes can't both succeed.
  const r = await sessions(db).updateOne({ _id: s._id, refreshHash: s.refreshHash }, {
    $set: { accessHash: hashToken(p.access), accessExpiresAt: p.accessExpiresAt, refreshHash: hashToken(p.refresh), refreshExpiresAt: p.refreshExpiresAt, lastUsedAt: new Date() },
  });
  return r.modifiedCount ? publicTokens(p) : null;
}

export const endSession = (db: Db, sessionId: string) => sessions(db).deleteOne({ _id: sessionId });
// Password change / reset / suspension: sign out every device.
export const endAllSessions = (db: Db, userId: string) => sessions(db).deleteMany({ userId });
export const endOtherSessions = (db: Db, userId: string, keepId: string) => sessions(db).deleteMany({ userId, _id: { $ne: keepId } });

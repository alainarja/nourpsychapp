// Account-level actions for any role: suspend / restore, and delete with everything the account owns.
import type { Db } from 'mongodb';
import { diff, recordAudit } from '../audit';
import type { StoredDoc } from '../db/mapping';
import { emails } from '../email/templates';
import { auditedUpdate, getUser, notify, ServiceError, todayKey, type Actor } from './common';
import { emailUser } from './mail';
import { endAllSessions } from '../api/tokens';

export async function setSuspended(db: Db, actor: Actor, id: string, suspended: boolean, reason = '') {
  if (id === actor.id) throw new ServiceError("You can't suspend your own account.");
  const user = await getUser(db, id);
  if (!user) throw new ServiceError('Account not found.');
  if (user.role === 'admin') throw new ServiceError('Admin accounts are managed separately.');
  if (!!user.suspended === suspended) throw new ServiceError(suspended ? 'Already suspended.' : 'This account is not suspended.');
  const updated = await auditedUpdate(db, actor, 'users', id, {
    suspended, suspendedAt: suspended ? new Date().toISOString() : null,
  }, suspended ? 'account.suspended' : 'account.restored');
  if (suspended) await endAllSessions(db, id); // signed out of the app on every device
  await notify(db, id, suspended
    ? { title: 'Account suspended', body: reason.trim() || 'Contact support if you think this is a mistake.' }
    : { title: 'Account restored', body: 'You can use Shift & Thrive again.' });
  await emailUser(db, id, (u) => suspended ? emails.accountSuspended(u.email, u.name, reason.trim()) : emails.accountRestored(u.email, u.name));
  return updated;
}

// Sessions with someone else still to come. Deleting would silently cancel them, so it is blocked.
export async function upcomingSessions(db: Db, id: string) {
  return db.collection<StoredDoc>('appointments').countDocuments({
    $or: [{ clientId: id }, { proId: id }], status: 'booked', date: { $gte: todayKey() },
  });
}

// Recomputes a therapist's rating from their visible reviews.
export async function recomputeRating(db: Db, proId: string) {
  const [agg] = await db.collection<StoredDoc>('reviews')
    .aggregate<{ avg: number; n: number }>([{ $match: { proId, hidden: { $ne: true } } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }])
    .toArray();
  await db.collection<StoredDoc>('users').updateOne(
    { _id: proId, role: 'pro' },
    { $set: { rating: agg ? Math.round(agg.avg * 10) / 10 : null, reviews: agg?.n ?? 0 } },
  );
}

// Deletes the account and its data (the app's deleteAccount plus what it misses: orders, products,
// reports, favorites, org links, rating updates). Financial records of *other* people are kept:
// orders other clients placed for this therapist's products stay, pointing at a removed product.
// An admin deleting an account, or (self) a user deleting their own from the app.
export async function deleteAccount(db: Db, actor: Actor, id: string, { self = false } = {}) {
  if (id === actor.id && !self) throw new ServiceError("You can't delete your own account.");
  const user = await getUser(db, id);
  if (!user) throw new ServiceError('Account not found.');
  if (user.role === 'admin') throw new ServiceError('Admin accounts are managed separately.');
  const upcoming = await upcomingSessions(db, id);
  if (upcoming) {
    throw new ServiceError(`This account has ${upcoming} upcoming session${upcoming === 1 ? '' : 's'}. Cancel ${upcoming === 1 ? 'it' : 'them'} first so the other person is told.`);
  }

  const col = (name: string) => db.collection<StoredDoc>(name);
  const reviewedPros = user.role === 'client' ? await col('reviews').distinct('proId', { clientId: id }) : [];

  const removals: [string, Record<string, unknown>][] = [
    ['appointments', { $or: [{ clientId: id }, { proId: id }] }],
    ['messages', { $or: [{ fromId: id }, { toId: id }] }],
    ['notifications', { userId: id }],
    ['reviews', { $or: [{ clientId: id }, { proId: id }] }],
    ['notes', { $or: [{ clientId: id }, { proId: id }] }],
    ['assessments', { $or: [{ userId: id }, { administeredBy: id }] }],
    ['medications', { $or: [{ clientId: id }, { proId: id }] }],
    ['prescriptions', { $or: [{ clientId: id }, { proId: id }] }],
    ['clinicalProfiles', { $or: [{ clientId: id }, { proId: id }] }],
    ['medLogs', { userId: id }],
    ['medReminders', { userId: id }],
    ['moods', { userId: id }],
    ['goals', { userId: id }],
    ['chats', { userId: id }],
    ['favorites', { $or: [{ userId: id }, { proId: id }] }],
    ['paymentMethods', { userId: id }],
    ['payouts', { proId: id }],
    ['orders', { buyerId: id }],
    ['products', { sellerId: id }],
    ['reports', { reporterId: id }],
    ['orgMembers', { orgId: id }], // deleting an organization removes its member list
  ];
  const counts: Record<string, number> = {};
  for (const [name, filter] of removals) {
    const { deletedCount } = await col(name).deleteMany(filter as never);
    if (deletedCount) counts[name] = deletedCount;
  }

  // Links from other records.
  await col('orgMembers').updateMany({ userId: id }, { $unset: { userId: '' }, $set: { status: 'inactive' } });
  await col('users').updateMany({ role: 'org', proIds: id }, { $pull: { proIds: id } } as never);
  if (user.role === 'org') await col('users').updateMany({ orgId: id }, { $unset: { orgId: '' } });
  await db.collection('setupTokens').deleteMany({ userId: id });
  await col('users').deleteOne({ _id: id });
  await endAllSessions(db, id);
  for (const proId of reviewedPros) await recomputeRating(db, String(proId));

  const visible: Record<string, unknown> = { ...user };
  delete visible.password;
  await recordAudit(db, {
    action: 'delete', event: 'account.deleted', actorId: actor.id, actorName: actor.name, collection: 'users', recordId: id,
    summary: String(user.name), changes: diff(visible, null), meta: { removed: counts },
  });
  return counts;
}

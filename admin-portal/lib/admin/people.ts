// Read side of the People pages. Every function checks the admin session first.
import 'server-only';
import type { Filter } from 'mongodb';
import { requireAdmin } from '../auth/session';
import { getDb } from '../db/client';
import { fromMongo, type StoredDoc } from '../db/mapping';
import type { Actor } from '../services/common';
import { todayKey } from '../services/common';
import { pendingSetupCode } from '../services/setup-codes';
import { therapistStats } from '../services/therapists';

export type Person = Record<string, unknown> & { id: string; name: string; email: string };

const PAGE_SIZE = 25;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Everything except the password hash; plus whether a password is set at all.
function toPerson(doc: StoredDoc): Person {
  const { password, ...rest } = fromMongo<Record<string, unknown>>(doc)!;
  return { ...(rest as Person), hasPassword: !!password };
}

function searchFilter(q?: string): Filter<StoredDoc> {
  const term = q?.trim();
  if (!term) return {};
  const re = { $regex: escapeRegex(term), $options: 'i' };
  return { $or: [{ name: re }, { email: re }, { _id: term }] };
}

// The admin performing an action, as services expect it.
export async function currentActor(): Promise<Actor> {
  const admin = await requireAdmin();
  return { id: admin.id, name: admin.name };
}

export const THERAPIST_STATUSES = ['pending', 'approved', 'rejected', 'not_submitted'] as const;
export type TherapistStatus = (typeof THERAPIST_STATUSES)[number];

export async function listTherapists({ status, q, page = 1 }: { status?: string; q?: string; page?: number }) {
  await requireAdmin();
  const users = (await getDb()).collection<StoredDoc>('users');
  const base: Filter<StoredDoc> = { role: 'pro', ...searchFilter(q) };
  const filter: Filter<StoredDoc> = THERAPIST_STATUSES.includes(status as TherapistStatus) ? { ...base, verificationStatus: status } : base;
  const current = Math.max(1, page);
  const [rows, total, byStatus] = await Promise.all([
    users.find(filter).sort({ verificationSubmittedAt: -1, createdAt: -1 }).skip((current - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray(),
    users.countDocuments(filter),
    users.aggregate<{ _id: string; n: number }>([{ $match: { role: 'pro' } }, { $group: { _id: '$verificationStatus', n: { $sum: 1 } } }]).toArray(),
  ]);
  const counts = Object.fromEntries(byStatus.map((s) => [s._id, s.n])) as Record<string, number>;
  return { items: rows.map(toPerson), total, page: current, pageSize: PAGE_SIZE, counts };
}

export async function getTherapist(id: string) {
  await requireAdmin();
  const db = await getDb();
  const doc = await db.collection<StoredDoc>('users').findOne({ _id: id, role: 'pro' });
  if (!doc) return null;
  const [stats, setup, networks] = await Promise.all([
    therapistStats(db, id),
    pendingSetupCode(db, id),
    db.collection<StoredDoc>('users').find({ role: 'org', proIds: id }, { projection: { name: 1 } }).toArray(),
  ]);
  return { therapist: toPerson(doc), stats, setup, networks: networks.map((o) => ({ id: o._id, name: String(o.name) })) };
}

export async function listClients({ q, page = 1 }: { q?: string; page?: number }) {
  await requireAdmin();
  const db = await getDb();
  const users = db.collection<StoredDoc>('users');
  const filter: Filter<StoredDoc> = { role: 'client', ...searchFilter(q) };
  const current = Math.max(1, page);
  const [rows, total, orgs] = await Promise.all([
    users.find(filter).sort({ createdAt: -1 }).skip((current - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray(),
    users.countDocuments(filter),
    users.find({ role: 'org' }, { projection: { name: 1 } }).toArray(),
  ]);
  const orgNames = Object.fromEntries(orgs.map((o) => [o._id, String(o.name)]));
  return { items: rows.map(toPerson), total, page: current, pageSize: PAGE_SIZE, orgNames };
}

export async function getClient(id: string) {
  await requireAdmin();
  const db = await getDb();
  const doc = await db.collection<StoredDoc>('users').findOne({ _id: id, role: 'client' });
  if (!doc) return null;
  const appts = db.collection('appointments');
  const today = todayKey();
  const [upcoming, completed, cancelled, orders, setup, org, membership] = await Promise.all([
    appts.countDocuments({ clientId: id, status: 'booked', date: { $gte: today } }),
    appts.countDocuments({ clientId: id, status: 'completed' }),
    appts.countDocuments({ clientId: id, status: 'cancelled' }),
    db.collection('orders').countDocuments({ buyerId: id }),
    pendingSetupCode(db, id),
    doc.orgId ? db.collection<StoredDoc>('users').findOne({ _id: String(doc.orgId) }, { projection: { name: 1 } }) : null,
    db.collection<StoredDoc>('orgMembers').findOne({ userId: id }),
  ]);
  return {
    client: toPerson(doc),
    stats: { upcoming, completed, cancelled, orders },
    setup,
    org: org ? { id: org._id, name: String(org.name) } : null,
    membership: membership ? fromMongo<Record<string, unknown>>(membership) : null,
  };
}

export async function listOrganizations({ q }: { q?: string }) {
  await requireAdmin();
  const db = await getDb();
  const rows = await db.collection<StoredDoc>('users').find({ role: 'org', ...searchFilter(q) }).sort({ name: 1 }).toArray();
  const usage = await db.collection<StoredDoc>('orgMembers')
    .aggregate<{ _id: string; active: number; sessions: number }>([
      { $match: { status: { $ne: 'inactive' } } },
      { $group: { _id: '$orgId', active: { $sum: 1 }, sessions: { $sum: '$sessionsUsed' } } },
    ]).toArray();
  const byOrg = Object.fromEntries(usage.map((u) => [u._id, u]));
  return rows.map((r) => Object.assign(toPerson(r), { seatsUsed: byOrg[r._id]?.active ?? 0, sessionsUsed: byOrg[r._id]?.sessions ?? 0 }));
}

export async function getOrganization(id: string) {
  await requireAdmin();
  const db = await getDb();
  const users = db.collection<StoredDoc>('users');
  const doc = await users.findOne({ _id: id, role: 'org' });
  if (!doc) return null;
  const proIds = (doc.proIds as string[]) ?? [];
  const [members, providers, available, setup] = await Promise.all([
    db.collection<StoredDoc>('orgMembers').find({ orgId: id }).sort({ status: 1, name: 1 }).toArray(),
    users.find({ _id: { $in: proIds } }, { projection: { name: 1, title: 1, verified: 1, suspended: 1 } }).toArray(),
    users.find({ role: 'pro', verified: true, suspended: { $ne: true }, _id: { $nin: proIds } }, { projection: { name: 1, title: 1 } }).sort({ name: 1 }).toArray(),
    pendingSetupCode(db, id),
  ]);
  return {
    org: toPerson(doc),
    members: members.map((m) => fromMongo<Record<string, unknown> & { id: string }>(m)!),
    providers: providers.map((p) => ({ id: p._id, name: String(p.name), title: String(p.title ?? ''), active: !!p.verified && !p.suspended })),
    available: available.map((p) => ({ id: p._id, name: String(p.name), title: String(p.title ?? '') })),
    setup,
  };
}

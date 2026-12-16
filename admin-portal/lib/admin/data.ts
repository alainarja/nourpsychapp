// Data access for the admin portal. Every exported function checks the admin session itself
// (never trust the caller), writes an audit entry for each change, and strips secrets.
import 'server-only';
import { MongoServerError } from 'mongodb';
import { diff, listAudit, recordAudit, type AuditQuery } from '../audit';
import { requireAdmin } from '../auth/session';
import { getDb } from '../db/client';
import type { StoredDoc } from '../db/mapping';
import { NotFoundError, repository, ValidationError } from '../db/repository';
import { COLLECTIONS, isCollection, type CollectionName } from '../schemas';
import { COLLECTION_CONFIG } from './collections';

export type Row = Record<string, unknown> & { id: string };

export class ForbiddenError extends Error {}

// Field-level errors for forms.
export class FieldErrors extends Error {
  constructor(public fields: Record<string, string>, message = 'Please fix the highlighted fields.') {
    super(message);
  }
}

const SECRET_FIELDS = ['password'];
const sanitize = <T extends Record<string, unknown>>(row: T): T => {
  const copy = { ...row };
  for (const f of SECRET_FIELDS) delete copy[f];
  return copy;
};

export function assertBrowsable(name: string): CollectionName {
  if (!isCollection(name)) throw new NotFoundError('collection', name);
  if (COLLECTION_CONFIG[name].restricted) throw new ForbiddenError(`${COLLECTION_CONFIG[name].label} are restricted.`);
  const managed = COLLECTION_CONFIG[name].managedAt;
  if (managed) throw new ForbiddenError(`${COLLECTION_CONFIG[name].label} are edited on the ${managed.label} page.`);
  return name;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Display labels for ids referenced in a page of rows (user names, product titles).
async function resolveRefs(rows: Row[], keys: string[]) {
  const ids = new Set<string>();
  for (const r of rows) for (const k of keys) if (typeof r[k] === 'string') ids.add(r[k] as string);
  if (!ids.size) return {};
  const db = await getDb();
  const list = [...ids];
  const [users, products] = await Promise.all([
    db.collection<StoredDoc>('users').find({ _id: { $in: list } }, { projection: { name: 1 } }).toArray(),
    db.collection<StoredDoc>('products').find({ _id: { $in: list } }, { projection: { title: 1 } }).toArray(),
  ]);
  const labels: Record<string, string> = {};
  for (const u of users) labels[u._id] = String(u.name);
  for (const p of products) labels[p._id] = String(p.title);
  return labels;
}

export type ListParams = { q?: string; page?: number; sort?: string; filters?: Record<string, string> };

export async function listRecords(name: string, { q, page = 1, sort, filters = {} }: ListParams = {}) {
  await requireAdmin();
  const collection = assertBrowsable(name);
  const config = COLLECTION_CONFIG[collection];

  const filter: Record<string, unknown> = {};
  for (const f of config.filters ?? []) {
    const value = filters[f.key];
    if (value && f.options.includes(value)) filter[f.key] = value;
  }
  const term = q?.trim();
  if (term) {
    const re = { $regex: escapeRegex(term), $options: 'i' };
    filter.$or = [{ _id: term }, ...config.search.map((k) => ({ [k]: re }))];
  }

  // "-createdAt" = newest first. Only sortable by listed columns.
  const sortable = new Set(['createdAt', ...config.columns.map((c) => c.key)]);
  const sortKey = sort?.replace(/^-/, '');
  const sortSpec: Record<string, 1 | -1> = sortKey && sortable.has(sortKey) ? { [sortKey]: sort!.startsWith('-') ? -1 : 1 } : { createdAt: -1 };

  const db = await getDb();
  const result = await repository(db, collection).list({ filter, sort: sortSpec, page, pageSize: 25 });
  const items = result.items.map((r) => sanitize(r as Row));
  const refs = await resolveRefs(items, config.columns.filter((c) => c.format === 'ref').map((c) => c.key));
  return { ...result, items, refs };
}

export async function getRecord(name: string, id: string) {
  await requireAdmin();
  const collection = assertBrowsable(name);
  const row = await repository(await getDb(), collection).get(id);
  return row ? sanitize(row as Row) : null;
}

const summaryOf = (collection: CollectionName, row: Record<string, unknown> | null) => {
  const value = row?.[COLLECTION_CONFIG[collection].titleField];
  return value == null ? undefined : String(value).slice(0, 80);
};

// Turns repository / MongoDB errors into field errors a form can show.
function toFieldErrors(err: unknown): never {
  if (err instanceof ValidationError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = String(issue.path[0] ?? '_form');
      const empty = issue.code === 'too_small' && issue.origin === 'string' && Number(issue.minimum) === 1;
      fields[key] ??= empty ? 'Required' : issue.message;
    }
    throw new FieldErrors(fields);
  }
  if (err instanceof MongoServerError && err.code === 11000) {
    const key = Object.keys(err.keyPattern ?? {})[0] ?? '_form';
    const message = key === 'email' ? 'Another account already uses this email.' : 'This conflicts with an existing record.';
    throw new FieldErrors({ [key === 'proId' || key === 'date' ? 'time' : key]: message }, message);
  }
  throw err;
}

export async function createRecord(name: string, values: Record<string, unknown>) {
  const admin = await requireAdmin();
  const collection = assertBrowsable(name);
  if (COLLECTION_CONFIG[collection].canCreate === false) throw new ForbiddenError('Records of this type cannot be created here.');
  const db = await getDb();
  const created = await repository(db, collection).create(values).catch(toFieldErrors);
  await recordAudit(db, {
    action: 'create', actorId: admin.id, actorName: admin.name, collection, recordId: created.id,
    summary: summaryOf(collection, created), changes: diff(null, created as Record<string, unknown>),
  });
  return sanitize(created as Row);
}

export async function updateRecord(name: string, id: string, values: Record<string, unknown>) {
  const admin = await requireAdmin();
  const collection = assertBrowsable(name);
  const db = await getDb();
  const repo = repository(db, collection);
  const before = await repo.get(id);
  if (!before) throw new NotFoundError(collection, id);
  if (collection === 'users' && values.role !== undefined && values.role !== (before as Row).role) {
    throw new FieldErrors({ role: 'The role of an account cannot be changed.' });
  }
  const after = await repo.update(id, values).catch(toFieldErrors);
  const changes = diff(before as Record<string, unknown>, after as Record<string, unknown>);
  if (Object.keys(changes).length) {
    await recordAudit(db, { action: 'update', actorId: admin.id, actorName: admin.name, collection, recordId: id, summary: summaryOf(collection, after), changes });
  }
  return sanitize(after as Row);
}

export async function deleteRecord(name: string, id: string) {
  const admin = await requireAdmin();
  const collection = assertBrowsable(name);
  if (COLLECTION_CONFIG[collection].canDelete === false) throw new ForbiddenError('Records of this type cannot be deleted here.');
  const db = await getDb();
  const repo = repository(db, collection);
  const before = await repo.get(id);
  if (!before) throw new NotFoundError(collection, id);
  await repo.remove(id);
  await recordAudit(db, {
    action: 'delete', actorId: admin.id, actorName: admin.name, collection, recordId: id,
    summary: summaryOf(collection, before), changes: diff(before as Record<string, unknown>, null),
  });
}

export async function collectionCounts() {
  await requireAdmin();
  const db = await getDb();
  const entries = await Promise.all(COLLECTIONS.map(async (c) => [c, await db.collection(c).estimatedDocumentCount()] as const));
  return Object.fromEntries(entries) as Record<CollectionName, number>;
}

export async function auditEntries(query: AuditQuery) {
  await requireAdmin();
  return listAudit(await getDb(), query);
}

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function dashboardStats() {
  await requireAdmin();
  const db = await getDb();
  const users = db.collection<StoredDoc>('users');
  const appts = db.collection<StoredDoc>('appointments');
  const today = todayKey();
  const monthStart = today.slice(0, 8) + '01';

  const [byRole, pendingVerification, unverifiedPros, suspended, openReports, upcoming, monthSessions, orders, recentUsers, productsToReview, refundRequests, unclosed] = await Promise.all([
    users.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$role', n: { $sum: 1 } } }]).toArray(),
    users.countDocuments({ role: 'pro', verificationStatus: 'pending' }),
    users.countDocuments({ role: 'pro', verified: { $ne: true } }),
    users.countDocuments({ suspended: true }),
    db.collection('reports').countDocuments({ status: 'open' }),
    appts.countDocuments({ status: 'booked', date: { $gte: today } }),
    appts.countDocuments({ status: { $in: ['booked', 'completed'] }, date: { $gte: monthStart, $lte: today } }),
    db.collection<StoredDoc>('orders').aggregate<{ n: number; revenue: number }>([{ $group: { _id: null, n: { $sum: 1 }, revenue: { $sum: '$price' } } }]).toArray(),
    users.find({}, { projection: { name: 1, email: 1, role: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(5).toArray(),
    db.collection('products').countDocuments({ reviewStatus: 'pending' }),
    db.collection('refundRequests').countDocuments({ status: 'open' }),
    appts.countDocuments({ status: 'booked', date: { $lt: today } }),
  ]);

  const roles = Object.fromEntries(byRole.map((r) => [r._id, r.n])) as Record<string, number>;
  return {
    users: { client: roles.client ?? 0, pro: roles.pro ?? 0, org: roles.org ?? 0, admin: roles.admin ?? 0 },
    pendingVerification, unverifiedPros, suspended, openReports, upcoming, monthSessions, productsToReview, refundRequests, unclosed,
    orders: orders[0]?.n ?? 0,
    revenue: orders[0]?.revenue ?? 0,
    recentUsers: recentUsers.map(({ _id, ...u }) => ({ id: _id, ...u }) as Row),
  };
}

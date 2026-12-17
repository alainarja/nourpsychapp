// Read side of Appointments, Money, Reviews, Reports and Notifications. Every function checks the admin session.
import 'server-only';
import type { Db } from 'mongodb';
import { requireAdmin } from '../auth/session';
import { getDb } from '../db/client';
import { fromMongo, type StoredDoc } from '../db/mapping';
import { repository } from '../db/repository';
import type { Doc } from '../schemas';
import { todayKey } from '../services/common';
import { ACTIONS_FOR, reportTarget } from '../services/moderation';
import { paymentState, refundable, therapistEarnings } from '../services/money';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PAGE = 50;

async function admin() {
  await requireAdmin();
  return getDb();
}

// id -> { name, email, role } for the given ids.
async function people(db: Db, ids: unknown[]) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  const rows = await db.collection<StoredDoc>('users').find({ _id: { $in: unique } }, { projection: { name: 1, email: 1, role: 1 } }).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, { name: String(r.name), email: String(r.email), role: String(r.role) }])) as Record<string, { name: string; email: string; role: string }>;
}

async function idsMatching(db: Db, q: string, role?: string) {
  const rx = { $regex: escape(q), $options: 'i' };
  const rows = await db.collection<StoredDoc>('users').find({ ...(role ? { role } : {}), $or: [{ name: rx }, { email: rx }] }, { projection: { _id: 1 } }).limit(200).toArray();
  return rows.map((r) => r._id);
}

// ── Appointments ────────────────────────────────────────────────────────────

export type AppointmentFilter = { when?: string; status?: string; q?: string; page?: number };

export async function listAppointments({ when = 'upcoming', status, q, page = 1 }: AppointmentFilter) {
  const db = await admin();
  const today = todayKey();
  const filter: Record<string, unknown> = {};
  if (when === 'upcoming') filter.date = { $gte: today };
  if (when === 'past') filter.date = { $lt: today };
  if (status) filter.status = status;
  if (when === 'attention') {
    // Booked sessions whose date has passed: nobody marked them completed or cancelled.
    filter.date = { $lt: today };
    filter.status = 'booked';
  }
  if (q?.trim()) {
    const ids = await idsMatching(db, q.trim());
    filter.$or = [{ proId: { $in: ids } }, { clientId: { $in: ids } }];
  }
  const sort = when === 'upcoming' ? { date: 1, time: 1 } : { date: -1, time: -1 };
  const col = db.collection<StoredDoc>('appointments');
  const [rows, total, attention] = await Promise.all([
    col.find(filter).sort(sort as never).skip((page - 1) * PAGE).limit(PAGE).toArray(),
    col.countDocuments(filter),
    col.countDocuments({ date: { $lt: today }, status: 'booked' }),
  ]);
  const items = rows.map((r) => fromMongo<Doc<'appointments'>>(r)!);
  const names = await people(db, items.flatMap((a) => [a.proId, a.clientId]));
  return { items: items.map((a) => ({ ...a, pro: names[a.proId], client: names[a.clientId], pay: paymentState(a) })), total, page, pageSize: PAGE, attention };
}

export async function getAppointment(id: string) {
  const db = await admin();
  const a = await repository(db, 'appointments').get(id);
  if (!a) return null;
  const [names, refunds, requests, org, records] = await Promise.all([
    people(db, [a.proId, a.clientId]),
    repository(db, 'refunds').list({ filter: { targetId: id }, pageSize: 50 }),
    repository(db, 'refundRequests').list({ filter: { targetId: id }, pageSize: 50 }),
    a.payment?.coveredBy ? repository(db, 'users').get(a.payment.coveredBy) : null,
    paymentRecordsFor(db, id),
  ]);
  return {
    appointment: a, pro: names[a.proId], client: names[a.clientId], pay: paymentState(a), records,
    refunds: refunds.items, requests: requests.items, coveredBy: org ? { id: org.id, name: org.name } : null,
    isPast: a.date < todayKey(), isToday: a.date === todayKey(),
  };
}

// ── Payments ────────────────────────────────────────────────────────────────

export type PaymentRow = {
  kind: 'session' | 'order'; id: string; date: string; payer: string; payee: string; label: string;
  due: number; received: number; refunded: number; status: 'unpaid' | 'partially_paid' | 'paid'; href: string;
};

async function paymentRecordsFor(db: Db, targetId: string) {
  const { items } = await repository(db, 'paymentRecords').list({ filter: { targetId }, pageSize: 100, sort: { receivedOn: -1 } });
  const names = await people(db, items.map((r) => r.recordedBy));
  return items.map((r) => ({ ...r, recordedByName: names[r.recordedBy]?.name ?? 'Deleted account' }));
}

// Sessions (not cancelled, or cancelled with money involved) and marketplace orders, newest first.
export async function listPayments({ kind, status, q }: { kind?: string; status?: string; q?: string }) {
  const db = await admin();
  const ids = q?.trim() ? await idsMatching(db, q.trim()) : null;
  const [sessions, orders] = await Promise.all([
    kind === 'order' ? [] : db.collection<StoredDoc>('appointments').find({
      $or: [{ status: { $ne: 'cancelled' } }, { amountReceived: { $gt: 0 } }],
      ...(ids ? { $and: [{ $or: [{ proId: { $in: ids } }, { clientId: { $in: ids } }] }] } : {}),
    }).toArray(),
    kind === 'session' ? [] : db.collection<StoredDoc>('orders').find(ids ? { $or: [{ buyerId: { $in: ids } }, { sellerId: { $in: ids } }] } : {}).toArray(),
  ]);
  const appts = sessions.map((r) => fromMongo<Doc<'appointments'>>(r)!);
  const ords = orders.map((r) => fromMongo<Doc<'orders'>>(r)!);
  const products = await db.collection<StoredDoc>('products').find({ _id: { $in: ords.map((o) => o.productId) } }, { projection: { title: 1 } }).toArray();
  const titles = Object.fromEntries(products.map((p) => [p._id, String(p.title)]));
  const names = await people(db, [...appts.flatMap((a) => [a.proId, a.clientId]), ...ords.flatMap((o) => [o.buyerId, o.sellerId])]);
  const row = (t: Parameters<typeof paymentState>[0]) => {
    const st = paymentState(t);
    return { due: st.due, received: st.received, refunded: st.refunded, status: st.status };
  };
  const rows: PaymentRow[] = [
    ...appts.map((a) => ({
      kind: 'session' as const, id: a.id, date: a.date, payer: names[a.clientId]?.name ?? 'Deleted', payee: names[a.proId]?.name ?? 'Deleted',
      label: `Session ${a.date} ${a.time}${a.payment?.coveredBy ? ' · employer' : ''}${a.status === 'cancelled' ? ' · cancelled' : ''}`,
      ...row(a), href: `/appointments/${encodeURIComponent(a.id)}`,
    })),
    ...ords.map((o) => ({
      kind: 'order' as const, id: o.id, date: o.createdAt.slice(0, 10), payer: names[o.buyerId]?.name ?? 'Deleted', payee: names[o.sellerId]?.name ?? 'Deleted',
      label: titles[o.productId] ?? 'Deleted product', ...row(o), href: `/money/orders/${encodeURIComponent(o.id)}`,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const filtered = status ? rows.filter((r) => r.status === status) : rows;
  const sum = (k: 'due' | 'received' | 'refunded') => Math.round(filtered.reduce((t, r) => t + r[k], 0) * 100) / 100;
  const totals = { due: sum('due'), received: sum('received'), refunded: sum('refunded'), outstanding: Math.round(filtered.reduce((t, r) => t + Math.max(0, r.due - r.received), 0) * 100) / 100 };
  return { items: filtered.slice(0, 200), total: filtered.length, totals };
}

export async function getOrder(id: string) {
  const db = await admin();
  const o = await repository(db, 'orders').get(id);
  if (!o) return null;
  const [product, names, refunds, requests, records] = await Promise.all([
    repository(db, 'products').get(o.productId),
    people(db, [o.buyerId, o.sellerId]),
    repository(db, 'refunds').list({ filter: { targetId: id }, pageSize: 50 }),
    repository(db, 'refundRequests').list({ filter: { targetId: id }, pageSize: 50 }),
    paymentRecordsFor(db, id),
  ]);
  return { order: o, product, buyer: names[o.buyerId], seller: names[o.sellerId], refunds: refunds.items, requests: requests.items, pay: paymentState(o), records };
}

export async function listRefundRequests(status = 'open') {
  const db = await admin();
  const { items } = await repository(db, 'refundRequests').list({ filter: status === 'all' ? {} : { status }, pageSize: 200, sort: { createdAt: -1 } });
  const names = await people(db, items.map((r) => r.userId));
  const details = await Promise.all(items.map(async (r) => {
    const t = await refundable(db, r.kind, r.targetId).catch(() => null);
    return { ...r, user: names[r.userId], paid: t?.paid ?? 0, available: t?.available ?? 0, label: t?.label ?? 'Deleted', href: r.kind === 'session' ? `/appointments/${encodeURIComponent(r.targetId)}` : `/money/orders/${encodeURIComponent(r.targetId)}` };
  }));
  const open = await db.collection('refundRequests').countDocuments({ status: 'open' });
  return { items: details, open };
}

// ── Payouts ─────────────────────────────────────────────────────────────────

export async function listPayoutOverview() {
  const db = await admin();
  const [pros, payouts] = await Promise.all([
    db.collection<StoredDoc>('users').find({ role: 'pro' }, { projection: { name: 1, email: 1, payoutMethod: 1, payoutSchedule: 1 } }).sort({ name: 1 }).toArray(),
    repository(db, 'payouts').list({ pageSize: 200, sort: { createdAt: -1 } }),
  ]);
  const balances = await Promise.all(pros.map(async (p) => ({
    id: p._id, name: String(p.name), email: String(p.email), method: p.payoutMethod as { bank: string; ibanLast4: string; holder: string } | undefined,
    schedule: p.payoutSchedule as string | undefined, earnings: await therapistEarnings(db, p._id),
  })));
  const names = Object.fromEntries(pros.map((p) => [p._id, String(p.name)]));
  return { balances, payouts: payouts.items.map((p) => ({ ...p, proName: names[p.proId] ?? 'Deleted' })) };
}

// ── Reviews ─────────────────────────────────────────────────────────────────

export async function listReviews({ visibility, rating, q }: { visibility?: string; rating?: string; q?: string }) {
  const db = await admin();
  const filter: Record<string, unknown> = {};
  if (visibility === 'hidden') filter.hidden = true;
  if (visibility === 'visible') filter.hidden = { $ne: true };
  if (rating && /^[1-5]$/.test(rating)) filter.rating = Number(rating);
  if (q?.trim()) {
    const ids = await idsMatching(db, q.trim());
    filter.$or = [{ _id: q.trim() }, { text: { $regex: escape(q.trim()), $options: 'i' } }, { proId: { $in: ids } }, { clientId: { $in: ids } }];
  }
  const rows = (await db.collection<StoredDoc>('reviews').find(filter).sort({ createdAt: -1 }).limit(200).toArray()).map((r) => fromMongo<Doc<'reviews'>>(r)!);
  const names = await people(db, rows.flatMap((r) => [r.proId, r.clientId]));
  const reported = new Set((await db.collection('reports').find({ type: 'review', status: 'open' }, { projection: { targetId: 1 } }).toArray()).map((r) => r.targetId));
  return rows.map((r) => ({ ...r, pro: names[r.proId], client: names[r.clientId], reported: reported.has(r.id) }));
}

// ── Reports ─────────────────────────────────────────────────────────────────

export async function listReports(status = 'open') {
  const db = await admin();
  const { items } = await repository(db, 'reports').list({ filter: status === 'all' ? {} : { status }, pageSize: 200, sort: { createdAt: -1 } });
  const names = await people(db, items.map((r) => r.reporterId));
  const rows = await Promise.all(items.map(async (r) => ({ ...r, reporter: names[r.reporterId], target: await reportTarget(db, r) })));
  const open = await db.collection('reports').countDocuments({ status: 'open' });
  return { items: rows, open };
}

export async function getReport(id: string) {
  const db = await admin();
  const report = await repository(db, 'reports').get(id);
  if (!report) return null;
  const [target, names, others] = await Promise.all([
    reportTarget(db, report),
    people(db, [report.reporterId, report.resolvedBy]),
    db.collection('reports').countDocuments({ targetId: report.targetId, _id: { $ne: id } as never }),
  ]);
  return { report, target, reporter: names[report.reporterId], resolver: report.resolvedBy ? names[report.resolvedBy] : null, others, actions: ACTIONS_FOR[report.type] ?? ['none'] };
}

// ── Notifications ───────────────────────────────────────────────────────────

export async function broadcastPage() {
  const db = await admin();
  const [orgs, templates, history] = await Promise.all([
    db.collection<StoredDoc>('users').find({ role: 'org' }, { projection: { name: 1 } }).sort({ name: 1 }).toArray(),
    repository(db, 'messageTemplates').list({ pageSize: 100, sort: { name: 1 } }),
    repository(db, 'broadcasts').list({ pageSize: 30, sort: { createdAt: -1 } }),
  ]);
  const counts = Object.fromEntries(await Promise.all((['client', 'pro', 'org'] as const).map(async (r) => [r, await db.collection('users').countDocuments({ role: r, suspended: { $ne: true } })])));
  const targets = await people(db, history.items.filter((b) => b.audience === 'user' || b.audience === 'organization').map((b) => b.targetId));
  return {
    orgs: orgs.map((o) => ({ id: o._id, name: String(o.name) })),
    templates: templates.items.map((t) => ({ id: t.id, name: t.name, title: t.title, body: t.body, link: t.link ?? '' })),
    history: history.items.map((b) => ({ ...b, targetName: b.targetId ? targets[b.targetId]?.name : undefined })),
    counts: counts as Record<'client' | 'pro' | 'org', number>,
  };
}

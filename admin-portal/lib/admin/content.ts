// Read side of the Content, Settings and Marketplace pages. Every function checks the admin session.
import { emailLog, emailMode } from '../email/send';
import 'server-only';
import { requireAdmin } from '../auth/session';
import { getDb } from '../db/client';
import { fromMongo, type StoredDoc } from '../db/mapping';
import type { Doc } from '../schemas';
import { todayKey } from '../services/common';
import { consentHistory, consentOverview, getSettings } from '../services/content';

export async function contentCounts() {
  await requireAdmin();
  const db = await getDb();
  const names = ['consentDocuments', 'assessmentDefinitions', 'noteTemplates', 'mirrorRules', 'crisisLines', 'promoCodes'] as const;
  const counts = await Promise.all(names.map((n) => db.collection(n).countDocuments(n === 'consentDocuments' ? { status: 'published' } : { active: true })));
  const drafts = await db.collection('consentDocuments').countDocuments({ status: 'draft' });
  return { ...Object.fromEntries(names.map((n, i) => [n, counts[i]])), consentDrafts: drafts } as Record<(typeof names)[number] | 'consentDrafts', number>;
}

export async function listConsents() {
  await requireAdmin();
  return consentOverview(await getDb());
}

export async function getConsent(key: string) {
  await requireAdmin();
  const versions = await consentHistory(await getDb(), key);
  if (!versions.length) return null;
  return { versions, published: versions.find((v) => v.status === 'published') ?? null, draft: versions.find((v) => v.status === 'draft') ?? null };
}

export async function loadSettings() {
  await requireAdmin();
  const db = await getDb();
  const [platform, mirror, matching] = await Promise.all([getSettings(db, 'platform'), getSettings(db, 'mirror'), getSettings(db, 'matching')]);
  return { platform, mirror, matching };
}

// Vocabulary for therapist forms (falls back to nothing if settings are missing).
export async function matchingVocabulary() {
  await requireAdmin();
  const m = await getSettings(await getDb(), 'matching');
  return { specialties: m.specialties, services: m.services, languages: m.languages, modalities: m.modalities.map((x) => x.value), ageGroups: m.ageGroups };
}

export type ProductRow = Doc<'products'> & { sellerName: string; sold: number; seatsLeft: number | null; status: 'pending' | 'rejected' | 'published' | 'hidden' | 'past' };

export async function listProducts({ category, status, q }: { category?: string; status?: string; q?: string }) {
  await requireAdmin();
  const db = await getDb();
  const filter: Record<string, unknown> = {};
  if (category === 'workshop' || category === 'resource') filter.category = category;
  if (q?.trim()) filter.title = { $regex: q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const rows = (await db.collection<StoredDoc>('products').find(filter).sort({ createdAt: -1 }).toArray()).map((r) => fromMongo<Doc<'products'>>(r)!);
  const [sold, sellers] = await Promise.all([
    db.collection<StoredDoc>('orders').aggregate<{ _id: string; n: number }>([{ $match: { status: { $ne: 'refunded' } } }, { $group: { _id: '$productId', n: { $sum: 1 } } }]).toArray(),
    db.collection<StoredDoc>('users').find({ _id: { $in: [...new Set(rows.map((r) => r.sellerId))] } }, { projection: { name: 1 } }).toArray(),
  ]);
  const soldBy = Object.fromEntries(sold.map((s) => [s._id, s.n]));
  const names = Object.fromEntries(sellers.map((s) => [s._id, String(s.name)]));
  const today = todayKey();
  const items: ProductRow[] = rows.map((p) => {
    const n = soldBy[p.id] ?? 0;
    const past = p.category === 'workshop' && p.format === 'live' && !!p.date && p.date < today;
    return {
      ...p, sellerName: names[p.sellerId] ?? p.sellerId, sold: n,
      seatsLeft: p.category === 'workshop' && p.format === 'live' && p.seats ? Math.max(0, p.seats - n) : null,
      status: p.reviewStatus === 'pending' ? 'pending' : p.reviewStatus === 'rejected' ? 'rejected' : past ? 'past' : p.published === false ? 'hidden' : 'published',
    };
  });
  const pendingCount = items.filter((p) => p.status === 'pending').length;
  return { items: status ? items.filter((p) => p.status === status) : items, pendingCount };
}

export async function listEmails(page = 1) {
  await requireAdmin();
  const db = await getDb();
  const pageSize = 50;
  const [items, total] = await Promise.all([
    emailLog(db).find({}, { projection: { html: 0, text: 0 } }).sort({ at: -1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    emailLog(db).countDocuments(),
  ]);
  return { items: items.map(({ _id, ...e }) => ({ id: _id, ...e })), total, page, pageSize, mode: emailMode() };
}

export async function getEmail(id: string) {
  await requireAdmin();
  const e = await emailLog(await getDb()).findOne({ _id: id });
  return e ? { ...e, id: e._id } : null;
}

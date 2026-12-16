// Content & settings: versioned consents, settings documents, matching vocabulary, and the pure
// "engines" the app will call through the API (Mirror replies, promo codes, note templates).
import type { Db } from 'mongodb';
import { recordAudit } from '../audit';
import type { StoredDoc } from '../db/mapping';
import { fromMongo } from '../db/mapping';
import { repository } from '../db/repository';
import type { Doc, MatchingSettings, MirrorSettings, PlatformSettings } from '../schemas';
import { auditedCreate, auditedUpdate, ServiceError, type Actor } from './common';

// ── Settings ────────────────────────────────────────────────────────────────

type SettingsById = { platform: PlatformSettings; mirror: MirrorSettings; matching: MatchingSettings };

export async function getSettings<K extends keyof SettingsById>(db: Db, id: K): Promise<SettingsById[K]> {
  const doc = await repository(db, 'settings').get(id);
  if (!doc) throw new Error(`Settings "${id}" are missing; restart the server to add the defaults.`);
  return doc as SettingsById[K];
}

export async function updateSettings<K extends keyof SettingsById>(db: Db, actor: Actor, id: K, patch: Partial<SettingsById[K]>) {
  if (id === 'matching') await assertVocabularyRemovalsUnused(db, patch as Partial<MatchingSettings>);
  return auditedUpdate(db, actor, 'settings', id, { ...patch, id }, `settings.${id}_updated`, 'id') as Promise<SettingsById[K]>;
}

// Therapist profiles store vocabulary values; removing one still in use would orphan it.
const VOCAB_FIELDS = { specialties: 'specialties', services: 'services', languages: 'languages', modalities: 'modalities', ageGroups: 'ageGroups' } as const;

async function assertVocabularyRemovalsUnused(db: Db, patch: Partial<MatchingSettings>) {
  const current = await getSettings(db, 'matching');
  const values = (v: unknown) => (v as (string | { value: string })[]).map((x) => (typeof x === 'string' ? x : x.value));
  const fields: Record<string, string> = {};
  for (const [key, proField] of Object.entries(VOCAB_FIELDS)) {
    const next = patch[key as keyof typeof VOCAB_FIELDS];
    if (!next) continue;
    const keep = new Set(values(next));
    const removed = values(current[key as keyof typeof VOCAB_FIELDS]).filter((v) => !keep.has(v));
    for (const value of removed) {
      const n = await db.collection('users').countDocuments({ role: 'pro', [proField]: value });
      if (n) {
        fields[key] = `"${value}" is used by ${n} therapist${n === 1 ? '' : 's'}. Remove it from their profiles first, or keep it.`;
        break;
      }
    }
  }
  if (Object.keys(fields).length) throw new ServiceError('Some values are still in use.', fields);
}

// ── Consent documents ───────────────────────────────────────────────────────

type Consent = Doc<'consentDocuments'>;
const consents = (db: Db) => db.collection<StoredDoc>('consentDocuments');

// One row per key: its published version and any draft.
export async function consentOverview(db: Db) {
  const rows = (await consents(db).find({ status: { $in: ['published', 'draft'] } }).sort({ key: 1 }).toArray()).map((r) => fromMongo<Consent>(r)!);
  const byKey = new Map<string, { key: string; published?: Consent; draft?: Consent }>();
  for (const r of rows) {
    const entry = byKey.get(r.key) ?? { key: r.key };
    if (r.status === 'published') entry.published = r;
    else entry.draft = r;
    byKey.set(r.key, entry);
  }
  return [...byKey.values()];
}

export async function consentHistory(db: Db, key: string) {
  return (await consents(db).find({ key }).sort({ version: -1 }).toArray()).map((r) => fromMongo<Consent>(r)!);
}

export type ConsentInput = Pick<Consent, 'title' | 'summary' | 'body' | 'titleAr' | 'summaryAr' | 'bodyAr' | 'required' | 'roles' | 'changeNote'>;

// New draft: a brand-new document (key not used yet) or the next version of an existing one.
export async function createConsentDraft(db: Db, actor: Actor, key: string, input?: Partial<ConsentInput>) {
  const versions = await consentHistory(db, key);
  if (versions.some((v) => v.status === 'draft')) throw new ServiceError('A draft of this document already exists. Edit or discard it first.');
  const latest = versions[0];
  if (!latest && !input) throw new ServiceError('Document not found.');
  const base = latest ? { title: latest.title, summary: latest.summary, body: latest.body, titleAr: latest.titleAr, summaryAr: latest.summaryAr, bodyAr: latest.bodyAr, required: latest.required, roles: latest.roles } : {};
  return auditedCreate(db, actor, 'consentDocuments', {
    ...base, ...input, id: `consent_${key}_${(latest?.version ?? 0) + 1}`, key, version: (latest?.version ?? 0) + 1, status: 'draft', changeNote: input?.changeNote,
  }, 'consent.draft_created', 'title');
}

async function requireDraft(db: Db, id: string) {
  const doc = await repository(db, 'consentDocuments').get(id);
  if (!doc) throw new ServiceError('Document not found.');
  if (doc.status !== 'draft') throw new ServiceError('Published versions cannot be changed. Start a new version instead.');
  return doc;
}

export async function updateConsentDraft(db: Db, actor: Actor, id: string, input: ConsentInput) {
  await requireDraft(db, id);
  return auditedUpdate(db, actor, 'consentDocuments', id, input, 'consent.draft_updated', 'title');
}

export async function discardConsentDraft(db: Db, actor: Actor, id: string) {
  const draft = await requireDraft(db, id);
  await repository(db, 'consentDocuments').remove(id);
  await recordAudit(db, { action: 'delete', event: 'consent.draft_discarded', actorId: actor.id, actorName: actor.name, collection: 'consentDocuments', recordId: id, summary: `${draft.title} v${draft.version}` });
}

// The draft becomes the current version; the previous one is retired (kept for the record,
// because users accepted that exact text).
export async function publishConsent(db: Db, actor: Actor, id: string, { requiresReacceptance }: { requiresReacceptance: boolean }) {
  const draft = await requireDraft(db, id);
  if (!draft.changeNote?.trim() && draft.version > 1) throw new ServiceError('Describe what changed before publishing.', { changeNote: 'Required to publish' });
  const previous = await consents(db).findOne({ key: draft.key, status: 'published' });
  if (previous) await auditedUpdate(db, actor, 'consentDocuments', previous._id, { status: 'retired' }, 'consent.retired', 'title');
  try {
    return await auditedUpdate(db, actor, 'consentDocuments', id, {
      status: 'published', publishedAt: new Date().toISOString(), publishedBy: actor.id, requiresReacceptance: !!requiresReacceptance && draft.version > 1,
    }, 'consent.published', 'title');
  } catch (err) {
    if (previous) await consents(db).updateOne({ _id: previous._id }, { $set: { status: 'published' } }); // put the old version back
    throw err;
  }
}

// What the app shows: the published version of each document for a role.
export async function publishedConsents(db: Db, role?: string) {
  const filter: Record<string, unknown> = { status: 'published' };
  if (role) filter.roles = role;
  return (await consents(db).find(filter).sort({ required: -1, key: 1 }).toArray()).map((r) => fromMongo<Consent>(r)!);
}

// ── Mirror ──────────────────────────────────────────────────────────────────

export type MirrorReply = { text: string; crisis?: boolean; ruleId?: string; fallback?: boolean };

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{\s*([a-zA-Z]+)\s*(?:\|([^}]*))?\}\}/g, (_, field: string, fallback?: string) => (values[field]?.trim() ? values[field] : fallback ?? ''));

// Same order as the app's engine: crisis first, then rules by order, then a fallback.
// (Goal-setting turns stay in the app's code until the real AI replaces all of this.)
export function mirrorReplyFrom(
  settings: Pick<MirrorSettings, 'crisisPatterns' | 'crisisReply' | 'fallbacks'>,
  rules: Pick<Doc<'mirrorRules'>, 'id' | 'pattern' | 'replies' | 'order' | 'active'>[],
  message: string,
  name = '',
  random = Math.random,
): MirrorReply {
  const text = message.toLowerCase().trim();
  if (settings.crisisPatterns.some((p) => new RegExp(p, 'i').test(text))) return { text: settings.crisisReply, crisis: true };
  const pick = (list: string[]) => list[Math.floor(random() * list.length)];
  const rule = [...rules].filter((r) => r.active).sort((a, b) => a.order - b.order).find((r) => new RegExp(r.pattern, 'i').test(text));
  if (rule) return { text: fill(pick(rule.replies), { name }), ruleId: rule.id };
  return { text: fill(pick(settings.fallbacks), { name }), fallback: true };
}

export async function mirrorReply(db: Db, message: string, name = '') {
  const [settings, rules] = await Promise.all([getSettings(db, 'mirror'), repository(db, 'mirrorRules').list({ pageSize: 200, sort: { order: 1 } })]);
  return mirrorReplyFrom(settings, rules.items, message, name);
}

// ── Note templates ──────────────────────────────────────────────────────────

export const renderTemplate = (body: string, values: Partial<Record<string, string>>) => {
  const v: Record<string, string> = Object.fromEntries(Object.entries(values).filter(([, x]) => x !== undefined)) as Record<string, string>;
  if (v.clientName && !v.clientFirstName) v.clientFirstName = v.clientName.split(' ')[0];
  if (v.nextSession) v.nextSession = ` on ${v.nextSession}`;
  return fill(body, v);
};

// ── Promo codes ─────────────────────────────────────────────────────────────

export type PromoQuote = { valid: true; code: string; discount: number; description?: string } | { valid: false; reason: string };

// Checks a code for a purchase. Redemptions are counted when the payment succeeds (Phase 5).
export function quotePromo(promo: Doc<'promoCodes'> | null, scope: 'sessions' | 'marketplace', subtotal: number, now = new Date()): PromoQuote {
  const invalid = (reason: string): PromoQuote => ({ valid: false, reason });
  if (!promo || !promo.active) return invalid('That code isn’t valid.');
  const iso = now.toISOString();
  if (promo.startsAt && iso < promo.startsAt) return invalid('That code isn’t active yet.');
  if (promo.expiresAt && iso >= promo.expiresAt) return invalid('That code has expired.');
  if (promo.maxRedemptions && promo.redemptions >= promo.maxRedemptions) return invalid('That code has been fully used.');
  if (!promo.appliesTo.includes(scope)) return invalid(scope === 'sessions' ? 'That code can’t be used for sessions.' : 'That code can’t be used in the marketplace.');
  const raw = promo.kind === 'percent' ? (subtotal * promo.value) / 100 : promo.value;
  const discount = Math.round(Math.min(subtotal, raw) * 100) / 100;
  return { valid: true, code: promo.code, discount, description: promo.description };
}

export async function checkPromo(db: Db, code: string, scope: 'sessions' | 'marketplace', subtotal: number) {
  const doc = await db.collection<StoredDoc>('promoCodes').findOne({ code: code.trim().toUpperCase() });
  return quotePromo(fromMongo<Doc<'promoCodes'>>(doc), scope, subtotal);
}

// ── Everything the app downloads at start-up ────────────────────────────────

export async function appContent(db: Db, { country, role }: { country?: string; role?: string } = {}) {
  const active = { active: true };
  const [platform, mirror, matching, consentDocs, assessments, templates, rules, lines] = await Promise.all([
    getSettings(db, 'platform'),
    getSettings(db, 'mirror'),
    getSettings(db, 'matching'),
    publishedConsents(db, role),
    repository(db, 'assessmentDefinitions').list({ filter: active, sort: { createdAt: 1 }, pageSize: 200 }),
    repository(db, 'noteTemplates').list({ filter: active, sort: { order: 1 }, pageSize: 200 }),
    repository(db, 'mirrorRules').list({ filter: active, sort: { order: 1 }, pageSize: 200 }),
    repository(db, 'crisisLines').list({ filter: active, sort: { order: 1 }, pageSize: 200 }),
  ]);
  const wanted = (country ?? platform.defaultCountry).toUpperCase();
  const strip = <T extends Record<string, unknown>>(d: T) => {
    const rest: Record<string, unknown> = { ...d };
    delete rest.createdAt;
    delete rest.updatedAt;
    return rest;
  };
  return {
    settings: {
      currency: platform.currency, platformFee: platform.platformFee, supportEmail: platform.supportEmail,
      // Defaults; a therapist's own rate comes with their profile.
      sessionCommissionRate: platform.sessionCommissionRate ?? null, marketplaceCommissionRate: platform.marketplaceCommissionRate,
    },
    // AI features are not built yet: the app shows "Coming soon" for them.
    features: { mirrorAi: 'coming_soon', draftingAssistant: 'coming_soon' },
    consents: consentDocs.map((c) => ({
      key: c.key, version: c.version, required: c.required, roles: c.roles, title: c.title, summary: c.summary, body: c.body ?? null,
      ar: { title: c.titleAr ?? null, summary: c.summaryAr ?? null, body: c.bodyAr ?? null },
      requiresReacceptance: !!c.requiresReacceptance, publishedAt: c.publishedAt,
    })),
    assessments: assessments.items.map(strip),
    noteTemplates: templates.items.map(strip),
    mirror: { crisisPatterns: mirror.crisisPatterns, crisisReply: mirror.crisisReply, quickPrompts: mirror.quickPrompts, fallbacks: mirror.fallbacks, rules: rules.items.map(({ id, pattern, replies }) => ({ id, pattern, replies })) },
    crisisLines: lines.items.filter((l) => l.country === wanted || l.country === '*').map(strip),
    crisisCountry: wanted,
    matching: { specialties: matching.specialties, services: matching.services, languages: matching.languages, modalities: matching.modalities, ageGroups: matching.ageGroups, questions: matching.questions },
  };
}

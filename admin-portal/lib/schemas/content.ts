// Content and settings that used to be hard-coded in the app (src/data, checkout, crisis screen).
// Admins edit them in the portal; the app reads them from GET /api/v1/content (Phase 3) instead of
// shipping a new release. `x-widget` hints tell the generic form how to render a field.
import { z } from 'zod';
import { base, count, isoDateTime, money } from './common';

export const ROLES_WITH_CONSENT = ['client', 'pro', 'org', 'admin'] as const;
export const PROMO_SCOPES = ['sessions', 'marketplace'] as const;

const longText = (s: z.ZodString = z.string()) => s.meta({ 'x-widget': 'textarea' });
// Several multi-line texts (e.g. alternative replies); edited as blocks separated by a "---" line.
// (`.meta()` must come last: every zod method returns a new schema without it.)
const paragraphs = (min = 1) => z.array(z.string().trim().min(1)).min(min).meta({ 'x-widget': 'paragraphs' });

// A slug id chosen by the admin ("phq-9", "soap"), so the app can refer to it.
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'Lowercase letters, digits and dashes only');

const compiles = (pattern: string) => {
  try {
    new RegExp(pattern, 'i');
    return true;
  } catch {
    return false;
  }
};
const regex = z.string().min(1).refine(compiles, 'Not a valid pattern');

// ── Consent documents (versioned) ───────────────────────────────────────────
// Each key ("terms", "privacy" …) has a history of versions. Exactly one version per key is
// published at a time; users accept a specific version, so a published version is never edited.
export const consentDocumentSchema = z.strictObject({
  ...base,
  key: z.string().regex(/^[a-z][a-zA-Z0-9]*$/, 'Letters and digits, starting lowercase (e.g. terms, dataProcessing)'), // = the key in user.consents
  version: z.number().int().positive(),
  status: z.enum(['draft', 'published', 'retired']),
  required: z.boolean(),
  roles: z.array(z.enum(ROLES_WITH_CONSENT)).min(1),
  title: z.string().trim().min(1),
  summary: longText(z.string().trim().min(1)),
  body: longText().optional(), // full text; the app shows the summary and links to this
  titleAr: z.string().optional(),
  summaryAr: longText().optional(),
  bodyAr: longText().optional(),
  // Published only: when set, users who accepted an older version must accept again.
  requiresReacceptance: z.boolean().optional(),
  publishedAt: isoDateTime.optional(),
  publishedBy: z.string().optional(),
  changeNote: z.string().optional(), // what changed, for the history
});

// ── Assessments (PHQ-9, GAD-7 …) ────────────────────────────────────────────
const band = z.strictObject({ max: z.number().int().min(0), label: z.string().min(1), tone: z.enum(['success', 'primary', 'tan', 'danger']) });
export const assessmentDefinitionSchema = z
  .strictObject({
    ...base,
    id: slug,
    name: z.string().min(1),
    title: z.string().min(1),
    description: z.string(),
    prompt: longText(z.string().min(1)),
    options: z.array(z.strictObject({ value: z.number().int().min(0), label: z.string().min(1) })).min(2),
    questions: z.array(z.string().trim().min(1)).min(1),
    riskItem: z.number().int().min(0).nullable().optional(), // 0-based question that always surfaces crisis help when > 0
    bands: z.array(band).min(1),
    active: z.boolean(),
  })
  .superRefine((a, ctx) => {
    const maxScore = a.questions.length * Math.max(...a.options.map((o) => o.value));
    if (a.riskItem != null && a.riskItem >= a.questions.length) {
      ctx.addIssue({ code: 'custom', path: ['riskItem'], message: `Must be a question number below ${a.questions.length}` });
    }
    if (a.bands.some((b, i) => i > 0 && b.max <= a.bands[i - 1].max)) {
      ctx.addIssue({ code: 'custom', path: ['bands'], message: 'Band maximums must increase' });
    }
    if (a.bands.at(-1)!.max !== maxScore) {
      ctx.addIssue({ code: 'custom', path: ['bands'], message: `The last band must end at the maximum score (${maxScore})` });
    }
  });

// ── Note / drafting templates ───────────────────────────────────────────────
// {{field}} or {{field|fallback}}; fields: clientName, proName, date, nextSession, observations, interventions, plan.
export const TEMPLATE_FIELDS = ['clientName', 'clientFirstName', 'proName', 'date', 'nextSession', 'observations', 'interventions', 'plan'] as const;
const templateText = longText(z.string().min(1).refine(
  (t) => [...t.matchAll(/\{\{\s*([a-zA-Z]+)/g)].every((m) => (TEMPLATE_FIELDS as readonly string[]).includes(m[1])),
  `Unknown placeholder. Use: ${TEMPLATE_FIELDS.join(', ')}`,
));
export const noteTemplateSchema = z.strictObject({
  ...base,
  id: slug,
  label: z.string().min(1),
  kind: z.enum(['note', 'draft']), // note = selectable in session notes; draft = only in the drafting assistant
  skeleton: longText().optional(), // empty headings inserted when a pro starts a note
  body: templateText, // filled in by the drafting assistant
  order: count,
  active: z.boolean(),
});

// ── Mirror (offline reply rules until the real AI) ──────────────────────────
export const mirrorRuleSchema = z.strictObject({
  ...base,
  label: z.string().min(1),
  pattern: regex, // matched case-insensitively against the message
  replies: paragraphs(), // one is picked at random; {{name}} = the client's first name
  order: count,
  active: z.boolean(),
});

// ── Crisis lines ────────────────────────────────────────────────────────────
export const crisisLineSchema = z
  .strictObject({
    ...base,
    country: z.string().regex(/^[A-Z]{2}$|^\*$/, 'Two-letter country code (LB, AE…) or * for every country'),
    name: z.string().min(1),
    detail: z.string(),
    phone: z.string().regex(/^[\d+ ()-]{2,}$/, 'Digits only, e.g. 1564 or +961 1 234 567').optional(),
    url: z.url().optional(),
    primary: z.boolean(), // the big "Call …" button on the crisis screen
    order: count,
    active: z.boolean(),
  })
  .refine((l) => l.phone || l.url, { message: 'Give a phone number or a website', path: ['phone'] });

// ── Promo codes ─────────────────────────────────────────────────────────────
export const promoCodeSchema = z
  .strictObject({
    ...base,
    code: z.string().trim().regex(/^[A-Za-z0-9_-]{3,30}$/, '3–30 letters, digits, - or _').transform((c) => c.toUpperCase()),
    description: z.string().optional(),
    kind: z.enum(['percent', 'amount']),
    value: z.number().positive(),
    appliesTo: z.array(z.enum(PROMO_SCOPES)).min(1),
    active: z.boolean(),
    startsAt: isoDateTime.optional(),
    expiresAt: isoDateTime.optional(),
    maxRedemptions: z.number().int().positive().optional(),
    redemptions: count,
  })
  .refine((p) => p.kind !== 'percent' || p.value <= 100, { message: 'A percentage can be at most 100', path: ['value'] })
  .refine((p) => !p.startsAt || !p.expiresAt || p.startsAt < p.expiresAt, { message: 'Must be after the start', path: ['expiresAt'] });

// ── Settings (one document per area, id = the area) ─────────────────────────
const platformSettings = z.strictObject({
  ...base,
  id: z.literal('platform'),
  currency: z.string().regex(/^[A-Z]{3}$/),
  platformFee: money, // added to every checkout
  // Default platform commission (0–1) for everyone; a therapist can have their own rate
  // (users.sessionCommissionRate / marketplaceCommissionRate). null = not decided yet.
  marketplaceCommissionRate: z.number().min(0).max(1).nullable(),
  sessionCommissionRate: z.number().min(0).max(1).nullable().default(null),
  defaultCountry: z.string().regex(/^[A-Z]{2}$/), // crisis lines shown when the user's country is unknown
  supportEmail: z.email(),
});

const mirrorSettings = z.strictObject({
  ...base,
  id: z.literal('mirror'),
  crisisPatterns: z.array(regex).min(1), // any match -> crisis reply + "Get help now", always checked first
  crisisReply: longText(z.string().min(1)),
  quickPrompts: z.array(z.string().min(1)),
  fallbacks: paragraphs(),
});

const option = z.strictObject({ value: z.string().min(1), label: z.string().min(1), detail: z.string().optional() });
const matchingSettings = z.strictObject({
  ...base,
  id: z.literal('matching'),
  // Shared by therapist profiles and the Find My Match quiz, so both use the same values.
  specialties: z.array(z.string().min(1)).min(1),
  services: z.array(z.string().min(1)).min(1),
  languages: z.array(z.string().min(1)).min(1),
  modalities: z.array(option).min(1),
  ageGroups: z.array(option).min(1),
  // Question wording (the answers come from the lists above).
  questions: z.array(z.strictObject({ key: z.string(), title: z.string().min(1), hint: z.string().optional() })),
});

export const settingsSchema = z.discriminatedUnion('id', [platformSettings, mirrorSettings, matchingSettings]);
export type PlatformSettings = z.infer<typeof platformSettings>;
export type MirrorSettings = z.infer<typeof mirrorSettings>;
export type MatchingSettings = z.infer<typeof matchingSettings>;
export const SETTINGS_IDS = ['platform', 'mirror', 'matching'] as const;

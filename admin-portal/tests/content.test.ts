import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { describeFields, parseForm } from '../lib/admin/fields';
import { ensureIndexes } from '../lib/db/indexes';
import { repository } from '../lib/db/repository';
import { ensureDefaultContent, seedDatabase } from '../lib/db/seed';
import {
  appContent, checkPromo, consentHistory, createConsentDraft, discardConsentDraft, getSettings, mirrorReply, mirrorReplyFrom,
  publishConsent, quotePromo, renderTemplate, updateConsentDraft, updateSettings,
} from '../lib/services/content';

let server: MongoMemoryServer;
let client: MongoClient;
let db: Db;
const admin = { id: 'admin_1', name: 'Platform Admin' };

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
  db = client.db('content-test');
  await ensureIndexes(db);
});
beforeEach(async () => {
  await seedDatabase(db);
});
afterAll(async () => {
  await client?.close();
  await server?.stop();
});

describe('default content', () => {
  it('is seeded, and added to an existing database only where a collection is empty', async () => {
    expect(await db.collection('consentDocuments').countDocuments({ status: 'published' })).toBe(8);
    await db.collection('crisisLines').deleteMany({});
    await repository(db, 'promoCodes').create({ code: 'mine', kind: 'amount', value: 5, appliesTo: ['sessions'], active: true, redemptions: 0 });
    expect(await ensureDefaultContent(db)).toEqual(['crisisLines']);
    expect(await db.collection('promoCodes').countDocuments()).toBe(2); // kept, not re-added
  });
});

describe('consents', () => {
  it('versions a document: draft → publish retires the old version', async () => {
    const draft = await createConsentDraft(db, admin, 'terms');
    expect(draft).toMatchObject({ key: 'terms', version: 2, status: 'draft', title: 'Terms of Service' });
    await expect(createConsentDraft(db, admin, 'terms')).rejects.toThrow(/already exists/);

    await updateConsentDraft(db, admin, draft.id, { ...draft, summary: 'New summary', changeNote: undefined });
    await expect(publishConsent(db, admin, draft.id, { requiresReacceptance: true })).rejects.toThrow(/what changed/);
    await updateConsentDraft(db, admin, draft.id, { ...draft, summary: 'New summary', changeNote: 'Clarified refunds' });
    await publishConsent(db, admin, draft.id, { requiresReacceptance: true });

    const history = await consentHistory(db, 'terms');
    expect(history.map((v) => [v.version, v.status])).toEqual([[2, 'published'], [1, 'retired']]);
    const content = await appContent(db, { role: 'client' });
    expect(content.consents.find((c) => c.key === 'terms')).toMatchObject({ version: 2, summary: 'New summary', requiresReacceptance: true });
  });

  it('never edits a published version, and can discard a draft', async () => {
    await expect(updateConsentDraft(db, admin, 'consent_terms_1', { title: 'x' } as never)).rejects.toThrow(/cannot be changed/);
    const draft = await createConsentDraft(db, admin, 'privacy');
    await discardConsentDraft(db, admin, draft.id);
    expect((await consentHistory(db, 'privacy')).length).toBe(1);
  });

  it('filters by role', async () => {
    const org = await appContent(db, { role: 'org' });
    expect(org.consents.map((c) => c.key).sort()).toEqual(['dpa', 'marketing', 'privacy', 'terms']);
  });
});

describe('settings', () => {
  it('updates platform settings with validation', async () => {
    await updateSettings(db, admin, 'platform', { platformFee: 2.5, marketplaceCommissionRate: 0.15 });
    expect(await getSettings(db, 'platform')).toMatchObject({ platformFee: 2.5, marketplaceCommissionRate: 0.15, defaultCountry: 'LB' });
    await expect(updateSettings(db, admin, 'platform', { marketplaceCommissionRate: 2 })).rejects.toThrow(/fix/);
  });

  it('blocks removing a vocabulary value that therapists use', async () => {
    const m = await getSettings(db, 'matching');
    const used = (await db.collection('users').findOne({ role: 'pro', specialties: { $exists: true, $ne: [] } }))!.specialties[0];
    const err = await updateSettings(db, admin, 'matching', { specialties: m.specialties.filter((s) => s !== used) }).catch((e) => e);
    expect(err.fields.specialties).toMatch(/used by/);
    await updateSettings(db, admin, 'matching', { specialties: [...m.specialties, 'Sleep problems'] });
    expect((await getSettings(db, 'matching')).specialties).toContain('Sleep problems');
  });
});

describe('mirror', () => {
  it('answers crisis messages first, then rules, then fallbacks', async () => {
    expect(await mirrorReply(db, 'I want to die, I feel anxious')).toMatchObject({ crisis: true });
    expect(await mirrorReply(db, 'Hello there', 'Bella')).toMatchObject({ text: 'Hi Bella 👋 How are you feeling right now?', ruleId: 'mirror_12' });
    expect((await mirrorReply(db, 'I keep worrying about work')).ruleId).toBe('mirror_0');
    expect(await mirrorReply(db, 'qwerty')).toMatchObject({ fallback: true });
  });

  it('respects order and active', () => {
    const settings = { crisisPatterns: ['nothing-matches-this'], crisisReply: 'help', fallbacks: ['fb'] };
    const rules = [
      { id: 'b', pattern: 'sad', replies: ['second'], order: 2, active: true },
      { id: 'a', pattern: 'sad', replies: ['first'], order: 1, active: false },
      { id: 'c', pattern: 'sad', replies: ['third'], order: 3, active: true },
    ];
    expect(mirrorReplyFrom(settings, rules, 'so sad').text).toBe('second');
  });

  it('rejects an invalid pattern', async () => {
    await expect(repository(db, 'mirrorRules').create({ label: 'x', pattern: '(unclosed', replies: ['r'], order: 1, active: true })).rejects.toThrow(/valid pattern/);
  });
});

describe('promo codes', () => {
  const promo = { id: 'p', createdAt: '2026-01-01T00:00:00.000Z', code: 'X', kind: 'percent' as const, value: 10, appliesTo: ['sessions' as const], active: true, redemptions: 0 };

  it('computes discounts and explains refusals', () => {
    expect(quotePromo(promo, 'sessions', 60)).toEqual({ valid: true, code: 'X', discount: 6, description: undefined });
    expect(quotePromo({ ...promo, kind: 'amount', value: 100 }, 'sessions', 60)).toMatchObject({ discount: 60 });
    expect(quotePromo(promo, 'marketplace', 60)).toMatchObject({ valid: false, reason: expect.stringMatching(/marketplace/) });
    expect(quotePromo({ ...promo, expiresAt: '2020-01-01T00:00:00.000Z' }, 'sessions', 60)).toMatchObject({ valid: false, reason: expect.stringMatching(/expired/) });
    expect(quotePromo({ ...promo, maxRedemptions: 1, redemptions: 1 }, 'sessions', 60)).toMatchObject({ valid: false });
    expect(quotePromo({ ...promo, active: false }, 'sessions', 60)).toMatchObject({ valid: false });
  });

  it('reads codes case-insensitively and validates new ones', async () => {
    expect(await checkPromo(db, ' thrive10 ', 'marketplace', 40)).toMatchObject({ valid: true, discount: 4 });
    await expect(repository(db, 'promoCodes').create({ code: 'BIG', kind: 'percent', value: 150, appliesTo: ['sessions'], active: true, redemptions: 0 })).rejects.toThrow(/at most 100/);
  });
});

describe('templates and forms', () => {
  it('renders placeholders with fallbacks', () => {
    expect(renderTemplate('Hi {{clientFirstName}}, session{{nextSession| }}. {{plan|Call me.}}', { clientName: 'Sara Khoury', nextSession: 'Monday' }))
      .toBe('Hi Sara, session on Monday. Call me.');
  });

  it('rejects unknown placeholders', async () => {
    await expect(repository(db, 'noteTemplates').create({ label: 'X', kind: 'note', body: 'Hello {{patient}}', order: 1, active: true })).rejects.toThrow(/Unknown placeholder/);
  });

  it('edits multi-line replies as blocks separated by ---', () => {
    const fields = describeFields('mirrorRules');
    expect(fields.find((f) => f.name === 'replies')?.kind).toBe('paragraphs');
    const form = new FormData();
    for (const [k, v] of Object.entries({ label: 'L', pattern: 'x', replies: 'One\nline two\r\n---\r\nTwo', order: '1', active: 'true' })) form.append(k, v);
    expect(parseForm(fields, form).values.replies).toEqual(['One\nline two', 'Two']);
  });

  it('serves crisis lines for the requested country plus worldwide ones', async () => {
    expect((await appContent(db, { country: 'LB' })).crisisLines.map((l) => l.name)).toEqual(['Emergency services', 'Embrace Lifeline (Lebanon)', 'International directory']);
    expect((await appContent(db, { country: 'FR' })).crisisLines.map((l) => l.name)).toEqual(['International directory']);
  });
});

describe('settings forms', () => {
  it('parses platform, mirror and matching forms', async () => {
    const { parseMatchingForm, parseMirrorForm, parsePlatformForm, parseOptionLines, optionLines } = await import('../lib/content/forms');
    const fd = (o: Record<string, string | string[]>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
      return f;
    };
    expect(parsePlatformForm(fd({ currency: 'usd', platformFee: '1.5', commissionPercent: '', defaultCountry: 'lb', supportEmail: 'a@b.co' })).values)
      .toEqual({ currency: 'USD', platformFee: 1.5, sessionCommissionRate: null, marketplaceCommissionRate: null, defaultCountry: 'LB', supportEmail: 'a@b.co' });
    expect(parsePlatformForm(fd({ currency: 'USD', platformFee: '0', commissionPercent: '12.5', defaultCountry: 'LB', supportEmail: 'a@b.co' })).values.marketplaceCommissionRate).toBe(0.125);
    expect(parseMirrorForm(fd({ crisisPatterns: 'ok\n(bad', crisisReply: 'r', fallbacks: 'f' })).errors.crisisPatterns).toMatch(/not a valid pattern/);

    const options = [{ value: 'CBT', label: 'CBT', detail: 'Tools' }, { value: 'kids', label: 'Children' }, { value: 'ACT', label: 'ACT' }];
    expect(parseOptionLines(optionLines(options))).toEqual(options);
    const m = parseMatchingForm(fd({ specialties: 'A\nA', services: 'S', languages: 'English', modalities: 'CBT', ageGroups: 'adults | Adults', questionKey: 'mode', q_mode_title: '' }));
    expect(m.errors).toMatchObject({ specialties: expect.stringMatching(/twice/), q_mode_title: 'Required' });
  });
});

describe('marketplace review, commission and email', () => {
  it('lists a product only after approval, and sends it back to review when the seller edits it', async () => {
    const { approveProduct, rejectProduct, submitProductChange, isListed } = await import('../lib/services/products');
    const p = (await repository(db, 'products').get('prod_4')) as never as { reviewStatus: string };
    expect(isListed(p as never)).toBe(false);
    await expect(rejectProduct(db, admin, 'prod_4', ' ')).rejects.toThrow(/what to change/);
    await rejectProduct(db, admin, 'prod_4', 'Add a preview page');
    await approveProduct(db, admin, 'prod_4');
    const approved = await repository(db, 'products').get('prod_4');
    expect(isListed(approved as never)).toBe(true);
    const seller = String(approved!.sellerId);
    await submitProductChange(db, { id: seller, name: 'Seller' }, 'prod_4', { price: 20 });
    expect(await repository(db, 'products').get('prod_4')).toMatchObject({ price: 20, reviewStatus: 'pending' });
    // In tests there is no RESEND_API_KEY: emails go to the local outbox.
    const sent = await db.collection('emailLog').find({ to: { $exists: true } }).toArray();
    expect(sent.map((e) => e.tag)).toEqual(expect.arrayContaining(['product_rejected', 'product_approved']));
  });

  it('uses the therapist rate, else the default', async () => {
    const { commissionFor, setTherapistCommission, splitAmount } = await import('../lib/services/commission');
    await updateSettings(db, admin, 'platform', { marketplaceCommissionRate: 0.1, sessionCommissionRate: 0.2 });
    expect(await commissionFor(db, 'pro_sarah', 'session')).toEqual({ rate: 0.2, source: 'default' });
    await setTherapistCommission(db, admin, 'pro_sarah', { sessionCommissionRate: 0.15, marketplaceCommissionRate: null });
    expect(await commissionFor(db, 'pro_sarah', 'session')).toEqual({ rate: 0.15, source: 'therapist' });
    expect(await commissionFor(db, 'pro_sarah', 'marketplace')).toEqual({ rate: 0.1, source: 'default' });
    expect(splitAmount(60, 0.15)).toEqual({ gross: 60, commission: 9, net: 51 });
    expect(splitAmount(60, null)).toEqual({ gross: 60, commission: 0, net: 60 });
  });
});

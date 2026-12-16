'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { invalid, runAction, type ActionState } from '@/lib/admin/run-action';
import { parseConsentForm, parseMatchingForm, parseMirrorForm, parsePlatformForm } from '@/lib/content/forms';
import { ServiceError } from '@/lib/services/common';
import { approveProduct, rejectProduct, setProductPublished as setPublished } from '@/lib/services/products';
import {
  createConsentDraft, discardConsentDraft, mirrorReply, publishConsent, updateConsentDraft, updateSettings, type ConsentInput,
} from '@/lib/services/content';

const done = (result: ActionState) => {
  if (result.ok) refresh();
  return result;
};

// ── Consents ────────────────────────────────────────────────────────────────

export async function newConsentDocument(_prev: ActionState, form: FormData): Promise<ActionState> {
  const key = String(form.get('key') ?? '').trim();
  const { values, errors } = parseConsentForm(form);
  if (!/^[a-z][a-zA-Z0-9]*$/.test(key)) errors.key = 'Letters and digits, starting lowercase (e.g. cookies, minors)';
  if (Object.keys(errors).length) return invalid(errors, form);
  const result = await runAction(form, async (db, actor) => {
    if (await db.collection('consentDocuments').countDocuments({ key })) throw new ServiceError('A document with this key already exists.', { key: 'Already used' });
    await createConsentDraft(db, actor, key, values as Partial<ConsentInput>);
  });
  if (result.ok) redirect(`/content/consents/${key}`);
  return result;
}

export async function startConsentVersion(key: string): Promise<ActionState> {
  return done(await runAction(undefined, (db, actor) => createConsentDraft(db, actor, key).then(() => undefined)));
}

export async function saveConsentDraft(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { values, errors } = parseConsentForm(form);
  if (Object.keys(errors).length) return invalid(errors, form);
  return done(await runAction(form, async (db, actor) => {
    await updateConsentDraft(db, actor, id, values as ConsentInput);
    return { message: 'Draft saved. Users don’t see it until you publish.' };
  }));
}

export async function publishConsentDraft(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await publishConsent(db, actor, id, { requiresReacceptance: form.get('requiresReacceptance') === 'true' });
    return { message: 'Published. The app now shows this version.' };
  }));
}

export async function discardDraft(id: string): Promise<ActionState> {
  return done(await runAction(undefined, (db, actor) => discardConsentDraft(db, actor, id)));
}

// ── Settings ────────────────────────────────────────────────────────────────

const settingsAction = (parse: (f: FormData) => { values: Record<string, unknown>; errors: Record<string, string> }, id: 'platform' | 'mirror' | 'matching') =>
  async (form: FormData): Promise<ActionState> => {
    const { values, errors } = parse(form);
    if (Object.keys(errors).length) return invalid(errors, form);
    return done(await runAction(form, async (db, actor) => {
      await updateSettings(db, actor, id, values);
      return { message: 'Saved.' };
    }));
  };

const savePlatform = settingsAction(parsePlatformForm, 'platform');
const saveMirror = settingsAction(parseMirrorForm, 'mirror');
const saveMatching = settingsAction(parseMatchingForm, 'matching');

export async function savePlatformSettings(_prev: ActionState, form: FormData) {
  return savePlatform(form);
}
export async function saveMirrorSettings(_prev: ActionState, form: FormData) {
  return saveMirror(form);
}
export async function saveMatchingSettings(_prev: ActionState, form: FormData) {
  return saveMatching(form);
}

// Runs a message through the saved Mirror rules (nothing is stored).
export async function testMirror(_prev: ActionState, form: FormData): Promise<ActionState> {
  const message = String(form.get('message') ?? '').slice(0, 1000);
  if (!message.trim()) return { message: 'Type a message to test.', nonce: Date.now() };
  return runAction(form, async (db) => ({ result: await mirrorReply(db, message, 'Sam'), submitted: { message: [message] } }));
}

// ── Marketplace ─────────────────────────────────────────────────────────────

export async function setProductPublished(id: string, published: boolean): Promise<ActionState> {
  return done(await runAction(undefined, (db, actor) => setPublished(db, actor, id, published).then(() => undefined)));
}

export async function approveProductAction(id: string): Promise<ActionState> {
  return done(await runAction(undefined, async (db, actor) => {
    await approveProduct(db, actor, id);
    return { message: 'Approved. The seller has been notified.' };
  }));
}

export async function rejectProductAction(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  return done(await runAction(form, async (db, actor) => {
    await rejectProduct(db, actor, id, String(form.get('reason') ?? ''));
    return { message: 'Sent back to the seller with your note.' };
  }));
}

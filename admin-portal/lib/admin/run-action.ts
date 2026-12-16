// Shared plumbing for server actions: run a service call as the signed-in admin and turn expected
// failures (ServiceError) into a form state. Not a 'use server' module itself.
import 'server-only';
import type { Db } from 'mongodb';
import { getDb } from '../db/client';
import { ServiceError, type Actor } from '../services/common';
import { currentActor } from './people';

export type ActionState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
  submitted?: Record<string, string[]>; // echoed back on failure so the form keeps what was typed
  nonce?: number;
  created?: { id: string; name: string; href: string }; // after "add therapist / organization"
  setup?: { code: string; expiresAt: string; email: string; delivery?: string }; // shown once, never stored in plain text
  result?: unknown; // action-specific payload (e.g. a Mirror test reply)
};

export const echo = (form?: FormData) => {
  if (!form) return undefined;
  const out: Record<string, string[]> = {};
  for (const key of new Set(form.keys())) if (!key.startsWith('$ACTION')) out[key] = form.getAll(key).map(String);
  return out;
};

export async function runAction(form: FormData | undefined, fn: (db: Db, actor: Actor) => Promise<ActionState | void>): Promise<ActionState> {
  const actor = await currentActor(); // redirects to sign-in without a valid session
  try {
    const result = await fn(await getDb(), actor);
    return { ok: true, nonce: Date.now(), ...result };
  } catch (err) {
    if (err instanceof ServiceError) {
      return { message: err.message, errors: err.fields, submitted: echo(form), nonce: Date.now() };
    }
    console.error('[action]', err);
    return { message: 'Something went wrong. Nothing was saved.', submitted: echo(form), nonce: Date.now() };
  }
}

export const invalid = (errors: Record<string, string>, form: FormData): ActionState => ({
  message: 'Please fix the highlighted fields.', errors, submitted: echo(form), nonce: Date.now(),
});

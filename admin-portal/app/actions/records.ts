'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { FieldErrors, ForbiddenError, createRecord, deleteRecord, getRecord, updateRecord } from '@/lib/admin/data';
import { describeFields, parseForm } from '@/lib/admin/fields';
import { NotFoundError } from '@/lib/db/repository';
import { isCollection } from '@/lib/schemas';

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
  submitted?: Record<string, string[]>; // echoed back on failure so the form keeps what was typed
  nonce?: number; // changes on every result so the form remounts with fresh values
};

// Raw submitted values (strings only; React's internal action fields are skipped).
const echo = (form: FormData) => {
  const out: Record<string, string[]> = {};
  for (const key of new Set(form.keys())) if (!key.startsWith('$ACTION')) out[key] = form.getAll(key).map(String);
  return out;
};

function toState(err: unknown): FormState {
  if (err instanceof FieldErrors) return { message: err.message, errors: err.fields };
  if (err instanceof ForbiddenError || err instanceof NotFoundError) return { message: err.message };
  console.error('[records]', err);
  return { message: 'Something went wrong. Nothing was saved.' };
}

const failed = (state: FormState, form: FormData): FormState => ({ ...state, submitted: echo(form), nonce: Date.now() });

// Create (id = null) or update a record from the generic form. `collection` and `id` are bound
// on the server render, but are re-validated here like any other input.
export async function saveRecord(collection: string, id: string | null, _prev: FormState, form: FormData): Promise<FormState> {
  if (!isCollection(collection)) return { message: 'Unknown collection.' };

  let role: string | undefined;
  if (collection === 'users') {
    if (!id) return { message: 'Accounts are created from the People section.' };
    const current = await getRecord(collection, id); // also checks the admin session
    if (!current) return { message: 'This record no longer exists.' };
    role = String(current.role);
  }

  const { values, errors } = parseForm(describeFields(collection, role), form);
  if (Object.keys(errors).length) return failed({ message: 'Please fix the highlighted fields.', errors }, form);

  let newId: string | undefined;
  try {
    if (id) await updateRecord(collection, id, values);
    else newId = (await createRecord(collection, values)).id;
  } catch (err) {
    return failed(toState(err), form);
  }
  if (newId) redirect(`/data/${collection}/${newId}?created=1`);
  refresh();
  return { ok: true, message: 'Saved.', nonce: Date.now() };
}

export async function removeRecord(collection: string, id: string): Promise<FormState> {
  if (!isCollection(collection)) return { message: 'Unknown collection.' };
  try {
    await deleteRecord(collection, id);
  } catch (err) {
    return toState(err);
  }
  redirect(`/data/${collection}?deleted=1`);
}

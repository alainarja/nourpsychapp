'use server';

import { redirect } from 'next/navigation';
import { recordAudit } from '@/lib/audit';
import { authenticateAdmin } from '@/lib/auth/credentials';
import { createSession, destroySession, getAdmin, requestMeta } from '@/lib/auth/session';
import { getLiveDb } from '@/lib/db/client';

export type SignInState = { error?: string; email?: string };

// Only same-site relative paths, so ?next= can't send someone to another site.
const safeNext = (next: unknown) => (typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/');

export async function signIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get('email') ?? '');
  const password = String(form.get('password') ?? '');
  const db = await getLiveDb(); // admins always sign in against the live data, even in demo mode
  const result = await authenticateAdmin(db, email, password, await requestMeta());
  if (!result.ok) return { error: result.error, email };
  await createSession(result.admin.id);
  redirect(safeNext(form.get('next')));
}

export async function signOut() {
  const admin = await getAdmin();
  if (admin) await recordAudit(await getLiveDb(), { action: 'sign_out', actorId: admin.id, actorName: admin.name });
  await destroySession();
  redirect('/login');
}

'use server';

import { parseCommissionForm } from '@/lib/content/forms';
import { setTherapistCommission } from '@/lib/services/commission';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { invalid, runAction as run, type ActionState } from '@/lib/admin/run-action';
import { parseAccountForm, parseOrgForm, parseTherapistForm } from '@/lib/people/forms';
import { deleteAccount, setSuspended } from '@/lib/services/accounts';
import { auditedUpdate, getUser, ServiceError } from '@/lib/services/common';
import {
  addMember, addProvider, createOrganization, removeMember, removeProvider, setMemberActive, updateOrganization,
} from '@/lib/services/organizations';
import { issueSetupCode } from '@/lib/services/setup-codes';
import { approveTherapist, createTherapist, rejectTherapist, updateTherapistProfile } from '@/lib/services/therapists';

export type { ActionState };

const setupOf = (s: { code: string; expiresAt: Date; delivery: string }, email: string) => ({ code: s.code, expiresAt: s.expiresAt.toISOString(), email, delivery: s.delivery });

// ── Therapists ──────────────────────────────────────────────────────────────

export async function saveTherapist(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { values, errors } = parseTherapistForm(form);
  if (Object.keys(errors).length) return invalid(errors, form);
  const result = await run(form, async (db, actor) => {
    if (id) {
      await updateTherapistProfile(db, actor, id, values);
      return { message: 'Profile saved.' };
    }
    const { user, setup } = await createTherapist(db, actor, values);
    return { created: { id: user.id, name: user.name, href: `/therapists/${user.id}` }, setup: setupOf(setup, user.email) };
  });
  if (result.ok && id) refresh();
  return result;
}

export async function approve(id: string): Promise<ActionState> {
  const result = await run(undefined, async (db, actor) => {
    await approveTherapist(db, actor, id);
    return { message: 'Approved. The therapist is now visible to clients.' };
  });
  if (result.ok) refresh();
  return result;
}

export async function reject(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await run(form, async (db, actor) => {
    await rejectTherapist(db, actor, id, String(form.get('reason') ?? ''));
    return { message: 'Done. The therapist has been notified.' };
  });
  if (result.ok) refresh();
  return result;
}

// ── Any account ─────────────────────────────────────────────────────────────

export async function suspend(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await run(form, async (db, actor) => {
    await setSuspended(db, actor, id, true, String(form.get('reason') ?? ''));
    return { message: 'Account suspended.' };
  });
  if (result.ok) refresh();
  return result;
}

export async function restore(id: string): Promise<ActionState> {
  const result = await run(undefined, async (db, actor) => {
    await setSuspended(db, actor, id, false);
    return { message: 'Account restored.' };
  });
  if (result.ok) refresh();
  return result;
}

export async function newSetupCode(id: string): Promise<ActionState> {
  const result = await run(undefined, async (db, actor) => {
    const user = await getUser(db, id);
    if (!user) throw new ServiceError('Account not found.');
    return { setup: setupOf(await issueSetupCode(db, actor, id), user.email) };
  });
  if (result.ok) refresh();
  return result;
}

const LIST_FOR_ROLE: Record<string, string> = { pro: '/therapists', client: '/clients', org: '/organizations' };

export async function removeAccount(id: string): Promise<ActionState> {
  let target = '/';
  const result = await run(undefined, async (db, actor) => {
    const user = await getUser(db, id);
    target = `${LIST_FOR_ROLE[user?.role ?? ''] ?? '/'}?deleted=1`;
    await deleteAccount(db, actor, id);
  });
  if (!result.ok) return result;
  redirect(target);
}

// Name / email / phone of a client.
export async function saveAccount(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { values, errors } = parseAccountForm(form);
  if (Object.keys(errors).length) return invalid(errors, form);
  const result = await run(form, async (db, actor) => {
    const user = await getUser(db, id);
    if (!user || user.role !== 'client') throw new ServiceError('Client not found.');
    await auditedUpdate(db, actor, 'users', id, values, 'client.updated');
    return { message: 'Saved.' };
  });
  if (result.ok) refresh();
  return result;
}

// ── Organizations ───────────────────────────────────────────────────────────

export async function saveOrganization(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { values, errors } = parseOrgForm(form);
  if (Object.keys(errors).length) return invalid(errors, form);
  const result = await run(form, async (db, actor) => {
    if (id) {
      await updateOrganization(db, actor, id, values);
      return { message: 'Saved.' };
    }
    const { org, setup } = await createOrganization(db, actor, values);
    return { created: { id: org.id, name: org.name, href: `/organizations/${org.id}` }, setup: setupOf(setup, org.email) };
  });
  if (result.ok && id) refresh();
  return result;
}

export async function addProviderAction(orgId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const proId = String(form.get('proId') ?? '');
  if (!proId) return { message: 'Choose a therapist.', nonce: Date.now() };
  const result = await run(form, async (db, actor) => {
    await addProvider(db, actor, orgId, proId);
    return { message: 'Added to the network.' };
  });
  if (result.ok) refresh();
  return result;
}

export async function removeProviderAction(orgId: string, proId: string): Promise<ActionState> {
  const result = await run(undefined, (db, actor) => removeProvider(db, actor, orgId, proId).then(() => ({ message: 'Removed from the network.' })));
  if (result.ok) refresh();
  return result;
}

export async function addMemberAction(orgId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const input = { name: String(form.get('name') ?? ''), email: String(form.get('email') ?? ''), department: String(form.get('department') ?? '') };
  const result = await run(form, async (db, actor) => {
    const member = await addMember(db, actor, orgId, input);
    return {
      message: member.userId ? `${member.name} already had an account and is now covered.` : `${member.name} was invited. They’ll be covered once they sign up with ${member.email}.`,
    };
  });
  if (result.ok) refresh();
  return result;
}

export async function setMemberActiveAction(memberId: string, active: boolean): Promise<ActionState> {
  const result = await run(undefined, (db, actor) => setMemberActive(db, actor, memberId, active).then(() => undefined));
  if (result.ok) refresh();
  return result;
}

export async function removeMemberAction(memberId: string): Promise<ActionState> {
  const result = await run(undefined, (db, actor) => removeMember(db, actor, memberId));
  if (result.ok) refresh();
  return result;
}

// ── Commission ──────────────────────────────────────────────────────────────

export async function saveCommission(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { values, errors } = parseCommissionForm(form);
  if (Object.keys(errors).length) return invalid(errors, form);
  const result = await run(form, async (db, actor) => {
    await setTherapistCommission(db, actor, id, values as { sessionCommissionRate: number | null; marketplaceCommissionRate: number | null });
    return { message: 'Saved.' };
  });
  if (result.ok) refresh();
  return result;
}

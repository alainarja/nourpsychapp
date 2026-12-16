// Employer organizations: settings, provider network and member list.
// A member linked to a client account (userId) gets that client's orgId, which is what
// makes their sessions with in-network providers employer-covered in the app.
import type { Db } from 'mongodb';
import { recordAudit } from '../audit';
import type { StoredDoc } from '../db/mapping';
import { repository } from '../db/repository';
import type { Doc } from '../schemas';
import { auditedCreate, auditedUpdate, getUser, ServiceError, type Actor } from './common';
import { issueSetupCode } from './setup-codes';

type Org = Doc<'users'> & { role: 'org' };

async function requireOrg(db: Db, id: string) {
  const user = await getUser(db, id);
  if (!user || user.role !== 'org') throw new ServiceError('Organization not found.');
  return user as Org;
}

export type OrgSettings = { name?: string; email?: string; contactName?: string; plan?: string; seats?: number; sessionsPerMember?: number };

const seatsInUse = (db: Db, orgId: string) => db.collection('orgMembers').countDocuments({ orgId, status: { $ne: 'inactive' } });

export async function createOrganization(db: Db, actor: Actor, input: OrgSettings) {
  const org = await auditedCreate(db, actor, 'users', {
    role: 'org', ...input, proIds: [], password: null, emailVerified: false, consentedAt: null,
  }, 'organization.created');
  const setup = await issueSetupCode(db, actor, org.id);
  return { org, setup };
}

export async function updateOrganization(db: Db, actor: Actor, id: string, input: OrgSettings) {
  await requireOrg(db, id);
  if (input.seats !== undefined) {
    const used = await seatsInUse(db, id);
    if (input.seats < used) throw new ServiceError(`${used} seats are in use. Deactivate members before lowering seats.`, { seats: `At least ${used}` });
  }
  return auditedUpdate(db, actor, 'users', id, input as Record<string, unknown>, 'organization.updated');
}

// Only approved, active therapists can join a provider network.
export async function addProvider(db: Db, actor: Actor, orgId: string, proId: string) {
  const org = await requireOrg(db, orgId);
  const pro = await getUser(db, proId);
  if (!pro || pro.role !== 'pro' || !pro.verified || pro.suspended) throw new ServiceError('Only approved, active therapists can be added.');
  if (org.proIds.includes(proId)) throw new ServiceError(`${pro.name} is already in the network.`);
  return auditedUpdate(db, actor, 'users', orgId, { proIds: [...org.proIds, proId] }, 'organization.provider_added');
}

export async function removeProvider(db: Db, actor: Actor, orgId: string, proId: string) {
  const org = await requireOrg(db, orgId);
  return auditedUpdate(db, actor, 'users', orgId, { proIds: org.proIds.filter((p) => p !== proId) }, 'organization.provider_removed');
}

// Invites an employee. If a client account already uses that email, it is linked right away.
export async function addMember(db: Db, actor: Actor, orgId: string, input: { name: string; email: string; department?: string }) {
  const org = await requireOrg(db, orgId);
  const email = input.email.trim().toLowerCase();
  if (!input.name.trim()) throw new ServiceError('Enter the member’s name.', { name: 'Required' });
  if (await db.collection('orgMembers').countDocuments({ orgId, email })) throw new ServiceError('This email is already on the member list.', { email: 'Already a member' });
  if ((await seatsInUse(db, orgId)) >= org.seats) throw new ServiceError(`All ${org.seats} seats are in use. Add seats first.`);

  const client = await db.collection<StoredDoc>('users').findOne({ email, role: 'client' });
  if (client?.orgId && client.orgId !== orgId) throw new ServiceError('This person is already covered by another organization.', { email: 'Covered by another organization' });

  const member = await auditedCreate(db, actor, 'orgMembers', {
    orgId, name: input.name.trim(), email, department: input.department?.trim() || 'Other',
    status: client ? 'active' : 'invited', sessionsUsed: 0, ...(client ? { userId: client._id } : {}),
  }, 'organization.member_added');
  if (client) await auditedUpdate(db, actor, 'users', client._id, { orgId }, 'client.linked_to_organization');
  return member;
}

export async function setMemberActive(db: Db, actor: Actor, memberId: string, active: boolean) {
  const member = await repository(db, 'orgMembers').get(memberId);
  if (!member) throw new ServiceError('Member not found.');
  if (active) {
    const org = await requireOrg(db, member.orgId);
    if ((await seatsInUse(db, member.orgId)) >= org.seats) throw new ServiceError(`All ${org.seats} seats are in use.`);
  }
  const status = active ? (member.userId ? 'active' : 'invited') : 'inactive';
  const updated = await auditedUpdate(db, actor, 'orgMembers', memberId, { status }, active ? 'organization.member_reactivated' : 'organization.member_deactivated');
  if (member.userId) await setClientOrg(db, actor, member.userId, active ? member.orgId : undefined);
  return updated;
}

export async function removeMember(db: Db, actor: Actor, memberId: string) {
  const repo = repository(db, 'orgMembers');
  const member = await repo.get(memberId);
  if (!member) throw new ServiceError('Member not found.');
  await repo.remove(memberId);
  await recordAudit(db, {
    action: 'delete', event: 'organization.member_removed', actorId: actor.id, actorName: actor.name,
    collection: 'orgMembers', recordId: memberId, summary: member.name, meta: { orgId: member.orgId, email: member.email },
  });
  if (member.userId) await setClientOrg(db, actor, member.userId, undefined);
}

async function setClientOrg(db: Db, actor: Actor, clientId: string, orgId: string | undefined) {
  const client = await getUser(db, clientId);
  if (client?.role === 'client' && client.orgId !== orgId) {
    await auditedUpdate(db, actor, 'users', clientId, { orgId }, orgId ? 'client.linked_to_organization' : 'client.unlinked_from_organization');
  }
}

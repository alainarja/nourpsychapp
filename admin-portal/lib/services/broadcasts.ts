// Notifications sent by an admin to a role, one organization's members, or one user; optionally by email too.
import type { Db } from 'mongodb';
import { newId } from '../db/repository';
import { emails } from '../email/templates';
import { sendEmail } from '../email/send';
import { auditedCreate, ServiceError, type Actor } from './common';

export type Audience = 'all' | 'client' | 'pro' | 'org' | 'organization' | 'user';
export type BroadcastInput = { audience: Audience; targetId?: string; title: string; body: string; link?: string | null; email: boolean };

const ACTIVE = { suspended: { $ne: true } };

// Suspended accounts and admins never receive broadcasts.
export async function audienceUsers(db: Db, audience: Audience, targetId?: string) {
  const users = db.collection('users');
  const projection = { projection: { name: 1, email: 1 } };
  if (audience === 'all') return users.find({ ...ACTIVE, role: { $ne: 'admin' } }, projection).toArray();
  if (audience === 'client' || audience === 'pro' || audience === 'org') return users.find({ ...ACTIVE, role: audience }, projection).toArray();
  if (!targetId) return [];
  if (audience === 'organization') {
    const members = await db.collection('orgMembers').find({ orgId: targetId, status: 'active', userId: { $exists: true } }, { projection: { userId: 1 } }).toArray();
    return users.find({ ...ACTIVE, _id: { $in: members.map((m) => m.userId) } }, projection).toArray();
  }
  return users.find({ ...ACTIVE, _id: targetId as never, role: { $ne: 'admin' } }, projection).toArray();
}

export const personalize = (text: string, name: unknown) => text.replace(/\{\{\s*name\s*\}\}/g, String(name ?? '').split(' ')[0] || 'there');

export async function sendBroadcast(db: Db, actor: Actor, input: BroadcastInput) {
  const errors: Record<string, string> = {};
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title) errors.title = 'Required';
  else if (title.length > 80) errors.title = 'At most 80 characters';
  if (!body) errors.body = 'Required';
  else if (body.length > 500) errors.body = 'At most 500 characters';
  if ((input.audience === 'organization' || input.audience === 'user') && !input.targetId) errors.targetId = 'Choose who';
  const link = input.link?.trim() || null;
  if (link && !link.startsWith('/')) errors.link = 'An app screen, starting with / (e.g. /client/therapy)';
  if (Object.keys(errors).length) throw new ServiceError('Please fix the highlighted fields.', errors);

  const recipients = await audienceUsers(db, input.audience, input.targetId);
  if (!recipients.length) throw new ServiceError('Nobody would receive this.', { audience: 'No active recipients' });

  const now = new Date().toISOString();
  await db.collection('notifications').insertMany(recipients.map((u) => ({
    _id: newId(), userId: u._id, title: personalize(title, u.name), body: personalize(body, u.name), type: 'system', link, read: false, createdAt: now,
  })) as never[]);
  let emailed = 0;
  if (input.email) {
    // Sequential to stay inside Resend's rate limit; fine for the current audience sizes.
    for (const u of recipients) {
      if (!u.email) continue;
      const r = await sendEmail(db, emails.generic('broadcast', String(u.email), personalize(title, u.name), personalize(title, u.name), [personalize(body, u.name)]));
      if (r.status !== 'failed') emailed++;
    }
  }
  const broadcast = await auditedCreate(db, actor, 'broadcasts', {
    audience: input.audience, targetId: input.targetId, title, body, link, email: input.email, recipients: recipients.length, createdBy: actor.id,
  }, 'broadcast.sent', 'title');
  return { broadcast, recipients: recipients.length, emailed };
}

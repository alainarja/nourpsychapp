// Reviews and the reports queue.
import type { Db } from 'mongodb';
import { repository } from '../db/repository';
import { recomputeRating, setSuspended } from './accounts';
import { auditedUpdate, getUser, notify, ServiceError, type Actor } from './common';
import { rejectProduct } from './products';

// ── Reviews ─────────────────────────────────────────────────────────────────

export async function setReviewHidden(db: Db, actor: Actor, id: string, hidden: boolean, reasonInput = '') {
  const review = await repository(db, 'reviews').get(id);
  if (!review) throw new ServiceError('This review no longer exists.');
  if (!!review.hidden === hidden) throw new ServiceError(hidden ? 'Already hidden.' : 'Already visible.');
  const reason = reasonInput.trim();
  if (hidden && !reason) throw new ServiceError('Note why it is hidden (kept in the history).', { reason: 'Required' });
  const updated = await auditedUpdate(db, actor, 'reviews', id, { hidden, hiddenReason: hidden ? reason : undefined }, hidden ? 'review.hidden' : 'review.restored', 'text');
  await recomputeRating(db, review.proId);
  return updated;
}

// An empty reply removes it.
export async function editReviewReply(db: Db, actor: Actor, id: string, replyInput: string) {
  const review = await repository(db, 'reviews').get(id);
  if (!review) throw new ServiceError('This review no longer exists.');
  const reply = replyInput.trim();
  if (reply.length > 1000) throw new ServiceError('Too long.', { reply: 'At most 1000 characters' });
  return auditedUpdate(db, actor, 'reviews', id, {
    reply: reply || undefined, replyAt: reply ? (review.replyAt ?? new Date().toISOString()) : undefined, replyEditedBy: reply ? actor.id : undefined,
  }, reply ? 'review.reply_edited' : 'review.reply_removed', 'text');
}

// ── Reports ─────────────────────────────────────────────────────────────────

export type ReportAction = 'none' | 'review_hidden' | 'user_suspended' | 'product_hidden' | 'message_removed';

// What each report type can do to its target.
export const ACTIONS_FOR: Record<string, ReportAction[]> = {
  review: ['none', 'review_hidden'],
  user: ['none', 'user_suspended'],
  message: ['none', 'message_removed', 'user_suspended'],
  product: ['none', 'product_hidden'],
};

// A short description of what was reported, for the moderation screen.
export async function reportTarget(db: Db, report: { type: string; targetId: string }) {
  const name = async (id?: unknown) => (id ? String((await getUser(db, String(id)))?.name ?? 'Deleted account') : '—');
  if (report.type === 'review') {
    const r = await repository(db, 'reviews').get(report.targetId);
    if (!r) return null;
    return { kind: 'review' as const, title: `${r.rating}★ review of ${await name(r.proId)}`, text: r.text, by: await name(r.clientId), byId: r.clientId, ownerId: r.proId, hidden: !!r.hidden, href: `/reviews?q=${r.id}` };
  }
  if (report.type === 'user') {
    const u = await getUser(db, report.targetId);
    if (!u) return null;
    return { kind: 'user' as const, title: u.name, text: `${u.role === 'pro' ? 'Therapist' : u.role === 'org' ? 'Organization' : 'Client'} · ${u.email}`, by: u.name, byId: u.id, ownerId: u.id, hidden: !!u.suspended, href: `/people/${u.id}` };
  }
  if (report.type === 'message') {
    const m = await repository(db, 'messages').get(report.targetId);
    if (!m) return null;
    return { kind: 'message' as const, title: `Message from ${await name(m.fromId)} to ${await name(m.toId)}`, text: m.text, by: await name(m.fromId), byId: m.fromId, ownerId: m.fromId, hidden: m.text === REMOVED, href: `/people/${m.fromId}` };
  }
  const p = await repository(db, 'products').get(report.targetId);
  if (!p) return null;
  return { kind: 'product' as const, title: p.title, text: p.description, by: await name(p.sellerId), byId: p.sellerId, ownerId: p.sellerId, hidden: p.reviewStatus !== 'approved', href: `/marketplace?q=${encodeURIComponent(p.title)}` };
}

export const REMOVED = '[Removed by Shift & Thrive moderators]';

export async function closeReport(db: Db, actor: Actor, id: string, input: { outcome: 'resolved' | 'dismissed'; note: string; action?: ReportAction }) {
  const note = input.note.trim();
  if (!note) throw new ServiceError('Add a note for the record.', { note: 'Required' });
  const report = await repository(db, 'reports').get(id);
  if (!report) throw new ServiceError('This report no longer exists.');
  if (report.status !== 'open') throw new ServiceError(`Already ${report.status}.`);
  const action: ReportAction = input.outcome === 'dismissed' ? 'none' : input.action ?? 'none';
  if (!ACTIONS_FOR[report.type]?.includes(action)) throw new ServiceError('That action doesn’t apply to this report.', { action: 'Not available' });

  const target = await reportTarget(db, report);
  if (action !== 'none' && !target) throw new ServiceError('The reported item no longer exists; resolve without an action.');
  if (action === 'review_hidden' && !target!.hidden) await setReviewHidden(db, actor, report.targetId, true, `Report: ${note}`);
  if (action === 'user_suspended') {
    const userId = report.type === 'user' ? report.targetId : target!.ownerId;
    if (!(await getUser(db, userId))?.suspended) await setSuspended(db, actor, userId, true, note);
  }
  if (action === 'product_hidden' && !target!.hidden) await rejectProduct(db, actor, report.targetId, note);
  if (action === 'message_removed') await auditedUpdate(db, actor, 'messages', report.targetId, { text: REMOVED }, 'message.removed', 'id');

  const updated = await auditedUpdate(db, actor, 'reports', id, {
    status: input.outcome, resolution: note, actionTaken: action, resolvedBy: actor.id, resolvedAt: new Date().toISOString(),
  }, input.outcome === 'resolved' ? 'report.resolved' : 'report.dismissed', 'reason');
  await notify(db, report.reporterId, {
    title: 'Thanks for your report',
    body: input.outcome === 'resolved' ? 'We reviewed it and took action.' : 'We reviewed it and found it within our guidelines.',
    type: 'system', link: null,
  });
  return updated;
}

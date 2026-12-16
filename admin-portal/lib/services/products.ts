// Marketplace review. Clients only see a product that an admin approved, that its seller hasn't
// switched off, and (live workshops) whose date hasn't passed. A seller's edit sends it back to review.
import type { Db } from 'mongodb';
import { repository } from '../db/repository';
import { emails } from '../email/templates';
import { auditedUpdate, notify, ServiceError, todayKey, type Actor } from './common';
import { emailUser } from './mail';

type Product = { id: string; sellerId: string; title: string; category: string; format?: string; date?: string; published?: boolean; reviewStatus: string };

async function requireProduct(db: Db, id: string) {
  const p = (await repository(db, 'products').get(id)) as Product | null;
  if (!p) throw new ServiceError('This product no longer exists.');
  return p;
}

export function isListed(p: Product, today = todayKey()) {
  const past = p.category === 'workshop' && p.format === 'live' && !!p.date && p.date < today;
  return p.reviewStatus === 'approved' && p.published !== false && !past;
}

// Client-facing filter for Mongo queries (the date check is done by the caller for live workshops).
export const LISTED_FILTER = { reviewStatus: 'approved', published: { $ne: false } } as const;

export async function approveProduct(db: Db, actor: Actor, id: string) {
  const p = await requireProduct(db, id);
  if (p.reviewStatus === 'approved') throw new ServiceError('Already approved.');
  const updated = await auditedUpdate(db, actor, 'products', id, {
    reviewStatus: 'approved', reviewNote: null, reviewedAt: new Date().toISOString(), reviewedBy: actor.id,
  }, 'product.approved', 'title');
  await notify(db, p.sellerId, { title: 'Product approved', body: `“${p.title}” is now listed in the marketplace.`, type: 'order', link: '/pro/marketplace' });
  await emailUser(db, p.sellerId, (u) => emails.productApproved(u.email, u.name, p.title));
  return updated;
}

export async function rejectProduct(db: Db, actor: Actor, id: string, reasonInput: string) {
  const reason = reasonInput.trim();
  if (!reason) throw new ServiceError('Tell the seller what to change.', { reason: 'Required' });
  const p = await requireProduct(db, id);
  const updated = await auditedUpdate(db, actor, 'products', id, {
    reviewStatus: 'rejected', reviewNote: reason, reviewedAt: new Date().toISOString(), reviewedBy: actor.id,
  }, p.reviewStatus === 'approved' ? 'product.unlisted' : 'product.rejected', 'title');
  await notify(db, p.sellerId, { title: 'Product needs changes', body: `“${p.title}”: ${reason}`, type: 'order', link: '/pro/marketplace' });
  await emailUser(db, p.sellerId, (u) => emails.productRejected(u.email, u.name, p.title, reason));
  return updated;
}

// The seller's own on/off switch. Admins can also hide an approved product without rejecting it.
export async function setProductPublished(db: Db, actor: Actor, id: string, published: boolean) {
  await requireProduct(db, id);
  return auditedUpdate(db, actor, 'products', id, { published }, published ? 'product.published' : 'product.hidden', 'title');
}

// Called by the seller API (Phase 5): any edit to an approved/rejected product needs a new review.
export async function submitProductChange(db: Db, actor: Actor, id: string, patch: Record<string, unknown>) {
  const p = await requireProduct(db, id);
  if (p.sellerId !== actor.id) throw new ServiceError('Not your product.');
  return auditedUpdate(db, actor, 'products', id, { ...patch, reviewStatus: 'pending', reviewNote: null, submittedAt: new Date().toISOString() }, 'product.submitted', 'title');
}

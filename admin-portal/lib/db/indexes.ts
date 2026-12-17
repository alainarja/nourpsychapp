import type { Db } from 'mongodb';
import { ensureCodeIndexes } from '../api/codes';
import { ensureTokenIndexes } from '../api/tokens';

// Indexes from PLAN.md §5, plus lookups the API will need. createIndex is idempotent.
export async function ensureIndexes(db: Db) {
  await Promise.all([
    ensureTokenIndexes(db),
    ensureCodeIndexes(db),
    db.collection('reports').createIndex({ reporterId: 1, targetId: 1 }),
    db.collection('favorites').createIndex({ userId: 1, proId: 1 }),
    db.collection('messages').createIndex({ toId: 1, read: 1 }),
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('users').createIndex({ role: 1 }),
    // One live booking per pro slot; cancelled appointments don't block the slot.
    db.collection('appointments').createIndex(
      { proId: 1, date: 1, time: 1 },
      { unique: true, partialFilterExpression: { status: { $in: ['booked', 'completed'] } } },
    ),
    db.collection('appointments').createIndex({ clientId: 1, date: -1 }),
    db.collection('messages').createIndex({ threadId: 1, createdAt: 1 }),
    db.collection('notifications').createIndex({ userId: 1, read: 1 }),
    db.collection('orgMembers').createIndex({ orgId: 1 }),
    db.collection('reviews').createIndex({ proId: 1 }),
    db.collection('orders').createIndex({ productId: 1, buyerId: 1 }),
    db.collection('reports').createIndex({ status: 1 }),
    // Content (Phase 3)
    db.collection('promoCodes').createIndex({ code: 1 }, { unique: true }),
    db.collection('consentDocuments').createIndex({ key: 1, version: 1 }, { unique: true }),
    // At most one published version per consent document.
    db.collection('consentDocuments').createIndex({ key: 1 }, { unique: true, partialFilterExpression: { status: 'published' } }),
    db.collection('crisisLines').createIndex({ country: 1, order: 1 }),
    // Portal internals
    db.collection('adminSessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }), // MongoDB deletes expired sessions
    db.collection('setupTokens').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('setupTokens').createIndex({ userId: 1 }),
    db.collection('refunds').createIndex({ targetId: 1 }),
    db.collection('paymentRecords').createIndex({ targetId: 1 }),
    // One open refund request per payment.
    db.collection('refundRequests').createIndex({ targetId: 1 }, { unique: true, partialFilterExpression: { status: 'open' } }),
    db.collection('refundRequests').createIndex({ status: 1, createdAt: -1 }),
    db.collection('reports').createIndex({ status: 1, createdAt: -1 }),
    db.collection('payouts').createIndex({ proId: 1, status: 1 }),
    // Kept 90 days.
    db.collection('emailLog').createIndex({ at: 1 }, { expireAfterSeconds: 90 * 86400 }),
    db.collection('auditLog').createIndex({ at: -1 }),
    db.collection('auditLog').createIndex({ collection: 1, recordId: 1, at: -1 }),
    db.collection('auditLog').createIndex({ action: 1, 'meta.email': 1, at: -1 }),
  ]);
}

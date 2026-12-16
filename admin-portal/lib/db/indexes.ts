import type { Db } from 'mongodb';

// Indexes from PLAN.md §5, plus lookups the API will need. createIndex is idempotent.
export async function ensureIndexes(db: Db) {
  await Promise.all([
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
  ]);
}

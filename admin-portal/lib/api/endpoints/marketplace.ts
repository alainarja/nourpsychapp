// Marketplace: clients browse listed (approved) products and buy them; therapists manage their own.
// Payments are offline: an order starts "not paid" unless the product is free.
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { StoredDoc } from '../../db/mapping';
import { repository } from '../../db/repository';
import { auditedCreate, asServiceError, notify, todayKey } from '../../services/common';
import { paymentState } from '../../services/money';
import { LISTED_FILTER, setProductPublished, submitProductChange } from '../../services/products';
import { ApiError, actorOf, notFound, parse } from '../http';
import { api } from '../router';
import { pageOf, paging, toApi } from '../shape';

const products = (db: Db) => db.collection<StoredDoc>('products');
const orders = (db: Db) => db.collection<StoredDoc>('orders');

// Live workshops in the past are no longer listed.
const listedNow = () => ({ ...LISTED_FILTER, $or: [{ category: 'resource' }, { format: { $ne: 'live' } }, { date: { $gte: todayKey() } }] });

async function sellerNames(db: Db, ids: string[]) {
  const rows = await db.collection<StoredDoc>('users').find({ _id: { $in: ids } }, { projection: { name: 1, title: 1 } }).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, { id: r._id, name: r.name, title: r.title }]));
}

// Review details are between the seller and the admin team.
const REVIEW_FIELDS = ['reviewStatus', 'reviewNote', 'reviewedAt', 'reviewedBy', 'submittedAt'];
const clientView = (p: StoredDoc, seller: unknown, sold: number) => {
  const rest = Object.fromEntries(Object.entries(toApi(p)).filter(([k]) => !REVIEW_FIELDS.includes(k)));
  return { ...rest, seller, seatsLeft: p.seats ? Math.max(0, Number(p.seats) - sold) : null };
};

api.user('GET', '/products', async ({ db, url }) => {
  const category = url.searchParams.get('category');
  const filter = { ...listedNow(), ...(category ? { category } : {}) };
  const { limit } = paging(url);
  const rows = await products(db).find(filter as never).sort({ createdAt: -1 }).limit(limit).toArray();
  const [sellers, counts] = await Promise.all([
    sellerNames(db, rows.map((r) => String(r.sellerId))),
    orders(db).aggregate<{ _id: string; n: number }>([{ $match: { productId: { $in: rows.map((r) => r._id) } } }, { $group: { _id: '$productId', n: { $sum: 1 } } }]).toArray(),
  ]);
  const sold = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  return { items: rows.map((p) => clientView(p, sellers[String(p.sellerId)] ?? null, sold[p._id] ?? 0)) };
}, ['client', 'pro']);

api.user('GET', '/products/:id', async ({ db, user, params }) => {
  const p = await products(db).findOne({ _id: params.id });
  const listed = p && (await products(db).countDocuments({ _id: p._id, ...listedNow() } as never));
  if (!p || (!listed && p.sellerId !== user._id)) throw notFound('This product isn’t available.');
  const [sellers, sold, mine] = await Promise.all([
    sellerNames(db, [String(p.sellerId)]), orders(db).countDocuments({ productId: p._id }), orders(db).findOne({ productId: p._id, buyerId: user._id }),
  ]);
  return { product: clientView(p, sellers[String(p.sellerId)] ?? null, sold), purchased: !!mine, orderId: mine?._id ?? null };
}, ['client', 'pro']);

api.user('POST', '/products/:id/purchase', async ({ db, user, params }) => {
  const p = await products(db).findOne({ _id: params.id, ...listedNow() } as never);
  if (!p) throw notFound('This product isn’t available.');
  if (await orders(db).countDocuments({ productId: p._id, buyerId: user._id })) throw new ApiError(409, 'You already have this in My Purchases.');
  if (p.category === 'workshop' && p.format === 'live' && p.seats && (await orders(db).countDocuments({ productId: p._id })) >= Number(p.seats)) {
    throw new ApiError(409, 'This workshop is fully booked.');
  }
  const price = Number(p.price);
  const order = await repository(db, 'orders').create({
    productId: p._id, buyerId: user._id, sellerId: p.sellerId, price, payment: null,
    amountDue: price, amountReceived: 0, paymentStatus: price > 0 ? 'unpaid' : 'paid',
  }).catch(asServiceError);
  const workshop = p.category === 'workshop';
  await notify(db, String(p.sellerId), {
    title: workshop ? 'Workshop registration' : 'New order',
    body: `${user.name} ${workshop ? 'registered for' : 'bought'} ${p.title}${price ? ` ($${price})` : ''}.`, type: workshop ? 'workshop' : 'order', link: '/pro/marketplace',
  });
  return Response.json({ order, pay: paymentState(order) }, { status: 201 });
}, ['client']);

api.user('GET', '/me/purchases', async ({ db, user, url }) => {
  const page = await pageOf(db, 'orders', { buyerId: user._id }, url);
  const ids = page.items.map((o) => String(o.productId));
  const rows = await products(db).find({ _id: { $in: ids } }).toArray();
  const byId = Object.fromEntries(rows.map((r) => [r._id, { id: r._id, title: r.title, category: r.category, format: r.format, date: r.date, time: r.time, mode: r.mode }]));
  return { ...page, items: page.items.map((o) => ({ ...o, product: byId[String(o.productId)] ?? null, pay: paymentState(o as never) })) };
}, ['client']);

// ── Seller (therapist) ──────────────────────────────────────────────────────

const productBody = z.strictObject({
  category: z.enum(['workshop', 'resource']), title: z.string().trim().min(1, 'Required').max(150), subtitle: z.string().max(200).optional(),
  description: z.string().max(5000).default(''), price: z.number().min(0).max(10_000), resourceType: z.string().max(60).optional(),
  format: z.enum(['live', 'recorded']).optional(), duration: z.number().int().positive().max(1440).optional(), date: z.iso.date().optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), mode: z.enum(['online', 'in-person']).optional(), seats: z.number().int().min(0).max(10_000).optional(),
  location: z.string().max(200).optional(),
});

api.user('GET', '/pro/products/:id', async ({ db, user, params }) => {
  const p = await products(db).findOne({ _id: params.id, sellerId: user._id });
  if (!p) throw notFound();
  return { ...toApi(p), sold: await orders(db).countDocuments({ productId: p._id }) };
}, ['pro']);

api.user('GET', '/pro/products', async ({ db, user, url }) => {
  const page = await pageOf(db, 'products', { sellerId: user._id }, url);
  const ids = page.items.map((p) => p.id);
  const counts = await orders(db).aggregate<{ _id: string; n: number }>([{ $match: { productId: { $in: ids } } }, { $group: { _id: '$productId', n: { $sum: 1 } } }]).toArray();
  const sold = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  return { ...page, items: page.items.map((p) => ({ ...p, sold: sold[p.id] ?? 0 })) };
}, ['pro']);

// New products wait for an admin review before clients see them.
api.user('POST', '/pro/products', async ({ req, db, user }) => {
  if (!user.verified) throw new ApiError(403, 'Your account must be approved before you can sell.');
  const body = await parse(req, productBody);
  const p = await auditedCreate(db, actorOf(user), 'products', { ...body, sellerId: user._id, published: true, reviewStatus: 'pending', submittedAt: new Date().toISOString() }, 'product.submitted', 'title');
  return Response.json(p, { status: 201 });
}, ['pro']);

api.user('PATCH', '/pro/products/:id', async ({ req, db, user, params }) => {
  const body = await parse(req, productBody.partial());
  const p = await products(db).findOne({ _id: params.id, sellerId: user._id });
  if (!p) throw notFound();
  return submitProductChange(db, actorOf(user), p._id, body); // back to review
}, ['pro']);

api.user('PUT', '/pro/products/:id/published', async ({ req, db, user, params }) => {
  const body = await parse(req, z.strictObject({ published: z.boolean() }));
  const p = await products(db).findOne({ _id: params.id, sellerId: user._id });
  if (!p) throw notFound();
  return setProductPublished(db, actorOf(user), p._id, body.published);
}, ['pro']);

api.user('DELETE', '/pro/products/:id', async ({ db, user, params }) => {
  const p = await products(db).findOne({ _id: params.id, sellerId: user._id });
  if (!p) throw notFound();
  if (await orders(db).countDocuments({ productId: p._id })) throw new ApiError(409, 'People have bought this. Unpublish it instead.');
  await products(db).deleteOne({ _id: p._id });
  return { ok: true };
}, ['pro']);

api.user('GET', '/pro/sales', async ({ db, user, url }) => {
  const page = await pageOf(db, 'orders', { sellerId: user._id }, url);
  const items = page.items.map((o) => ({ ...o, buyerId: String(o.buyerId), productId: String(o.productId) }));
  const [buyers, prods] = await Promise.all([
    db.collection<StoredDoc>('users').find({ _id: { $in: items.map((o) => o.buyerId) } }, { projection: { name: 1 } }).toArray(),
    products(db).find({ _id: { $in: items.map((o) => o.productId) } }, { projection: { title: 1 } }).toArray(),
  ]);
  const name = Object.fromEntries(buyers.map((b) => [b._id, b.name]));
  const title = Object.fromEntries(prods.map((p) => [p._id, p.title]));
  return { ...page, items: items.map((o) => ({ ...o, buyerName: name[o.buyerId] ?? 'Deleted account', productTitle: title[o.productId] ?? null, pay: paymentState(o as never) })) };
}, ['pro']);

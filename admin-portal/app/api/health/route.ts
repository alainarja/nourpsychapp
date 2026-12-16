import { connection } from 'next/server';
import { getConnection } from '@/lib/db/client';
import type { StoredDoc } from '@/lib/db/mapping';
import { COLLECTIONS } from '@/lib/schemas';

// GET /api/health — database mode and record counts per collection.
export async function GET() {
  await connection(); // always run at request time, never prerendered
  try {
    const { db, mode } = await getConnection();
    const counts = Object.fromEntries(
      await Promise.all(COLLECTIONS.map(async (name) => [name, await db.collection(name).estimatedDocumentCount()] as const)),
    );
    const seed = await db.collection<StoredDoc>('_meta').findOne({ _id: 'seed' });
    return Response.json({ ok: true, db: { mode, name: db.databaseName, seededAt: seed?.seededAt ?? null }, counts });
  } catch (err) {
    console.error('[health]', err);
    return Response.json({ ok: false, error: 'Database unavailable' }, { status: 503 });
  }
}

import { connection } from 'next/server';
import { getConnection } from '@/lib/db/client';
import { seedDatabase } from '@/lib/db/seed';

// POST /api/dev/reset — wipe the local database and reload the demo data (`npm run db:reset`).
// Only for the local in-memory database in development; never touches a real MONGODB_URI.
export async function POST() {
  await connection();
  const { db, mode } = await getConnection();
  if (process.env.NODE_ENV === 'production' || mode === 'uri') {
    return Response.json({ ok: false, error: 'Reset is only available for the local development database.' }, { status: 403 });
  }
  const counts = await seedDatabase(db);
  return Response.json({ ok: true, counts });
}

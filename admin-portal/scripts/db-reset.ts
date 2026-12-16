// npm run db:reset
//   MONGODB_URI set   -> wipes that database and loads the demo data (asks you to pass --yes).
//   MONGODB_URI unset -> asks the running dev server to reset its in-memory database.
import { MongoClient } from 'mongodb';
import { ensureIndexes } from '../lib/db/indexes';
import { seedDatabase } from '../lib/db/seed';

async function main() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    const base = process.env.DEV_URL ?? 'http://localhost:3000';
    const res = await fetch(`${base}/api/dev/reset`, { method: 'POST' }).catch(() => null);
    if (!res) throw new Error(`Could not reach the dev server at ${base}. Start it with "npm run dev" first.`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? `Reset failed (${res.status})`);
    console.log('Local database reset:', body.counts);
    return;
  }

  if (!process.argv.includes('--yes')) {
    throw new Error('This erases every collection in the database at MONGODB_URI. Re-run with --yes to confirm.');
  }
  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(process.env.MONGODB_DB ?? 'shiftandthrive');
    await ensureIndexes(db);
    console.log(`Seeded ${db.databaseName}:`, await seedDatabase(db));
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

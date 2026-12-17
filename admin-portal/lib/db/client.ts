// MongoDB connection with a local fallback.
//
//   MONGODB_URI set  -> connect to it (Atlas, or a local `mongod`/Docker). Never auto-seeded.
//   MONGODB_URI unset -> start an in-memory MongoDB (mongodb-memory-server: a real mongod binary)
//                        and load the app's demo data into it on first start.
//   DB_PERSIST=1      -> the in-memory server keeps its files in .data/mongo, so edits survive restarts.
//
// The connection is cached on globalThis so Next.js hot reloads reuse it.
//
// Demo mode: the live data stays in MONGODB_DB; demo data lives in a separate database
// (`<MONGODB_DB>_demo`) on the same server. A switch in the live database (`_meta` → `mode`) decides
// which one getDb() returns, so the portal and the app API follow it. Admin sign-in and sessions
// always use the live database (getLiveDb), so admins stay signed in and demo accounts never get in.
import 'server-only';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { MongoClient, type Db } from 'mongodb';
import { DEMO_DB_NAME } from './demo';
import { ensureIndexes } from './indexes';
import type { StoredDoc } from './mapping';
import { ensureDefaultContent, seedDatabase } from './seed';

export type DbMode = 'uri' | 'memory' | 'memory-persistent';

type Connection = { client: MongoClient; db: Db; mode: DbMode; stop: () => Promise<void> };

const DB_NAME = process.env.MONGODB_DB ?? 'shiftandthrive';
const MODE_TTL_MS = 5_000; // other server instances pick up a switch within a few seconds

const globalForDb = globalThis as unknown as {
  __stDb?: Promise<Connection>;
  __stDemoDb?: Promise<Db>;
  __stMode?: { demo: boolean; at: number };
};

async function connect(): Promise<Connection> {
  const uri = process.env.MONGODB_URI;
  if (uri) {
    const client = await new MongoClient(uri).connect();
    const db = client.db(DB_NAME);
    await ensureIndexes(db);
    const added = await ensureDefaultContent(db);
    if (added.length) console.log(`[db] default content added: ${added.join(', ')}`);
    return { client, db, mode: 'uri', stop: () => client.close() };
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('MONGODB_URI is not set. The in-memory database is for development only.');
  }

  // Imported lazily so production bundles never load it.
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const persist = process.env.DB_PERSIST === '1';
  const dbPath = path.resolve(process.cwd(), '.data', 'mongo');
  if (persist) await mkdir(dbPath, { recursive: true });

  const server = await MongoMemoryServer.create(persist ? { instance: { dbPath, storageEngine: 'wiredTiger' } } : {});
  const client = await new MongoClient(server.getUri()).connect();
  const db = client.db(DB_NAME);
  await ensureIndexes(db);

  // Seed on first start (a persisted database keeps its data between restarts).
  const seeded = await db.collection<StoredDoc>('_meta').findOne({ _id: 'seed' });
  if (!seeded) {
    const counts = await seedDatabase(db);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    console.log(`[db] in-memory MongoDB seeded with ${total} demo records`);
  } else {
    await ensureDefaultContent(db); // a database persisted before Phase 3 gets the new content
  }

  return {
    client,
    db,
    mode: persist ? 'memory-persistent' : 'memory',
    stop: async () => {
      await client.close();
      await server.stop();
    },
  };
}

export function getConnection() {
  globalForDb.__stDb ??= connect().catch((err) => {
    globalForDb.__stDb = undefined; // allow a retry on the next request
    throw err;
  });
  return globalForDb.__stDb;
}

// The live database, whatever the mode. Use for admin sign-in, sessions and the mode switch.
export async function getLiveDb() {
  return (await getConnection()).db;
}

type ModeDoc = { _id: string; demo?: boolean; changedAt?: string; changedBy?: string };

export async function isDemoMode() {
  const cached = globalForDb.__stMode;
  if (cached && Date.now() - cached.at < MODE_TTL_MS) return cached.demo;
  const doc = await (await getLiveDb()).collection<ModeDoc>('_meta').findOne({ _id: 'mode' });
  const demo = doc?.demo === true;
  globalForDb.__stMode = { demo, at: Date.now() };
  return demo;
}

// The demo database, filled with the demo data the first time it is used.
function getDemoDb() {
  globalForDb.__stDemoDb ??= (async () => {
    const { client } = await getConnection();
    const db = client.db(DEMO_DB_NAME);
    await ensureIndexes(db);
    if (!(await db.collection<StoredDoc>('_meta').findOne({ _id: 'seed' }))) {
      const counts = await seedDatabase(db);
      console.log(`[db] demo database filled with ${Object.values(counts).reduce((a, b) => a + b, 0)} records`);
    } else {
      await ensureDefaultContent(db);
    }
    return db;
  })().catch((err) => {
    globalForDb.__stDemoDb = undefined;
    throw err;
  });
  return globalForDb.__stDemoDb;
}

// The database for this request: demo data while demo mode is on, otherwise the live data.
export async function getDb() {
  return (await isDemoMode()) ? getDemoDb() : getLiveDb();
}

export async function getModeInfo() {
  const doc = await (await getLiveDb()).collection<ModeDoc>('_meta').findOne({ _id: 'mode' });
  return { demo: doc?.demo === true, changedAt: doc?.changedAt ?? null, changedBy: doc?.changedBy ?? null };
}

export async function setDemoMode(demo: boolean, changedBy: string) {
  if (demo) await getDemoDb(); // make sure the demo data exists before anyone is switched to it
  await (await getLiveDb())
    .collection<ModeDoc>('_meta')
    .updateOne({ _id: 'mode' }, { $set: { demo, changedAt: new Date().toISOString(), changedBy } }, { upsert: true });
  globalForDb.__stMode = { demo, at: Date.now() };
}

// Reloads the demo data (dates are relative to today, so this also refreshes upcoming sessions).
export async function resetDemoData() {
  return seedDatabase(await getDemoDb());
}

// MongoDB connection with a local fallback.
//
//   MONGODB_URI set  -> connect to it (Atlas, or a local `mongod`/Docker). Never auto-seeded.
//   MONGODB_URI unset -> start an in-memory MongoDB (mongodb-memory-server: a real mongod binary)
//                        and load the app's demo data into it on first start.
//   DB_PERSIST=1      -> the in-memory server keeps its files in .data/mongo, so edits survive restarts.
//
// The connection is cached on globalThis so Next.js hot reloads reuse it.
import 'server-only';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { MongoClient, type Db } from 'mongodb';
import { ensureIndexes } from './indexes';
import type { StoredDoc } from './mapping';
import { ensureDefaultContent, seedDatabase } from './seed';

export type DbMode = 'uri' | 'memory' | 'memory-persistent';

type Connection = { client: MongoClient; db: Db; mode: DbMode; stop: () => Promise<void> };

const DB_NAME = process.env.MONGODB_DB ?? 'shiftandthrive';

const globalForDb = globalThis as unknown as { __stDb?: Promise<Connection> };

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

export async function getDb() {
  return (await getConnection()).db;
}

// npm run admin:create -- --email you@example.com --name "Your Name" [--reset]
//
// Creates a portal admin in the live database at MONGODB_URI (read from .env.local) and prints a
// strong random password once (or uses ADMIN_PASSWORD from the environment, without printing it).
// With --reset, gives an existing admin a new password instead.
// Also prepares a fresh database: indexes and the default app content (consents, settings …).
import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { recordAudit } from '../lib/audit';
import { ensureIndexes } from '../lib/db/indexes';
import { toMongo, type StoredDoc } from '../lib/db/mapping';
import { newId } from '../lib/db/repository';
import { ensureDefaultContent } from '../lib/db/seed';
import { hashPassword } from '../lib/password';
import { adminSchema } from '../lib/schemas';

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set. Put it in .env.local (see .env.example).');
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim();
  const reset = process.argv.includes('--reset');
  if (!email || (!name && !reset)) throw new Error('Usage: npm run admin:create -- --email you@example.com --name "Your Name" [--reset]');

  const chosen = process.env.ADMIN_PASSWORD;
  if (chosen !== undefined && chosen.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters.');
  const password = chosen ?? randomBytes(18).toString('base64url'); // 24 characters
  const shown = chosen ? '(the password you chose)' : password;
  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(process.env.MONGODB_DB ?? 'shiftandthrive');
    await ensureIndexes(db);
    const added = await ensureDefaultContent(db);
    if (added.length) console.log(`Default content added: ${added.join(', ')}`);

    const users = db.collection<StoredDoc>('users');
    const existing = await users.findOne({ email });
    const now = new Date().toISOString();

    if (existing) {
      if (existing.role !== 'admin') throw new Error(`${email} belongs to a ${existing.role} account, not an admin.`);
      if (!reset) throw new Error(`${email} is already an admin. Add --reset to give it a new password.`);
      await users.updateOne({ _id: existing._id }, { $set: { password: await hashPassword(password), updatedAt: now } });
      await db.collection('adminSessions').deleteMany({ userId: existing._id }); // sign out everywhere
      await recordAudit(db, { action: 'update', event: 'admin.password_reset', actorId: null, actorName: 'create-admin script', collection: 'users', recordId: existing._id, summary: String(existing.name) });
      console.log(`\nNew password for ${email}:\n\n  ${shown}\n`);
    } else {
      const admin = adminSchema.parse({
        id: newId(),
        role: 'admin',
        name,
        email,
        password: await hashPassword(password),
        emailVerified: true,
        consentedAt: null,
        createdAt: now,
      });
      await users.insertOne(toMongo(admin as Record<string, unknown> & { id: string }));
      await recordAudit(db, { action: 'create', event: 'admin.created', actorId: null, actorName: 'create-admin script', collection: 'users', recordId: admin.id, summary: admin.name });
      console.log(`\nAdmin created in ${db.databaseName}: ${admin.name} <${email}>\nPassword (shown once, store it in a password manager):\n\n  ${shown}\n`);
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

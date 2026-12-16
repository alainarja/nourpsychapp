// Admin credential check, independent of Next.js so it can be unit-tested.
import type { Db } from 'mongodb';
import { auditCollection, recordAudit } from '../audit';
import type { StoredDoc } from '../db/mapping';
import { verifyPassword } from '../password';

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;

export type AdminUser = { id: string; name: string; email: string };

export type SignInResult =
  | { ok: true; admin: AdminUser }
  | { ok: false; error: string };

const GENERIC_ERROR = 'Incorrect email or password.';

// Checks an admin's email + password. Every attempt is written to the audit log; too many
// failures for one email within LOCKOUT_MINUTES block further attempts for that email.
export async function authenticateAdmin(db: Db, emailInput: string, password: string, meta: Record<string, unknown> = {}): Promise<SignInResult> {
  const email = emailInput.trim().toLowerCase();
  if (!email || !password) return { ok: false, error: 'Enter your email and password.' };

  const since = new Date(Date.now() - LOCKOUT_MINUTES * 60_000).toISOString();
  const recentFailures = await auditCollection(db).countDocuments({ action: 'sign_in_failed', 'meta.email': email, at: { $gte: since } });
  if (recentFailures >= MAX_FAILED_ATTEMPTS) {
    return { ok: false, error: `Too many failed attempts. Try again in ${LOCKOUT_MINUTES} minutes.` };
  }

  const user = await db.collection<StoredDoc>('users').findOne({ email });
  // Verify even when the user doesn't exist so response time doesn't reveal which emails are registered.
  const passwordOk = await verifyPassword((user?.password as string | null) ?? null, password);
  const allowed = !!user && passwordOk && user.role === 'admin' && !user.suspended;

  if (!allowed) {
    const reason = !user || !passwordOk ? 'bad_credentials' : user.role !== 'admin' ? 'not_admin' : 'suspended';
    await recordAudit(db, { action: 'sign_in_failed', actorId: user?._id ?? null, actorName: null, meta: { ...meta, email, reason } });
    if (reason === 'suspended') return { ok: false, error: 'This account is suspended.' };
    return { ok: false, error: GENERIC_ERROR }; // same message for wrong password and non-admin accounts
  }

  const admin = { id: user._id, name: String(user.name), email };
  await recordAudit(db, { action: 'sign_in', actorId: admin.id, actorName: admin.name, meta });
  return { ok: true, admin };
}

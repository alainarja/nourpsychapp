// Outgoing email through Resend (https://resend.com/docs/api-reference/emails/send-email).
// Without RESEND_API_KEY (local development) nothing leaves the machine: the email is stored in the
// emailLog collection with its body and shown on the portal's Emails page.
// In production only metadata is logged, never the body (it can contain setup codes).
import type { Db } from 'mongodb';
import { isDemoDb } from '../db/demo';
import { newId } from '../db/repository';

export type Email = { to: string; subject: string; text: string; html: string; tag: string; replyTo?: string };
export type EmailResult = { status: 'sent' | 'logged' | 'failed'; id: string; error?: string };

export type EmailLogEntry = {
  _id: string;
  at: Date;
  to: string;
  subject: string;
  tag: string; // template name, e.g. "setup_code"
  status: EmailResult['status'];
  providerId?: string;
  error?: string;
  text?: string; // development only
  html?: string; // development only
};

export const emailLog = (db: Db) => db.collection<EmailLogEntry>('emailLog');

export const emailMode = () => (process.env.RESEND_API_KEY ? 'resend' : 'outbox');

export async function sendEmail(db: Db, email: Email): Promise<EmailResult> {
  const id = newId();
  const base = { _id: id, at: new Date(), to: email.to, subject: email.subject, tag: email.tag };
  const key = process.env.RESEND_API_KEY;

  // Demo data has made-up addresses: keep its emails on the portal's Emails page.
  if (isDemoDb(db)) {
    await emailLog(db).insertOne({ ...base, status: 'logged', text: email.text, html: email.html });
    return { status: 'logged', id };
  }

  if (!key) {
    if (process.env.NODE_ENV === 'production') {
      await emailLog(db).insertOne({ ...base, status: 'failed', error: 'RESEND_API_KEY is not set' });
      console.error('[email] RESEND_API_KEY is not set; email not sent:', email.tag);
      return { status: 'failed', id, error: 'Email is not configured.' };
    }
    await emailLog(db).insertOne({ ...base, status: 'logged', text: email.text, html: email.html });
    console.log(`[email] (dev outbox) ${email.tag} -> ${email.to}: ${email.subject}`);
    return { status: 'logged', id };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM ?? 'Shift & Thrive <no-reply@shiftandthrive.app>',
        to: [email.to],
        subject: email.subject,
        text: email.text,
        html: email.html,
        ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        tags: [{ name: 'type', value: email.tag }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(body.message ?? `Resend answered ${res.status}`);
    await emailLog(db).insertOne({ ...base, status: 'sent', providerId: body.id });
    return { status: 'sent', id };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await emailLog(db).insertOne({ ...base, status: 'failed', error });
    console.error('[email] send failed:', email.tag, error);
    return { status: 'failed', id, error };
  }
}

// Emails to a user, looked up by id. Failures never undo the action that triggered them: the
// result is logged (Emails page) and returned so the portal can say whether the email went out.
import type { Db } from 'mongodb';
import { sendEmail, type Email, type EmailResult } from '../email/send';
import { getUser } from './common';

export type Delivery = EmailResult['status'];

export async function emailUser(db: Db, userId: string, build: (u: { email: string; name: string; role: string }) => Email): Promise<Delivery> {
  const user = await getUser(db, userId);
  if (!user?.email) return 'failed';
  const email = build({ email: String(user.email), name: String(user.name ?? '').split(' ')[0] || 'there', role: String(user.role) });
  return (await sendEmail(db, email)).status;
}

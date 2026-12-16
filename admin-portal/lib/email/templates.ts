// Email texts. Each returns plain text and simple branded HTML (inline styles: email clients ignore <style>).
import type { Email } from './send';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function layout(title: string, paragraphs: string[], highlight?: string) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#1f2a37">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const box = highlight
    ? `<p style="margin:6px 0 18px;padding:14px 18px;background:#f4ece2;border-radius:10px;font:600 26px/1.2 ui-monospace,Menlo,monospace;letter-spacing:4px;color:#0E3F6E">${esc(highlight)}</p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#faf7f2;padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;border:1px solid #eadfd2"><tr><td style="padding:28px">
<p style="margin:0 0 18px;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#C2A17E">Shift &amp; Thrive</p>
<h1 style="margin:0 0 16px;font-size:20px;color:#0E3F6E">${esc(title)}</h1>${box}${body}
<p style="margin:22px 0 0;font-size:12px;color:#7b8794">Shift &amp; Thrive is not an emergency service. If you are in danger, call your local emergency number.</p>
</td></tr></table></body></html>`;
}

const make = (tag: string, to: string, subject: string, title: string, paragraphs: string[], highlight?: string): Email => ({
  tag, to, subject,
  text: [title, highlight, ...paragraphs].filter(Boolean).join('\n\n'),
  html: layout(title, paragraphs, highlight),
});

const date = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export const emails = {
  setupCode: (to: string, name: string, code: string, expiresAt: Date, role: string) =>
    make('setup_code', to, 'Your Shift & Thrive account is ready', `Welcome, ${name}`, [
      role === 'pro'
        ? 'Your therapist account on Shift & Thrive has been created and approved.'
        : role === 'org' ? 'Your organization’s Shift & Thrive account has been created.' : 'You can now choose a new password for your Shift & Thrive account.',
      `Open the Shift & Thrive app, tap “Have a setup code?” on the sign-in screen, and enter your email (${to}) with the code above to choose your password.`,
      `The code works once and expires on ${date(expiresAt)}. If you didn’t expect this email, you can ignore it.`,
    ], code),

  therapistApproved: (to: string, name: string) =>
    make('therapist_approved', to, 'You’re approved on Shift & Thrive', `You’re approved, ${name}`, [
      'Your profile is now visible to clients, and they can book sessions with you.',
      'Keep your availability up to date in the app so clients see the right times.',
    ]),

  therapistRejected: (to: string, name: string, reason: string, revoked: boolean) =>
    make('therapist_rejected', to, revoked ? 'Your Shift & Thrive approval was withdrawn' : 'Your Shift & Thrive application needs changes', revoked ? 'Your approval was withdrawn' : 'Your application needs changes', [
      `Hi ${name},`,
      `Our team’s note: ${reason}`,
      'You can update your details and documents in the app, then submit again.',
    ]),

  productApproved: (to: string, name: string, title: string) =>
    make('product_approved', to, `“${title}” is live`, 'Your product is approved', [`Hi ${name},`, `“${title}” passed review and is now listed in the marketplace.`]),

  productRejected: (to: string, name: string, title: string, reason: string) =>
    make('product_rejected', to, `“${title}” needs changes`, 'Your product needs changes', [`Hi ${name},`, `“${title}” wasn’t approved for the marketplace yet.`, `Reviewer’s note: ${reason}`, 'Edit it in the app and it will be reviewed again.']),

  accountSuspended: (to: string, name: string, reason: string) =>
    make('account_suspended', to, 'Your Shift & Thrive account is suspended', 'Your account is suspended', [`Hi ${name},`, reason || 'Contact support if you think this is a mistake.']),

  accountRestored: (to: string, name: string) =>
    make('account_restored', to, 'Your Shift & Thrive account is active again', 'Welcome back', [`Hi ${name},`, 'Your account has been restored. You can use Shift & Thrive again.']),

  // Used by later phases (bookings, refunds, broadcasts).
  generic: (tag: string, to: string, subject: string, title: string, paragraphs: string[]) => make(tag, to, subject, title, paragraphs),
};

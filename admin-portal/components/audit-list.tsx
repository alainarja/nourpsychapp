import Link from 'next/link';
import { COLLECTION_CONFIG } from '@/lib/admin/collections';
import type { AuditEntry } from '@/lib/audit';
import { isCollection } from '@/lib/schemas';
import { Badge, dateTime, EmptyState } from './ui';

const ACTION_LABEL: Record<AuditEntry['action'], { label: string; tone: 'ok' | 'bad' | 'warn' | 'navy' | 'neutral' }> = {
  create: { label: 'Created', tone: 'ok' },
  update: { label: 'Updated', tone: 'navy' },
  delete: { label: 'Deleted', tone: 'bad' },
  sign_in: { label: 'Signed in', tone: 'neutral' },
  sign_in_failed: { label: 'Failed sign-in', tone: 'warn' },
  sign_out: { label: 'Signed out', tone: 'neutral' },
  setup_code_failed: { label: 'Wrong setup code', tone: 'warn' },
  app_sign_in_failed: { label: 'App sign-in failed', tone: 'warn' },
};

// Domain events get their own label; anything unlisted falls back to the CRUD verb.
const EVENT_LABEL: Record<string, { label: string; tone: 'ok' | 'bad' | 'warn' | 'navy' | 'neutral' }> = {
  'therapist.created': { label: 'Therapist added', tone: 'ok' },
  'therapist.approved': { label: 'Approved', tone: 'ok' },
  'therapist.rejected': { label: 'Rejected', tone: 'bad' },
  'therapist.approval_revoked': { label: 'Approval revoked', tone: 'bad' },
  'organization.created': { label: 'Organization added', tone: 'ok' },
  'account.suspended': { label: 'Suspended', tone: 'bad' },
  'account.restored': { label: 'Restored', tone: 'ok' },
  'account.deleted': { label: 'Account deleted', tone: 'bad' },
  'setup_code.issued': { label: 'Setup code issued', tone: 'neutral' },
  'setup_code.redeemed': { label: 'Password set', tone: 'ok' },
  'organization.member_added': { label: 'Member added', tone: 'ok' },
  'organization.member_removed': { label: 'Member removed', tone: 'bad' },
  'organization.provider_added': { label: 'Provider added', tone: 'navy' },
  'organization.provider_removed': { label: 'Provider removed', tone: 'navy' },
  'organization.member_deactivated': { label: 'Member deactivated', tone: 'warn' },
  'organization.member_reactivated': { label: 'Member reactivated', tone: 'ok' },
  'client.linked_to_organization': { label: 'Coverage started', tone: 'ok' },
  'client.unlinked_from_organization': { label: 'Coverage ended', tone: 'warn' },
  'consent.draft_created': { label: 'Draft started', tone: 'neutral' },
  'consent.draft_updated': { label: 'Draft edited', tone: 'neutral' },
  'consent.draft_discarded': { label: 'Draft discarded', tone: 'bad' },
  'consent.published': { label: 'Published', tone: 'ok' },
  'consent.retired': { label: 'Replaced', tone: 'neutral' },
  'settings.platform_updated': { label: 'Settings changed', tone: 'navy' },
  'settings.mirror_updated': { label: 'Mirror safety changed', tone: 'warn' },
  'settings.matching_updated': { label: 'Matching changed', tone: 'navy' },
  'product.published': { label: 'Listed', tone: 'ok' },
  'product.hidden': { label: 'Hidden', tone: 'warn' },
  'product.approved': { label: 'Approved', tone: 'ok' },
  'product.rejected': { label: 'Changes requested', tone: 'bad' },
  'product.unlisted': { label: 'Unlisted for changes', tone: 'bad' },
  'product.submitted': { label: 'Submitted for review', tone: 'warn' },
  'therapist.commission_changed': { label: 'Commission changed', tone: 'navy' },
  'appointment.cancelled': { label: 'Session cancelled', tone: 'bad' },
  'appointment.rescheduled': { label: 'Session moved', tone: 'navy' },
  'appointment.completed': { label: 'Session completed', tone: 'ok' },
  'refund.issued': { label: 'Refund', tone: 'bad' },
  'refund_request.approved': { label: 'Refund approved', tone: 'ok' },
  'refund_request.declined': { label: 'Refund declined', tone: 'bad' },
  'payout.created': { label: 'Payout created', tone: 'warn' },
  'payout.paid': { label: 'Payout paid', tone: 'ok' },
  'payout.failed': { label: 'Payout failed', tone: 'bad' },
  'review.hidden': { label: 'Review hidden', tone: 'bad' },
  'review.restored': { label: 'Review shown', tone: 'ok' },
  'review.reply_edited': { label: 'Reply edited', tone: 'navy' },
  'review.reply_removed': { label: 'Reply removed', tone: 'bad' },
  'report.resolved': { label: 'Report resolved', tone: 'ok' },
  'report.dismissed': { label: 'Report dismissed', tone: 'neutral' },
  'message.removed': { label: 'Message removed', tone: 'bad' },
  'broadcast.sent': { label: 'Broadcast sent', tone: 'navy' },
};

const show = (v: unknown) => {
  if (v === null || v === undefined || v === '') return '∅';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

function Target({ e }: { e: AuditEntry }) {
  if (!e.collection) return e.action === 'sign_in_failed' || e.action === 'setup_code_failed' || e.action === 'app_sign_in_failed' ? <span>{String(e.meta?.email ?? '')}</span> : null;
  const config = isCollection(e.collection) ? COLLECTION_CONFIG[e.collection] : null;
  const label = `${config?.singular ?? e.collection} ${e.summary ? `“${e.summary}”` : e.recordId}`;
  const linkable = config && !config.restricted && e.action !== 'delete';
  const href = e.collection === 'users' ? `/people/${e.recordId}` : config?.managedAt ? config.managedAt.href : `/data/${e.collection}/${e.recordId}`;
  return linkable ? (
    <Link href={href} className="text-navy hover:underline">{label}</Link>
  ) : (
    <span>{label}</span>
  );
}

export function AuditList({ entries, compact = false }: { entries: AuditEntry[]; compact?: boolean }) {
  if (!entries.length) return <EmptyState title="No activity yet" />;
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => {
        const a = (e.event && EVENT_LABEL[e.event]) || ACTION_LABEL[e.action] || { label: e.action, tone: 'neutral' as const };
        const changed = Object.entries(e.changes ?? {});
        return (
          <li key={e.id} className="px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Badge tone={a.tone}>{a.label}</Badge>
              <span className="min-w-0 text-ink"><Target e={e} /></span>
              <span className="ml-auto text-xs text-muted">{dateTime(e.at)}</span>
            </div>
            <div className="mt-1 text-xs text-muted">
              by {e.actorName ?? 'unknown'}
              {e.event === 'therapist.rejected' || e.event === 'therapist.approval_revoked' ? ` · “${show(e.changes?.verificationNote?.to)}”` : ''}
              {e.action === 'sign_in_failed' && e.meta?.reason ? ` · ${String(e.meta.reason).replace('_', ' ')}` : ''}
              {e.meta?.ip ? ` · ${String(e.meta.ip)}` : ''}
            </div>
            {!compact && e.action === 'update' && changed.length > 0 && (
              <ul className="mt-2 space-y-0.5 rounded-lg bg-page p-2 font-mono text-xs text-ink">
                {changed.map(([field, c]) => (
                  <li key={field} className="break-words">
                    <span className="text-muted">{field}:</span> {show(c.from)} → {show(c.to)}
                  </li>
                ))}
              </ul>
            )}
            {compact && e.action === 'update' && changed.length > 0 && (
              <div className="mt-0.5 truncate text-xs text-muted">changed {changed.map(([f]) => f).join(', ')}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

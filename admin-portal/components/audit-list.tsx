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
};

const show = (v: unknown) => {
  if (v === null || v === undefined || v === '') return '∅';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

function Target({ e }: { e: AuditEntry }) {
  if (!e.collection) return e.action === 'sign_in_failed' ? <span>{String(e.meta?.email ?? '')}</span> : null;
  const config = isCollection(e.collection) ? COLLECTION_CONFIG[e.collection] : null;
  const label = `${config?.singular ?? e.collection} ${e.summary ? `“${e.summary}”` : e.recordId}`;
  const linkable = config && !config.restricted && e.action !== 'delete';
  return linkable ? (
    <Link href={`/data/${e.collection}/${e.recordId}`} className="text-navy hover:underline">{label}</Link>
  ) : (
    <span>{label}</span>
  );
}

export function AuditList({ entries, compact = false }: { entries: AuditEntry[]; compact?: boolean }) {
  if (!entries.length) return <EmptyState title="No activity yet" />;
  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => {
        const a = ACTION_LABEL[e.action];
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

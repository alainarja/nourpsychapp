// Server components shared by the People pages.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { newSetupCode, removeAccount, restore, suspend } from '@/app/actions/people';
import { AuditList } from './audit-list';
import { ActionButton, ReasonAction, SetupCodeControl } from './people-forms';
import { DeleteButton } from './record-form';
import { Badge, Button, Card, cx, dateTime } from './ui';
import { auditEntries } from '@/lib/admin/data';
import { VERIFICATION_LABELS } from '@/lib/people/options';

export type Search = Record<string, string | string[] | undefined>;
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export function SearchBox({ action, q, placeholder, hidden = {} }: { action: string; q: string; placeholder: string; hidden?: Record<string, string> }) {
  return (
    <form action={action} className="flex gap-2">
      {Object.entries(hidden).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <label htmlFor="q" className="sr-only">Search</label>
      <input id="q" name="q" defaultValue={q} placeholder={placeholder} className="w-full min-w-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy-soft sm:w-72" />
      <Button type="submit" variant="secondary">Search</Button>
    </form>
  );
}

export function Pager({ page, total, pageSize, href }: { page: number; total: number; pageSize: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  const link = 'rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-sand';
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm text-muted">
      <span>Page {page} of {pages} · {total} total</span>
      <div className="flex gap-2">
        {page > 1 && <Link className={link} href={href(page - 1)}>Previous</Link>}
        {page < pages && <Link className={link} href={href(page + 1)}>Next</Link>}
      </div>
    </div>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-page text-xs uppercase tracking-wide text-muted">
          <tr>{head.map((h) => <th key={h} className="px-4 py-2.5 font-medium whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function NameCell({ href, name, email }: { href: string; name: string; email: string }) {
  return (
    <td className="px-4 py-3">
      <Link href={href} className="font-medium text-ink hover:text-navy hover:underline">{name}</Link>
      <div className="text-xs text-muted">{email}</div>
    </td>
  );
}

export function VerificationBadge({ status }: { status: unknown }) {
  const s = String(status ?? 'not_submitted');
  const tone = s === 'approved' ? 'ok' : s === 'rejected' ? 'bad' : s === 'pending' ? 'warn' : 'neutral';
  return <Badge tone={tone}>{VERIFICATION_LABELS[s] ?? s}</Badge>;
}

export function AccountBadges({ person }: { person: Record<string, unknown> }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {person.suspended === true && <Badge tone="bad">Suspended</Badge>}
      {!person.hasPassword && <Badge tone="warn">No password yet</Badge>}
    </span>
  );
}

export function Tabs({ items }: { items: { href: string; label: string; count?: number; active: boolean }[] }) {
  return (
    <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-line" aria-label="Filter">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? 'page' : undefined}
          className={cx('-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap', t.active ? 'border-navy font-medium text-navy' : 'border-transparent text-muted hover:text-ink')}
        >
          {t.label}
          {t.count !== undefined && <span className={cx('ml-1.5 rounded-full px-1.5 text-xs', t.active ? 'bg-navy-soft' : 'bg-sand')}>{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function Stats({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg bg-page px-3 py-2">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Sign-in access, suspend / restore and delete — the same for every role.
export function AccountCard({ person, setup, label }: { person: Record<string, unknown> & { id: string }; setup: { expiresAt: Date } | null; label: string }) {
  const id = person.id;
  return (
    <Card className="space-y-5 p-4">
      <div>
        <h2 className="mb-2 font-semibold text-ink">Sign-in</h2>
        <SetupCodeControl action={newSetupCode.bind(null, id)} pendingUntil={setup ? setup.expiresAt.toISOString() : null} hasPassword={!!person.hasPassword} />
      </div>
      <div className="border-t border-line pt-4">
        <h2 className="mb-2 font-semibold text-ink">Access</h2>
        {person.suspended ? (
          <div className="space-y-2 text-sm">
            <p className="text-muted">Suspended {dateTime(person.suspendedAt)}. They can&apos;t use the app.</p>
            <ActionButton action={restore.bind(null, id)} variant="primary">Restore access</ActionButton>
          </div>
        ) : (
          <ReasonAction
            action={suspend.bind(null, id)}
            label="Suspend account"
            title="Message to the user (optional)"
            placeholder="Contact support if you think this is a mistake."
            submitLabel="Suspend"
          />
        )}
      </div>
      <div className="border-t border-line pt-4">
        <h2 className="mb-1 font-semibold text-ink">Delete</h2>
        <p className="mb-2 text-xs text-muted">Removes the account and everything it owns (sessions, messages, notes, reviews, orders…). Blocked while sessions are still upcoming.</p>
        <DeleteButton action={removeAccount.bind(null, id)} label={label} />
      </div>
    </Card>
  );
}

export async function HistoryCard({ collection, recordId }: { collection: string; recordId: string }) {
  const history = await auditEntries({ collection, recordId, pageSize: 15 });
  return (
    <Card>
      <h2 className="border-b border-line px-4 py-3 font-semibold text-ink">History</h2>
      <AuditList entries={history.items} />
    </Card>
  );
}

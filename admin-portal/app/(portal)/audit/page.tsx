import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuditList } from '@/components/audit-list';
import { Button, Card, LinkButton, PageHeader, Skeleton } from '@/components/ui';
import { auditEntries } from '@/lib/admin/data';
import type { AuditAction } from '@/lib/audit';

export const metadata: Metadata = { title: 'Audit log' };

const ACTIONS: { value: AuditAction; label: string }[] = [
  { value: 'create', label: 'Created' },
  { value: 'update', label: 'Updated' },
  { value: 'delete', label: 'Deleted' },
  { value: 'sign_in', label: 'Signed in' },
  { value: 'sign_in_failed', label: 'Failed sign-in' },
  { value: 'sign_out', label: 'Signed out' },
];

export default function AuditPage({ searchParams }: PageProps<'/audit'>) {
  return (
    <>
      <PageHeader title="Audit log" description="Every change made in the portal and every sign-in attempt. Entries can't be edited or deleted." />
      <Suspense fallback={<Skeleton className="h-[32rem]" />}>
        <Audit searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Audit({ searchParams }: { searchParams: PageProps<'/audit'>['searchParams'] }) {
  const sp = await searchParams;
  const action = ACTIONS.find((a) => a.value === sp.action)?.value;
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await auditEntries({ action, page, pageSize: 30 });
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const link = (p: number) => `/audit?${new URLSearchParams({ ...(action ? { action } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <>
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/audit">
        <label className="flex flex-col text-xs font-medium text-muted">
          Action
          <select name="action" defaultValue={action ?? ''} className="mt-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink">
            <option value="">All</option>
            {ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </label>
        <Button type="submit" variant="secondary">Apply</Button>
      </form>
      <Card>
        <AuditList entries={data.items} />
      </Card>
      <div className="mt-4 flex items-center justify-between text-sm text-muted">
        <span>{data.total} entr{data.total === 1 ? 'y' : 'ies'}{pages > 1 && ` · page ${page} of ${pages}`}</span>
        {pages > 1 && (
          <div className="flex gap-2">
            {page > 1 ? <LinkButton variant="secondary" href={link(page - 1)}>Newer</LinkButton> : <Button variant="secondary" disabled>Newer</Button>}
            {page < pages ? <LinkButton variant="secondary" href={link(page + 1)}>Older</LinkButton> : <Button variant="secondary" disabled>Older</Button>}
          </div>
        )}
      </div>
    </>
  );
}

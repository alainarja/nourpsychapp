import { Suspense } from 'react';
import { AccountBadges, NameCell, one, Pager, SearchBox, Table, Tabs, VerificationBadge, type Search } from '@/components/people-ui';
import { Card, EmptyState, LinkButton, Notice, PageHeader, Skeleton, money, shortDate } from '@/components/ui';
import { listTherapists } from '@/lib/admin/people';

export const metadata = { title: 'Therapists' };

export default function TherapistsPage({ searchParams }: PageProps<'/therapists'>) {
  return (
    <>
      <PageHeader
        title="Therapists"
        description="Approve sign-ups from the app, or add therapists yourself. Only approved therapists are shown to clients."
        actions={<LinkButton href="/therapists/new">Add therapist</LinkButton>}
      />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <TherapistList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const TABS = [
  { status: 'pending', label: 'Waiting for approval' },
  { status: 'approved', label: 'Approved' },
  { status: 'rejected', label: 'Rejected' },
  { status: 'not_submitted', label: 'Not submitted' },
  { status: '', label: 'All' },
];

async function TherapistList({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = one(sp.q);
  const requested = one(sp.status);
  const page = Math.max(1, Number(one(sp.page)) || 1);
  // Without a choice, open the approval queue when something is waiting.
  const first = await listTherapists({ status: requested || 'pending', q, page: 1 });
  const status = requested || (first.counts.pending ? 'pending' : 'all');
  const data = status === 'pending' && page === 1 ? first : await listTherapists({ status, q, page });
  const total = Object.values(data.counts).reduce((a, b) => a + b, 0);

  const href = (changes: Record<string, string | number>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | number> = { status, q, page, ...changes };
    for (const [k, v] of Object.entries(merged)) if (v && !(k === 'page' && v === 1)) p.set(k, String(v));
    const s = p.toString();
    return `/therapists${s ? `?${s}` : ''}`;
  };

  return (
    <>
      {sp.deleted && <div className="mb-4"><Notice tone="ok">Account deleted.</Notice></div>}
      <Tabs items={TABS.map((t) => ({
        href: href({ status: t.status || 'all', page: 1 }),
        label: t.label,
        count: t.status ? (data.counts[t.status] ?? 0) : total,
        active: (t.status || 'all') === status,
      }))} />
      <Card>
        <div className="border-b border-line p-3">
          <SearchBox action="/therapists" q={q} placeholder="Search name or email" hidden={{ status }} />
        </div>
        {data.items.length === 0 ? (
          <EmptyState title={q ? 'No therapists match your search' : status === 'pending' ? 'Nobody is waiting for approval' : 'No therapists here'} />
        ) : (
          <Table head={['Therapist', 'Type', 'Status', status === 'pending' ? 'Submitted' : 'Joined', 'Price', '']}>
            {data.items.map((t) => (
              <tr key={t.id} className="hover:bg-page">
                <NameCell href={`/therapists/${t.id}`} name={t.name} email={t.email} />
                <td className="px-4 py-3 capitalize text-ink">{String(t.proType ?? '—')}</td>
                <td className="px-4 py-3"><VerificationBadge status={t.verificationStatus} /></td>
                <td className="px-4 py-3 whitespace-nowrap text-muted">{shortDate(status === 'pending' ? (t.verificationSubmittedAt ?? t.createdAt) : t.createdAt)}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{money(t.price)}</td>
                <td className="px-4 py-3"><AccountBadges person={t} /></td>
              </tr>
            ))}
          </Table>
        )}
        <Pager page={data.page} total={data.total} pageSize={data.pageSize} href={(p) => href({ page: p })} />
      </Card>
    </>
  );
}

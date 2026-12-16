import { Suspense } from 'react';
import { AccountBadges, NameCell, one, SearchBox, Table, type Search } from '@/components/people-ui';
import { Card, EmptyState, LinkButton, Notice, PageHeader, Skeleton } from '@/components/ui';
import { listOrganizations } from '@/lib/admin/people';
import { PLANS } from '@/lib/people/options';

export const metadata = { title: 'Organizations' };

export default function OrganizationsPage({ searchParams }: PageProps<'/organizations'>) {
  return (
    <>
      <PageHeader
        title="Organizations"
        description="Employers that cover sessions for their staff."
        actions={<LinkButton href="/organizations/new">Add organization</LinkButton>}
      />
      <Suspense fallback={<Skeleton className="h-72" />}>
        <OrgList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function OrgList({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = one(sp.q);
  const orgs = await listOrganizations({ q });
  return (
    <>
      {sp.deleted && <div className="mb-4"><Notice tone="ok">Organization deleted.</Notice></div>}
      <Card>
        <div className="border-b border-line p-3"><SearchBox action="/organizations" q={q} placeholder="Search name or email" /></div>
        {orgs.length === 0 ? (
          <EmptyState title={q ? 'No organizations match your search' : 'No organizations yet'} />
        ) : (
          <Table head={['Organization', 'Plan', 'Seats used', 'Sessions used', 'Providers', '']}>
            {orgs.map((o) => (
              <tr key={o.id} className="hover:bg-page">
                <NameCell href={`/organizations/${o.id}`} name={o.name} email={`${String(o.contactName)} · ${o.email}`} />
                <td className="px-4 py-3 text-ink">{PLANS.find((p) => p.id === o.plan)?.name ?? String(o.plan)}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{o.seatsUsed} / {String(o.seats)}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{o.sessionsUsed}</td>
                <td className="px-4 py-3 tabular-nums text-ink">{(o.proIds as string[] | undefined)?.length ?? 0}</td>
                <td className="px-4 py-3"><AccountBadges person={o} /></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}

import Link from 'next/link';
import { Suspense } from 'react';
import { AccountBadges, NameCell, one, Pager, SearchBox, Table, type Search } from '@/components/people-ui';
import { Card, EmptyState, Notice, PageHeader, Skeleton, shortDate } from '@/components/ui';
import { listClients } from '@/lib/admin/people';

export const metadata = { title: 'Clients' };

export default function ClientsPage({ searchParams }: PageProps<'/clients'>) {
  return (
    <>
      <PageHeader title="Clients" description="People using the app for their own care. Clinical records stay private and are not shown here." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <ClientList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ClientList({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const q = one(sp.q);
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const data = await listClients({ q, page });
  const href = (p: number) => `/clients?${new URLSearchParams({ ...(q && { q }), ...(p > 1 && { page: String(p) }) })}`;

  return (
    <>
      {sp.deleted && <div className="mb-4"><Notice tone="ok">Account deleted.</Notice></div>}
      <Card>
        <div className="border-b border-line p-3"><SearchBox action="/clients" q={q} placeholder="Search name or email" /></div>
        {data.items.length === 0 ? (
          <EmptyState title={q ? 'No clients match your search' : 'No clients yet'} />
        ) : (
          <Table head={['Client', 'Organization', 'Email verified', 'Joined', '']}>
            {data.items.map((c) => (
              <tr key={c.id} className="hover:bg-page">
                <NameCell href={`/clients/${c.id}`} name={c.name} email={c.email} />
                <td className="px-4 py-3 text-ink">
                  {c.orgId ? <Link href={`/organizations/${String(c.orgId)}`} className="hover:text-navy hover:underline">{data.orgNames[String(c.orgId)] ?? String(c.orgId)}</Link> : <span className="text-muted">—</span>}
                </td>
                <td className="px-4 py-3 text-ink">{c.emailVerified ? 'Yes' : <span className="text-muted">No</span>}</td>
                <td className="px-4 py-3 whitespace-nowrap text-muted">{shortDate(c.createdAt)}</td>
                <td className="px-4 py-3"><AccountBadges person={{ ...c, hasPassword: true }} /></td>
              </tr>
            ))}
          </Table>
        )}
        <Pager page={data.page} total={data.total} pageSize={data.pageSize} href={href} />
      </Card>
    </>
  );
}

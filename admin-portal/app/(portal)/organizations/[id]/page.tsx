import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { addMemberAction, addProviderAction, removeMemberAction, removeProviderAction, saveOrganization, setMemberActiveAction } from '@/app/actions/people';
import { ActionButton, AddMemberForm, AddProviderForm, OrganizationForm } from '@/components/people-forms';
import { AccountBadges, AccountCard, HistoryCard, Stats, Table } from '@/components/people-ui';
import { Badge, Card, EmptyState, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { getOrganization } from '@/lib/admin/people';

export const metadata = { title: 'Organization' };

export default function OrganizationPage({ params }: PageProps<'/organizations/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem]" />}>
      <Organization params={params} />
    </Suspense>
  );
}

async function Organization({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getOrganization(id);
  if (!data) notFound();
  const { org, members, providers, available, setup } = data;
  const active = members.filter((m) => m.status !== 'inactive');
  const sessionsUsed = members.reduce((n, m) => n + Number(m.sessionsUsed ?? 0), 0);

  return (
    <>
      <PageHeader
        title={org.name}
        description={<span className="inline-flex flex-wrap items-center gap-2">{String(org.contactName)} · {org.email} <AccountBadges person={org} /></span>}
        back={{ href: '/organizations', label: 'Organizations' }}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="font-semibold text-ink">Members</h2>
              <span className="text-sm text-muted">{active.length} of {String(org.seats)} seats in use</span>
            </div>
            <div className="border-b border-line p-4"><AddMemberForm action={addMemberAction.bind(null, id)} /></div>
            {members.length === 0 ? (
              <EmptyState title="No members yet">Add employees by work email. People who already have a client account are linked straight away.</EmptyState>
            ) : (
              <Table head={['Member', 'Department', 'Status', 'Sessions used', '']}>
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      {m.userId ? <Link href={`/clients/${String(m.userId)}`} className="font-medium text-ink hover:text-navy hover:underline">{String(m.name)}</Link> : <span className="font-medium text-ink">{String(m.name)}</span>}
                      <div className="text-xs text-muted">{String(m.email)}</div>
                    </td>
                    <td className="px-4 py-3 text-ink">{String(m.department)}</td>
                    <td className="px-4 py-3"><Badge tone={toneFor(String(m.status))}>{String(m.status)}</Badge></td>
                    <td className="px-4 py-3 tabular-nums text-ink">{String(m.sessionsUsed)} / {String(org.sessionsPerMember)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1">
                        {m.status === 'inactive'
                          ? <ActionButton action={setMemberActiveAction.bind(null, m.id, true)} variant="ghost">Reactivate</ActionButton>
                          : <ActionButton action={setMemberActiveAction.bind(null, m.id, false)} variant="ghost" confirm="Stop covering their sessions?">Deactivate</ActionButton>}
                        <ActionButton action={removeMemberAction.bind(null, m.id)} variant="ghost" className="text-bad" confirm="Remove from the list?">Remove</ActionButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <Card>
            <div className="border-b border-line px-4 py-3">
              <h2 className="font-semibold text-ink">Provider network</h2>
              <p className="text-sm text-muted">Sessions with these therapists are covered for members.</p>
            </div>
            <div className="border-b border-line p-4"><AddProviderForm action={addProviderAction.bind(null, id)} available={available} /></div>
            {providers.length === 0 ? (
              <EmptyState title="No providers yet" />
            ) : (
              <ul className="divide-y divide-line">
                {providers.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <Link href={`/therapists/${p.id}`} className="font-medium text-ink hover:text-navy hover:underline">{p.name}</Link>
                      <div className="text-xs text-muted">{p.title}</div>
                    </div>
                    {!p.active && <Badge tone="warn">Not bookable</Badge>}
                    <ActionButton action={removeProviderAction.bind(null, id, p.id)} variant="ghost" className="text-bad" confirm="Remove from the network?">Remove</ActionButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <OrganizationForm action={saveOrganization.bind(null, id)} org={org} />
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="p-4">
            <Stats items={[['Seats used', `${active.length} / ${String(org.seats)}`], ['Sessions used', sessionsUsed], ['Providers', providers.length], ['Invited', members.filter((m) => m.status === 'invited').length]]} />
          </Card>
          <AccountCard person={org} setup={setup} label="organization" />
          <HistoryCard collection="users" recordId={id} />
        </div>
      </div>
    </>
  );
}

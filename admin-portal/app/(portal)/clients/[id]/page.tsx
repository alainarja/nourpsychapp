import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { saveAccount } from '@/app/actions/people';
import { AccountForm } from '@/components/people-forms';
import { AccountBadges, AccountCard, HistoryCard, Stats } from '@/components/people-ui';
import { Badge, Card, dateTime, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { getClient } from '@/lib/admin/people';

export const metadata = { title: 'Client' };

export default function ClientPage({ params }: PageProps<'/clients/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem]" />}>
      <Client params={params} />
    </Suspense>
  );
}

async function Client({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getClient(id);
  if (!data) notFound();
  const { client: c, stats, setup, org, membership } = data;

  return (
    <>
      <PageHeader
        title={c.name}
        description={<span className="inline-flex flex-wrap items-center gap-2">{c.email} <AccountBadges person={c} /></span>}
        back={{ href: '/clients', label: 'Clients' }}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <Card className="p-5">
            <h2 className="mb-4 font-semibold text-ink">Account details</h2>
            <AccountForm action={saveAccount.bind(null, id)} account={c} />
          </Card>
          <Card className="p-5 text-sm">
            <h2 className="mb-3 font-semibold text-ink">Employer coverage</h2>
            {org ? (
              <p className="text-ink">
                Covered by <Link href={`/organizations/${org.id}`} className="text-navy hover:underline">{org.name}</Link>
                {membership && <> · {String(membership.department)} · <Badge tone={toneFor(String(membership.status))}>{String(membership.status)}</Badge> · {String(membership.sessionsUsed)} sessions used</>}
              </p>
            ) : (
              <p className="text-muted">Not covered by an organization. Add them as a member from the organization&apos;s page.</p>
            )}
          </Card>
          <Card className="p-5 text-sm">
            <h2 className="mb-3 font-semibold text-ink">Account</h2>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div><dt className="text-muted">Joined</dt><dd className="text-ink">{dateTime(c.createdAt)}</dd></div>
              <div><dt className="text-muted">Email verified</dt><dd className="text-ink">{c.emailVerified ? 'Yes' : 'No'}</dd></div>
              <div><dt className="text-muted">Accepted terms</dt><dd className="text-ink">{c.consentedAt ? dateTime(c.consentedAt) : 'Not yet'}</dd></div>
              <div><dt className="text-muted">Two-step sign-in</dt><dd className="text-ink">{c.twoFactor ? 'On' : 'Off'}</dd></div>
            </dl>
            <p className="mt-4 text-xs text-muted">Notes, moods, journals, assessments, medications and messages are private clinical data and are not shown in the portal.</p>
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="p-4">
            <Stats items={[['Upcoming sessions', stats.upcoming], ['Completed', stats.completed], ['Cancelled', stats.cancelled], ['Orders', stats.orders]]} />
          </Card>
          <AccountCard person={c} setup={setup} label="client" />
          <HistoryCard collection="users" recordId={id} />
        </div>
      </div>
    </>
  );
}

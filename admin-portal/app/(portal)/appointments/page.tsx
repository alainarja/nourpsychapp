import Link from 'next/link';
import { Suspense } from 'react';
import { one, Pager, SearchBox, Table, Tabs, type Search } from '@/components/people-ui';
import { Badge, Card, EmptyState, money, PageHeader, Skeleton, toneFor } from '@/components/ui';
import { listAppointments } from '@/lib/admin/operations';
import { PAYMENT_STATUS } from '@/components/ops-ui';

export const metadata = { title: 'Appointments' };

export default function AppointmentsPage({ searchParams }: PageProps<'/appointments'>) {
  return (
    <>
      <PageHeader title="Appointments" description="Every session. Open one to cancel, move it or mark it completed." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const STATUS_LABEL: Record<string, string> = { booked: 'Booked', completed: 'Completed', cancelled: 'Cancelled' };

async function List({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const when = one(sp.when) || 'upcoming';
  const status = one(sp.status);
  const q = one(sp.q);
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const { items, total, pageSize, attention } = await listAppointments({ when, status, q, page });
  const href = (changes: Record<string, string>) => {
    const p = new URLSearchParams(Object.entries({ when, status, q, ...changes }).filter(([, v]) => v));
    return `/appointments${p.size ? `?${p}` : ''}`;
  };
  return (
    <>
      <Tabs items={[
        { href: href({ when: 'upcoming', status: '', page: '' }), label: 'Upcoming', active: when === 'upcoming' },
        { href: href({ when: 'past', status: '', page: '' }), label: 'Past', active: when === 'past' },
        { href: href({ when: 'attention', status: '', page: '' }), label: 'Not closed', count: attention, active: when === 'attention' },
        { href: href({ when: 'all', status: '', page: '' }), label: 'All', active: when === 'all' },
      ]} />
      {when === 'attention' && <p className="mb-3 text-sm text-muted">Sessions whose date has passed but are still “booked”. Mark them completed, or cancel them if they didn’t happen.</p>}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3">
          <SearchBox action="/appointments" q={q} placeholder="Therapist or client name / email" hidden={{ when, status }} />
          {when !== 'attention' && (
            <div className="flex gap-1 text-sm">
              {[['', 'Any status'], ['booked', 'Booked'], ['completed', 'Completed'], ['cancelled', 'Cancelled']].map(([v, label]) => (
                <Link key={v} href={href({ status: v, page: '' })} className={status === v ? 'rounded-lg bg-navy-soft px-2.5 py-1 font-medium text-navy' : 'rounded-lg px-2.5 py-1 text-muted hover:text-ink'}>{label}</Link>
              ))}
            </div>
          )}
        </div>
        {items.length === 0 ? <EmptyState title="No sessions here" /> : (
          <Table head={['When', 'Therapist', 'Client', 'Mode', 'Payment', 'Status']}>
            {items.map((a) => (
              <tr key={a.id} className="hover:bg-page">
                <td className="px-4 py-3 whitespace-nowrap">
                  <Link href={`/appointments/${encodeURIComponent(a.id)}`} className="font-medium text-ink hover:text-navy hover:underline">{dayLabel(a.date)}</Link>
                  <div className="text-xs text-muted">{a.time}{a.rescheduledFrom && ' · moved'}</div>
                </td>
                <td className="px-4 py-3 text-ink">{a.pro?.name ?? 'Deleted'}</td>
                <td className="px-4 py-3 text-ink">{a.client?.name ?? 'Deleted'}</td>
                <td className="px-4 py-3 capitalize text-muted">{a.mode}</td>
                <td className="px-4 py-3 tabular-nums text-ink">
                  {a.payment?.coveredBy ? <span className="text-muted">Employer</span> : <Badge tone={PAYMENT_STATUS[a.pay.status].tone}>{PAYMENT_STATUS[a.pay.status].label}</Badge>}
                  {a.pay.status === 'partially_paid' && <span className="ml-1 text-xs text-muted">{money(a.pay.received)} of {money(a.pay.due)}</span>}
                </td>
                <td className="px-4 py-3"><Badge tone={toneFor(a.status)}>{STATUS_LABEL[a.status] ?? a.status}</Badge></td>
              </tr>
            ))}
          </Table>
        )}
        <Pager page={page} pageSize={pageSize} total={total} href={(p) => href({ page: String(p) })} />
      </Card>
    </>
  );
}

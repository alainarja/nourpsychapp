import Link from 'next/link';
import { Suspense } from 'react';
import { AuditList } from '@/components/audit-list';
import { Badge, Card, dateTime, money, PageHeader, Skeleton, StatCard, shortDate, toneFor } from '@/components/ui';
import { auditEntries, dashboardStats } from '@/lib/admin/data';

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="What's happening on Shift & Thrive." />
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  const [s, audit] = await Promise.all([dashboardStats(), auditEntries({ pageSize: 8 })]);
  const totalUsers = s.users.client + s.users.pro + s.users.org + s.users.admin;
  const attention = [
    s.pendingVerification > 0 && { label: `${s.pendingVerification} professional${s.pendingVerification === 1 ? '' : 's'} waiting for approval`, href: '/therapists?status=pending' },
    s.refundRequests > 0 && { label: `${s.refundRequests} refund request${s.refundRequests === 1 ? '' : 's'} to decide`, href: '/money/refunds' },
    s.unclosed > 0 && { label: `${s.unclosed} past session${s.unclosed === 1 ? '' : 's'} still marked booked`, href: '/appointments?when=attention' },
    s.productsToReview > 0 && { label: `${s.productsToReview} marketplace product${s.productsToReview === 1 ? '' : 's'} waiting for review`, href: '/marketplace?status=pending' },
    s.openReports > 0 && { label: `${s.openReports} open report${s.openReports === 1 ? '' : 's'} to moderate`, href: '/reports' },
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <div className="space-y-6">
      {attention.length > 0 && (
        <Card className="border-tan bg-warn-soft p-4">
          <h2 className="text-sm font-semibold text-warn">Needs attention</h2>
          <ul className="mt-2 space-y-1">
            {attention.map((a) => (
              <li key={a.href}>
                <Link href={a.href} className="text-sm text-ink underline-offset-2 hover:underline">
                  {a.label} →
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Clients" value={s.users.client} href="/clients" />
        <StatCard label="Therapists" value={s.users.pro} hint={s.unverifiedPros ? `${s.unverifiedPros} not approved` : 'All approved'} href="/therapists?status=all" />
        <StatCard label="Organizations" value={s.users.org} href="/organizations" />
        <StatCard label="Suspended accounts" value={s.suspended} hint={`of ${totalUsers} accounts`} />
        <StatCard label="Upcoming sessions" value={s.upcoming} href="/appointments" />
        <StatCard label="Sessions this month" value={s.monthSessions} hint="booked + completed" />
        <StatCard label="Marketplace orders" value={s.orders} hint={`${money(s.revenue)} total`} href="/money?kind=order" />
        <StatCard label="Open reports" value={s.openReports} href="/reports" />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold text-ink">Newest accounts</h2>
            <Link href="/data/users" className="text-sm text-navy hover:underline">All users</Link>
          </div>
          <ul className="divide-y divide-line">
            {s.recentUsers.map((u) => (
              <li key={u.id}>
                <Link href={`/people/${u.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-page">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-ink">{String(u.name)}</div>
                    <div className="truncate text-xs text-muted">{String(u.email)}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={toneFor(String(u.role))}>{String(u.role)}</Badge>
                    <span className="text-xs text-muted">{shortDate(u.createdAt)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold text-ink">Recent activity</h2>
            <Link href="/audit" className="text-sm text-navy hover:underline">Audit log</Link>
          </div>
          <AuditList entries={audit.items} compact />
        </Card>
      </div>
      <p className="text-xs text-muted">Updated {dateTime(new Date().toISOString())}</p>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

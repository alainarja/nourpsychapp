import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Card, dateTime, PageHeader, Skeleton } from '@/components/ui';
import { getEmail } from '@/lib/admin/content';

export const metadata = { title: 'Email' };

export default function EmailPage({ params }: PageProps<'/emails/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Email params={params} />
    </Suspense>
  );
}

async function Email({ params }: { params: Promise<{ id: string }> }) {
  const e = await getEmail((await params).id);
  if (!e) notFound();
  return (
    <>
      <PageHeader title={e.subject} description={`To ${e.to} · ${dateTime(e.at.toISOString())}`} back={{ href: '/emails', label: 'Emails' }} />
      <Card className="overflow-hidden">
        {e.html
          ? <iframe title="Email preview" srcDoc={e.html} sandbox="" className="h-[40rem] w-full border-0 bg-white" />
          : <p className="p-5 text-sm text-muted">The body isn’t stored for emails sent through Resend.</p>}
      </Card>
    </>
  );
}

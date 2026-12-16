import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui';
import { getRecord } from '@/lib/admin/data';

// /people/<id> opens the right page for the account's role (used by audit-log links).
const PAGE: Record<string, string> = { pro: 'therapists', client: 'clients', org: 'organizations' };

export default function PersonRedirect({ params }: PageProps<'/people/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <Resolve params={params} />
    </Suspense>
  );
}

async function Resolve({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getRecord('users', id);
  if (!user) notFound();
  return redirect(PAGE[String(user.role)] ? `/${PAGE[String(user.role)]}/${id}` : `/data/users/${id}`);
}

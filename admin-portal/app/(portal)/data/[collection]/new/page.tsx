import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { saveRecord } from '@/app/actions/records';
import { RecordForm } from '@/components/record-form';
import { Card, PageHeader, Skeleton } from '@/components/ui';
import { COLLECTION_CONFIG } from '@/lib/admin/collections';
import { describeFields } from '@/lib/admin/fields';
import { requireAdmin } from '@/lib/auth/session';
import { isCollection } from '@/lib/schemas';

export async function generateMetadata({ params }: PageProps<'/data/[collection]/new'>) {
  const { collection } = await params;
  return { title: isCollection(collection) ? `New ${COLLECTION_CONFIG[collection].singular.toLowerCase()}` : 'New record' };
}

export default function NewRecordPage({ params }: PageProps<'/data/[collection]/new'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[36rem]" />}>
      <NewRecord params={params} />
    </Suspense>
  );
}

async function NewRecord({ params }: { params: Promise<{ collection: string }> }) {
  await requireAdmin();
  const { collection } = await params;
  if (!isCollection(collection)) notFound();
  const config = COLLECTION_CONFIG[collection];
  if (config.restricted || config.managedAt || config.canCreate === false) notFound();

  return (
    <>
      <PageHeader title={`New ${config.singular.toLowerCase()}`} back={{ href: `/data/${collection}`, label: config.label }} />
      <Card className="p-5">
        <RecordForm fields={describeFields(collection)} record={{}} action={saveRecord.bind(null, collection, null)} submitLabel={`Create ${config.singular.toLowerCase()}`} />
      </Card>
    </>
  );
}

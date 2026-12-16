import { Suspense } from 'react';
import { saveTherapist } from '@/app/actions/people';
import { TherapistForm } from '@/components/people-forms';
import { Card, PageHeader, Skeleton } from '@/components/ui';
import { matchingVocabulary } from '@/lib/admin/content';

export const metadata = { title: 'Add therapist' };

export default function NewTherapistPage() {
  return (
    <>
      <PageHeader
        title="Add therapist"
        description="For therapists you have vetted yourself. The account is approved straight away; you get a one-time setup code to send them so they can choose a password."
        back={{ href: '/therapists', label: 'Therapists' }}
      />
      <Card className="p-5">
        <Suspense fallback={<Skeleton className="h-[40rem]" />}>
          <NewTherapistForm />
        </Suspense>
      </Card>
    </>
  );
}

async function NewTherapistForm() {
  return <TherapistForm action={saveTherapist.bind(null, null)} vocab={await matchingVocabulary()} />;
}

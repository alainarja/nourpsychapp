import { saveTherapist } from '@/app/actions/people';
import { TherapistForm } from '@/components/people-forms';
import { Card, PageHeader } from '@/components/ui';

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
        <TherapistForm action={saveTherapist.bind(null, null)} />
      </Card>
    </>
  );
}

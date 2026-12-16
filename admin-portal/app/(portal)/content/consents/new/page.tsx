import { newConsentDocument } from '@/app/actions/content';
import { NewConsentForm } from '@/components/content-forms';
import { Card, PageHeader } from '@/components/ui';

export const metadata = { title: 'New consent document' };

export default function NewConsentPage() {
  return (
    <>
      <PageHeader
        title="New consent document"
        description="Starts as a draft. Users see it once you publish it."
        back={{ href: '/content/consents', label: 'Consents' }}
      />
      <Card className="p-5">
        <NewConsentForm action={newConsentDocument} />
      </Card>
    </>
  );
}

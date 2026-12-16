import { saveOrganization } from '@/app/actions/people';
import { OrganizationForm } from '@/components/people-forms';
import { Card, PageHeader } from '@/components/ui';

export const metadata = { title: 'Add organization' };

export default function NewOrganizationPage() {
  return (
    <>
      <PageHeader
        title="Add organization"
        description="Creates the employer account. You get a one-time setup code to send the HR contact so they can choose a password."
        back={{ href: '/organizations', label: 'Organizations' }}
      />
      <Card className="p-5">
        <OrganizationForm action={saveOrganization.bind(null, null)} />
      </Card>
    </>
  );
}

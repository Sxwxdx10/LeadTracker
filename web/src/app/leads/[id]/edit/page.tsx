'use client';

import { useParams, useRouter } from 'next/navigation';
import { Page } from '@/components/layout/Page';
import { EditLeadForm } from '@/components/leads/EditLeadForm';
import { LeadNotFound } from '@/components/leads/LeadNotFound';
import { Skeleton } from '@/components/ui/skeleton';
import { useLead } from '@/hooks/useLeads';
import { t } from '@/lib/i18nScreens';

export default function EditLeadPage() {
  const leadId = useParams()?.id as string;
  const router = useRouter();
  const { data: lead, isLoading, error } = useLead(leadId);

  if (!isLoading && !lead) return <LeadNotFound error={error} />;

  return (
    <Page title={t('leads.modifierLead')} subtitle={lead?.title}>
      <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        {lead
          ? <EditLeadForm lead={lead} onSaved={() => router.push(`/leads/${leadId}`)} onCancel={() => router.back()} />
          : <Skeleton className="h-96 w-full" />}
      </div>
    </Page>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { Page } from '@/components/layout/Page';
import { ManualCreateForm } from '@/components/leads/import/ManualCreateForm';
import { t } from '@/lib/i18nScreens';

export default function NewLeadPage() {
  const router = useRouter();

  return (
    <Page title={t('leads.nouveauLead')}>
      <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
        <ManualCreateForm onSuccess={() => router.push('/leads')} onCancel={() => router.back()} />
      </div>
    </Page>
  );
}

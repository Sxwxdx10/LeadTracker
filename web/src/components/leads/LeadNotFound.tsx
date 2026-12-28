import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { t } from '@/lib/i18nScreens';

/** The lead does not exist, or it could not be loaded: these are not the same news. */
export function LeadNotFound({ error }: { error?: unknown }) {
  const status = (error as { response?: { status?: number } } | null | undefined)?.response?.status;
  return (
    <div role="alert" className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="text-lg font-semibold text-gray-900">{t(error && status !== 404 ? 'leads.erreurLorsChargementLead' : 'leads.leadIntrouvable')}</p>
      <Link href="/leads" className={`${buttonVariants()} mt-4`}>{t('leads.voirLeads')}</Link>
    </div>
  );
}

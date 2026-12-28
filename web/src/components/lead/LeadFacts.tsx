import { Facts } from '@/components/ui/facts';
import { t } from '@/lib/i18nScreens';
import { formatAmount, formatDate, formatDateTime, formatPhoneNumber } from '@/lib/utils';
import type { Lead } from '@/types/lead';

/** What is known about the lead. What is not known takes no space. */
export function LeadFacts({ lead }: { lead: Lead }) {
  const link = 'break-words text-brand-800 underline-offset-4 hover:underline';
  const facts: [label: string, value: React.ReactNode][] = [
    [t('common.telephone'), lead.phoneNumber && <a href={`tel:${lead.phoneNumber}`} className={link}>{formatPhoneNumber(lead.phoneNumber)}</a>],
    [t('common.email2'), lead.email && <a href={`mailto:${lead.email}`} className={link}>{lead.email}</a>],
    [t('common.entreprise'), lead.company],
    [t('common.poste'), lead.jobTitle],
    [t('common.valeurEstimee'), lead.estimatedValue ? formatAmount(lead.estimatedValue, Number.isInteger(lead.estimatedValue) ? 0 : 2) : null],
    [t('common.probabilite2'), lead.probability !== undefined && `${lead.probability} %`],
    [t('common.dateCloturePrevue'), lead.expectedCloseDate && formatDate(lead.expectedCloseDate)],
    [t('common.source'), lead.source],
  ];

  return (
    <aside aria-label={t('common.details')} className="rounded-lg border border-gray-200 bg-white p-4 sm:p-5">
      <Facts facts={facts} />
      {lead.notes && <p className="mt-4 whitespace-pre-wrap break-words border-t border-gray-100 pt-4 text-sm text-gray-800">{lead.notes}</p>}
      <p className="mt-4 text-xs text-gray-500">{t('leads.cree', { createdAt: formatDateTime(lead.createdAt) })}</p>
    </aside>
  );
}

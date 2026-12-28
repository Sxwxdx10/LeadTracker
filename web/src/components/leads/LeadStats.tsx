'use client';

import { useLeadStats } from '@/hooks/useLeads';
import { t } from '@/lib/i18nScreens';
import { formatAmount } from '@/lib/utils';

/** The four numbers of the pipeline, on one line. */
export function LeadStats() {
  const { data: stats, isLoading, error } = useLeadStats();

  if (isLoading) {
    return <div className="h-5 w-72 max-w-full animate-pulse rounded bg-gray-200" />;
  }
  if (error || !stats) {
    return null;
  }

  const numbers = [
    { label: t('leads.statLeads'), value: stats.totalLeads ?? 0 },
    { label: t('leads.statQualifies'), value: stats.qualifiedLeads ?? 0 },
    { label: t('leads.statValeur'), value: formatAmount(stats.totalValue ?? 0, 0) },
    { label: t('leads.statGagnes'), value: `${Math.round(stats.conversionRate ?? 0)} %` },
  ];

  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 sm:gap-x-5 text-sm">
      {numbers.map(({ label, value }) => (
        <div key={label} className="flex flex-row-reverse items-baseline gap-1.5">
          <dt className="text-gray-600">{label}</dt>
          <dd className="font-semibold tabular-nums text-gray-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

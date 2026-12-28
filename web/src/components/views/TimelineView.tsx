'use client';

import React from 'react';
import { getLocale, t } from '@/lib/i18nScreens';
import { cn, formatAmount, toDateInputValue } from '@/lib/utils';
import type { Lead } from '@/types/lead';

interface TimelineViewProps {
  leads: Lead[];
  onLeadClick?: (lead: Lead) => void;
}

const inUtc = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(getLocale(), { timeZone: 'UTC', ...options }).format(new Date(day));
const isClosed = ({ status }: Lead) => status === 'Won' || status === 'Lost';

/** The leads by the month they should close: first the ones whose date has passed. */
function byMonth(leads: Lead[]) {
  const today = toDateInputValue(new Date());
  const groups = new Map<string, Lead[]>();
  leads
    .filter((lead) => lead.expectedCloseDate)
    .sort((a, b) => a.expectedCloseDate!.localeCompare(b.expectedCloseDate!))
    .forEach((lead) => {
      const day = lead.expectedCloseDate!.slice(0, 10);
      const key = day < today && !isClosed(lead) ? 'late' : day.slice(0, 7);
      groups.set(key, [...(groups.get(key) ?? []), lead]);
    });
  const late = groups.get('late');
  groups.delete('late');
  return [
    ...(late ? [{ key: 'late', title: t('views.dateDepassee'), leads: late }] : []),
    ...[...groups].map(([key, some]) => ({ key, title: inUtc(`${key}-01`, { month: 'long', year: 'numeric' }), leads: some })),
  ];
}

export function TimelineView({ leads, onLeadClick }: TimelineViewProps) {
  const groups = byMonth(leads);

  if (groups.length === 0) {
    return (
      <div className="px-4 py-12 text-center">
        <p className="font-semibold text-gray-900">{t('views.aucunLeadDateCloture')}</p>
        <p className="mt-1 text-sm text-gray-600">{t('views.ajoutezDatesClotureLeadsVoir')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4">
      {groups.map(({ key, title, leads: some }) => (
        <section key={key} aria-label={title}>
          <h2 className="flex items-baseline justify-between gap-4 border-b border-gray-200 pb-2 text-sm">
            <span className={cn('font-semibold first-letter:uppercase', key === 'late' ? 'text-red-700' : 'text-gray-900')}>{title}</span>
            <span className="tabular-nums text-gray-600">{formatAmount(some.reduce((sum, lead) => sum + (lead.estimatedValue ?? 0), 0), 0)}</span>
          </h2>
          <ul className="divide-y divide-gray-100">
            {some.map((lead) => (
              <li key={lead.id}>
                <button
                  type="button"
                  onClick={() => onLeadClick?.(lead)}
                  className="flex w-full items-center gap-4 rounded-md px-1 py-2.5 text-left hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <time dateTime={lead.expectedCloseDate!.slice(0, 10)} className="w-14 flex-shrink-0 text-sm text-gray-600">
                    {inUtc(lead.expectedCloseDate!, { day: 'numeric', month: 'short' })}
                  </time>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate font-medium', isClosed(lead) ? 'text-gray-500' : 'text-gray-900')}>{lead.title}</span>
                    {lead.company && <span className="block truncate text-sm text-gray-600">{lead.company}</span>}
                  </span>
                  {lead.estimatedValue ? <span className="text-sm font-medium tabular-nums text-gray-900">{formatAmount(lead.estimatedValue, 0)}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18nScreens';
import type { AnalyticsPeriod, AnalyticsQueryParams, AnalyticsResponse } from '@/types/analytics';

export const PERIODS: AnalyticsPeriod[] = ['7d', '30d', '90d', '1y', 'custom'];

const periodLabel = (period: AnalyticsPeriod) =>
  ({
    '7d': t('analytics.joursDerniers', { days: 7 }),
    '30d': t('analytics.joursDerniers', { days: 30 }),
    '90d': t('analytics.joursDerniers', { days: 90 }),
    '1y': t('analytics.moisDerniers', { months: 12 }),
    custom: t('analytics.periodePersonnalisee'),
  })[period];

const SELECT = 'h-10 max-w-full rounded-md border border-input bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-ring';

interface ReportFiltersProps {
  query: AnalyticsQueryParams;
  report: AnalyticsResponse | null;
  onChange: (query: AnalyticsQueryParams) => void;
}

export function ReportFilters({ query, report, onChange }: ReportFiltersProps) {
  const [dates, setDates] = useState({ startDate: query.startDate ?? '', endDate: query.endDate ?? '' });
  useEffect(() => setDates({ startDate: query.startDate ?? '', endDate: query.endDate ?? '' }), [query.startDate, query.endDate]);

  const choosePeriod = (period: AnalyticsPeriod) => {
    const { startDate: _startDate, endDate: _endDate, ...others } = query;
    // The dates to change are those already on the screen
    onChange({ ...others, period, ...(period === 'custom' && report && { startDate: report.startDate, endDate: report.endDate }) });
  };

  const changeDates = (change: Partial<typeof dates>) => {
    const next = { ...dates, ...change };
    setDates(next);
    if (isInterval(next)) onChange({ ...query, ...next });
  };

  const people = report?.users ?? [];
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3">
      <select
        aria-label={t('analytics.periode')}
        className={SELECT}
        value={query.period}
        onChange={(event) => choosePeriod(event.target.value as AnalyticsPeriod)}
      >
        {PERIODS.map((period) => (
          <option key={period} value={period} disabled={period === 'custom' && !report}>{periodLabel(period)}</option>
        ))}
      </select>
      {query.period === 'custom' && (
        <>
          {(['startDate', 'endDate'] as const).map((day) => (
            <label key={day} className="flex items-center gap-2 text-sm text-gray-600">
              {t(day === 'startDate' ? 'analytics.du' : 'analytics.au')}
              <Input type="date" className="w-40" min="2000-01-01" max="2100-12-31" value={dates[day]} onChange={(event) => changeDates({ [day]: event.target.value })} />
            </label>
          ))}
        </>
      )}
      {(people.length > 1 || query.userId) && (
        <select
          aria-label={t('analytics.utilisateur')}
          className={SELECT}
          value={query.userId ?? ''}
          onChange={(event) => {
            const { userId: _userId, ...others } = query;
            onChange({ ...others, ...(event.target.value && { userId: event.target.value }) });
          }}
        >
          <option value="">{t('analytics.tousUtilisateurs')}</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>{person.name}</option>
          ))}
        </select>
      )}
      {query.period === 'custom' && dates.startDate && dates.endDate && dates.startDate > dates.endDate && (
        <p role="alert" className="w-full text-sm text-red-700">{t('analytics.datesInvalides')}</p>
      )}
    </div>
  );
}

/** False while a date is being typed: the year 2026 goes through 0002. */
export const isInterval = ({ startDate, endDate }: { startDate?: string | null; endDate?: string | null }) =>
  [startDate, endDate].every((day) => /^(20\d\d|2100)-\d\d-\d\d$/.test(day ?? '')) && startDate! <= endDate!;

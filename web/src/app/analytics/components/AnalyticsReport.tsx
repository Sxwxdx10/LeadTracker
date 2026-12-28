'use client';

import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Page } from '@/components/layout/Page';
import { Button } from '@/components/ui/button';
import EmptyState from '@/components/ui/empty-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAnalytics } from '@/hooks/useAnalytics';
import { t } from '@/lib/i18nScreens';
import { cn } from '@/lib/utils';
import type { AnalyticsPeriod, AnalyticsQueryParams, AnalyticsResponse } from '@/types/analytics';
import { buildReport, cellsOf, formatCell, formatInterval, personName, sourceName } from '../report';
import { DownloadButtons } from './DownloadButtons';
import { FiguresTable } from './FiguresTable';
import { FunnelView } from './FunnelView';
import { Panel } from './Panel';
import { isInterval, PERIODS, ReportFilters } from './ReportFilters';

const loading = () => <div className="h-56" />;
const GroupChart = dynamic(() => import('./ReportCharts').then((charts) => charts.GroupChart), { ssr: false, loading });
const LeadsAndSalesChart = dynamic(() => import('./ReportCharts').then((charts) => charts.LeadsAndSalesChart), { ssr: false, loading });
const RevenueChart = dynamic(() => import('./ReportCharts').then((charts) => charts.RevenueChart), { ssr: false, loading });
const ConversionRateChart = dynamic(() => import('./ReportCharts').then((charts) => charts.ConversionRateChart), { ssr: false, loading });

const VIEWS = ['funnel', 'sources', 'users', 'trends'] as const;
type View = (typeof VIEWS)[number];

/** More than this, and the chart says less than the table under it. */
const MOST_BARS = 8;

/** The choices are in the address, so that going to the leads and back, or sharing the link, keeps them. */
function readChoices(params: URLSearchParams): { query: AnalyticsQueryParams; view: View } {
  const startDate = params.get('from');
  const endDate = params.get('to');
  const userId = params.get('user');
  const asked = PERIODS.find((period) => period === params.get('period')) ?? '30d';
  const period: AnalyticsPeriod = asked === 'custom' && !isInterval({ startDate, endDate }) ? '30d' : asked;

  return {
    query: { period, ...(period === 'custom' && { startDate: startDate!, endDate: endDate! }), ...(userId && { userId }) },
    view: VIEWS.find((view) => view === params.get('view')) ?? 'funnel',
  };
}

export default function AnalyticsReport() {
  const router = useRouter();
  const { query, view } = readChoices(new URLSearchParams(useSearchParams()));
  const { data: report, loading: isLoading, error, refetch } = useAnalytics(query);

  const choose = (next: AnalyticsQueryParams, nextView: View = view) => {
    const params = new URLSearchParams();
    if (next.period && next.period !== '30d') params.set('period', next.period);
    if (next.startDate) params.set('from', next.startDate);
    if (next.endDate) params.set('to', next.endDate);
    if (next.userId) params.set('user', next.userId);
    if (nextView !== 'funnel') params.set('view', nextView);
    const choices = params.toString();
    router.replace(choices ? `/analytics?${choices}` : '/analytics', { scroll: false });
  };

  return (
    <Page
      wide
      title={t('analytics.titre')}
      subtitle={report && formatInterval(report)}
      actions={<DownloadButtons report={report} {...(query.userId && { userId: query.userId })} disabled={isLoading || error !== null} />}
    >
      <ReportFilters query={query} report={report} onChange={(next) => choose(next)} />

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {error}
          <Button variant="outline" size="sm" onClick={() => refetch()}>{t('analytics.reessayer')}</Button>
        </div>
      ) : !report ? (
        <p role="status" className="py-12 text-center text-sm text-gray-600">{t('analytics.chargement')}</p>
      ) : (
        <div aria-busy={isLoading} className={cn('transition-opacity', isLoading && 'opacity-60')}>
          {report.globalMetrics.totalLeads === 0 && report.globalMetrics.totalConversions === 0 ? (
            <EmptyState
              title={t('analytics.rienPeriode')}
              description={t('analytics.rienPeriodeAide')}
              {...(query.period !== '1y' && {
                action: {
                  label: t('analytics.voir12Mois'),
                  onClick: () => choose({ period: '1y', ...(query.userId && { userId: query.userId }) }),
                },
              })}
            />
          ) : (
            <Report report={report} query={query} view={view} onView={(next) => choose(query, next)} />
          )}
        </div>
      )}
    </Page>
  );
}

interface ReportProps {
  report: AnalyticsResponse;
  query: AnalyticsQueryParams;
  view: View;
  onView: (view: View) => void;
}

function Report({ report, query, view, onView }: ReportProps) {
  const tables = buildReport(report);
  const { summary } = tables;

  /** The leads that a figure counts: the same days, and the same person. */
  const leadsUrl = (filters: Record<string, string>) =>
    `/leads?${new URLSearchParams({ dateFrom: report.startDate, dateTo: report.endDate, ...(query.userId && { owners: query.userId }), ...filters })}`;

  const groupChart = (title: string, rows: React.ComponentProps<typeof GroupChart>['rows']) => (
    <Panel title={rows.length > MOST_BARS ? t('analytics.premiers', { title, count: MOST_BARS }) : title}>
      <GroupChart rows={rows.slice(0, MOST_BARS)} />
    </Panel>
  );

  return (
    <>
      <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-gray-200 bg-gray-200 lg:grid-cols-4">
        {cellsOf(summary, summary.rows[0] ?? []).map(({ label, kind, value }) => (
          <div key={label} className="bg-white p-4 sm:p-5">
            <dt className="text-sm text-gray-600">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold text-gray-900">{formatCell(value, kind)}</dd>
            {kind === 'percent' && <dd className="mt-1 text-xs text-gray-600">{t('analytics.tauxAide')}</dd>}
          </div>
        ))}
      </dl>

      <Tabs variant="underline" defaultValue="funnel" value={view} onValueChange={(next) => onView(next as View)}>
        <TabsList className="flex w-full justify-start overflow-x-auto overflow-y-hidden">
          {VIEWS.map((name) => (
            <TabsTrigger key={name} value={name}>{tables[name].title}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="funnel">
          <FunnelView report={report} leadsUrl={leadsUrl} />
        </TabsContent>

        <TabsContent value="sources" className="space-y-6">
          {groupChart(t('analytics.leadsEtVentes'), report.sourceAnalysis.map((row) => ({ ...row, name: sourceName(row.source) })))}
          <Panel title={tables.sources.title}>
            <FiguresTable table={tables.sources} />
          </Panel>
        </TabsContent>

        <TabsContent value="users" className="space-y-6">
          {groupChart(t('analytics.leadsEtVentes'), report.userPerformance.map((row) => ({ ...row, name: personName(row.userName) })))}
          <Panel title={tables.users.title}>
            <FiguresTable
              table={tables.users}
              linkOf={(index) => {
                const person = report.userPerformance[index];
                return person?.userId && person.leads > 0
                  ? { href: leadsUrl({ owners: person.userId }), label: t('analytics.voirLeads', { name: person.userName }) }
                  : null;
              }}
            />
          </Panel>
        </TabsContent>

        <TabsContent value="trends" className="space-y-6">
          <Panel title={t('analytics.leadsEtVentes')}>
            <LeadsAndSalesChart trends={report.temporalTrends} />
          </Panel>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title={t('analytics.revenus')}>
              <RevenueChart trends={report.temporalTrends} />
            </Panel>
            <Panel title={t('analytics.tauxConversion')} note={t('analytics.tauxAide')}>
              <ConversionRateChart trends={report.temporalTrends} />
            </Panel>
          </div>
          <Panel title={tables.trends.title}>
            <FiguresTable table={tables.trends} />
          </Panel>
        </TabsContent>
      </Tabs>
    </>
  );
}

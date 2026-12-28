import { formatAmount } from '@/lib/utils';
import { getLocale, t } from '@/lib/i18nScreens';
import type { AnalyticsResponse, TemporalTrendData } from '@/types/analytics';

export type CellKind = 'text' | 'count' | 'percent' | 'amount' | 'days';
export type CellValue = string | number | null;

export interface ReportTable {
  title: string;
  columns: { label: string; kind: CellKind }[];
  rows: CellValue[][];
}

/** The values of a row, each with what its column holds. */
export const cellsOf = (table: ReportTable, row: CellValue[]) => table.columns.map(({ label, kind }, index) => ({ label, kind, value: row[index] ?? null }));

/** A day written yyyy-MM-dd, for people. */
export function formatDay(day: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) {
  const text = new Intl.DateTimeFormat(getLocale(), { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
  return getLocale() === 'fr-CA' ? text.replace(/^1 /, '1er ') : text;
}

export const formatInterval = (report: AnalyticsResponse) =>
  t('analytics.intervalle', { from: formatDay(report.startDate), to: formatDay(report.endDate) });

export function formatTrendPeriod({ period, unit }: Pick<TemporalTrendData, 'period' | 'unit'>) {
  if (unit === 'month') return formatDay(period, { month: 'short', year: 'numeric' });
  const date = formatDay(period, { day: 'numeric', month: 'short' });
  return unit === 'week' ? t('analytics.semaineDu', { date }) : date;
}

export function formatCell(value: CellValue, kind: CellKind): string {
  if (value === null) return '–';
  if (typeof value === 'string') return value;
  if (kind === 'amount') return formatAmount(value, 0);
  const number = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(value);
  if (kind === 'percent') return getLocale() === 'fr-CA' ? `${number}\u00a0%` : `${number}%`;
  return kind === 'days' ? t('analytics.jours', { days: number }) : number;
}

export const sourceName = (source: string) => source || t('analytics.sansSource');
export const personName = (name: string) => name || t('analytics.nonAssigne');

/** A percentage of nothing is not 0 %. */
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

/**
 * The figures of the page, one table per tab. The page and the three files are all made from these, so that they
 * always say the same.
 */
export function buildReport(report: AnalyticsResponse): Record<'summary' | 'funnel' | 'sources' | 'users' | 'trends', ReportTable> {
  const { globalMetrics: totals } = report;
  const steps = funnelSteps(report);
  const figures = [
    { label: t('analytics.leads'), kind: 'count' as const },
    { label: t('analytics.ventes'), kind: 'count' as const },
    { label: t('analytics.tauxConversion'), kind: 'percent' as const },
    { label: t('analytics.revenus'), kind: 'amount' as const },
  ];
  const figuresOf = (row: { leads: number; conversions: number; conversionRate: number; revenue: number }) => [
    row.leads,
    row.conversions,
    row.leads > 0 ? row.conversionRate : null,
    row.revenue,
  ];

  return {
    summary: {
      title: t('analytics.enBref'),
      columns: [
        { label: t('analytics.nouveauxLeads'), kind: 'count' },
        { label: t('analytics.ventes'), kind: 'count' },
        { label: t('analytics.revenus'), kind: 'amount' },
        { label: t('analytics.tauxConversion'), kind: 'percent' },
      ],
      rows: [[totals.totalLeads, totals.totalConversions, totals.totalRevenue, totals.totalLeads > 0 ? totals.avgConversionRate : null]],
    },
    funnel: {
      title: t('analytics.parcours'),
      columns: [
        { label: t('analytics.etape'), kind: 'text' },
        { label: t('analytics.arrives'), kind: 'count' },
        { label: t('analytics.passage'), kind: 'percent' },
        { label: t('analytics.maintenant'), kind: 'count' },
      ],
      rows: [
        ...steps.path.map((stage) => [stage.stage, stage.reached, stage.fromPrevious, stage.value]),
        ...steps.aside.map((stage) => [stage.stage, null, null, stage.value]),
      ],
    },
    sources: {
      title: t('analytics.sources'),
      columns: [{ label: t('analytics.source'), kind: 'text' }, ...figures, { label: t('analytics.partRevenus'), kind: 'percent' }],
      rows: report.sourceAnalysis.map((row) => [sourceName(row.source), ...figuresOf(row), share(row.revenue, totals.totalRevenue)]),
    },
    users: {
      title: t('analytics.equipe'),
      columns: [
        { label: t('analytics.personne'), kind: 'text' },
        ...figures,
        { label: t('analytics.venteMoyenne'), kind: 'amount' },
        { label: t('analytics.cycle'), kind: 'days' },
      ],
      rows: report.userPerformance.map((row) => [
        personName(row.userName),
        ...figuresOf(row),
        ...(row.conversions > 0 ? [row.avgDealSize, row.avgSalesCycle] : [null, null]),
      ]),
    },
    trends: {
      title: t('analytics.tendances'),
      columns: [{ label: t('analytics.date'), kind: 'text' }, ...figures],
      rows: report.temporalTrends.map((row) => [formatTrendPeriod(row), ...figuresOf(row)]),
    },
  };
}

/** The stages in the order a lead goes through them, then the ones beside the path: lost, and without a stage. */
export function funnelSteps(report: AnalyticsResponse) {
  const path = report.conversionFunnel
    .filter((stage) => stage.reached !== null)
    .sort((a, b) => Number(a.kind === 'won') - Number(b.kind === 'won') || a.order - b.order);

  return {
    path: path.map((stage, index) => ({
      ...stage,
      reached: stage.reached ?? 0,
      fromPrevious: index === 0 ? null : share(stage.reached ?? 0, path[index - 1]?.reached ?? 0),
    })),
    aside: report.conversionFunnel.filter((stage) => stage.reached === null && stage.value > 0),
  };
}

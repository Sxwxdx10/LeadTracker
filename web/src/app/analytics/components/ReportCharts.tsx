'use client';

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getLocale, t } from '@/lib/i18nScreens';
import type { SalesFigures, TemporalTrendData } from '@/types/analytics';
import { formatCell, formatTrendPeriod, type CellKind } from '../report';

/** The leads are the background of what matters, the sales. */
const LEADS = '#9ca3af';
const SALES = '#047857';
const GRID = '#e5e7eb';
const TICK = { fill: '#4b5563', fontSize: 12 };

const tooltip = (kind: CellKind) => (
  <Tooltip
    formatter={(value) => formatCell(value === undefined || value === null ? null : Number(value), kind)}
    cursor={{ fill: '#f3f4f6', stroke: GRID }}
    itemStyle={{ color: '#111827' }}
    labelStyle={{ color: '#111827', fontWeight: 600 }}
    contentStyle={{ borderRadius: 8, borderColor: GRID, fontSize: 13 }}
  />
);
const legend = <Legend iconType="square" formatter={(name) => <span style={{ color: '#4b5563', fontSize: 13 }}>{name}</span>} />;

const NAME_LENGTH = 16;
const shorten = (name: string) => (name.length > NAME_LENGTH ? `${name.slice(0, NAME_LENGTH - 1)}…` : name);

/** Leads and sales of each source or person. */
export function GroupChart({ rows }: { rows: (SalesFigures & { name: string })[] }) {
  return (
    <div style={{ height: rows.length * 52 + 70 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" barGap={2} margin={{ top: 0, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={GRID} vertical horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={TICK} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" width={120} tick={TICK} tickFormatter={shorten} axisLine={false} tickLine={false} />
          {tooltip('count')}
          {legend}
          <Bar dataKey="leads" name={t('analytics.leads')} fill={LEADS} maxBarSize={16} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          <Bar dataKey="conversions" name={t('analytics.ventes')} fill={SALES} maxBarSize={16} radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const toTrendRows = (trends: TemporalTrendData[]) =>
  trends.map((row) => ({ ...row, label: formatTrendPeriod(row), conversionRate: row.leads > 0 ? row.conversionRate : null }));

const timeAxis = <XAxis dataKey="label" tick={TICK} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={24} />;
const grid = <CartesianGrid stroke={GRID} vertical={false} />;
const trendMargin = { top: 8, right: 8, bottom: 0, left: 0 };

export function LeadsAndSalesChart({ trends }: { trends: TemporalTrendData[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={toTrendRows(trends)} barGap={2} margin={trendMargin}>
        {grid}
        {timeAxis}
        <YAxis allowDecimals={false} width={40} tick={TICK} axisLine={false} tickLine={false} />
        {tooltip('count')}
        {legend}
        <Bar dataKey="leads" name={t('analytics.leads')} fill={LEADS} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="conversions" name={t('analytics.ventes')} fill={SALES} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function RevenueChart({ trends }: { trends: TemporalTrendData[] }) {
  const compact = new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1, style: 'currency', currency: 'CAD' });
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={toTrendRows(trends)} margin={trendMargin}>
        {grid}
        {timeAxis}
        <YAxis width={64} tick={TICK} tickFormatter={(value) => compact.format(value)} axisLine={false} tickLine={false} />
        {tooltip('amount')}
        <Bar dataKey="revenue" name={t('analytics.revenus')} fill={SALES} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ConversionRateChart({ trends }: { trends: TemporalTrendData[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={toTrendRows(trends)} margin={trendMargin}>
        {grid}
        {timeAxis}
        <YAxis width={56} domain={[0, 100]} tick={TICK} tickFormatter={(value) => formatCell(value, 'percent')} axisLine={false} tickLine={false} />
        {tooltip('percent')}
        {/* Dots, because a day between two days without any lead has no line */}
        <Line type="linear" dataKey="conversionRate" name={t('analytics.tauxConversion')} stroke={SALES} strokeWidth={2} dot={{ r: 4, fill: SALES, stroke: '#ffffff', strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

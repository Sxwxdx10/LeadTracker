import Link from 'next/link';
import type { AnalyticsResponse } from '@/types/analytics';
import { t } from '@/lib/i18nScreens';
import { formatCell, funnelSteps } from '../report';
import { Panel } from './Panel';

const NUMBER = 'px-2 text-right text-sm tabular-nums';

/** How far the leads went: one bar for each stage, and a link to the leads that are there now. */
export function FunnelView({ report, leadsUrl }: { report: AnalyticsResponse; leadsUrl: (filters: Record<string, string>) => string }) {
  const { path, aside } = funnelSteps(report);
  const total = path[0]?.reached ?? 0;

  const now = ({ stageId, stage, value }: { stageId: string; stage: string; value: number }) => (
    <td className={`${NUMBER} py-2 pr-0`}>
      {value === 0 ? 0 : (
        <Link href={leadsUrl({ stages: stageId })} aria-label={`${t('analytics.voirLeads', { name: stage })} (${value})`} className="font-medium text-brand-800 underline-offset-4 hover:underline">
          {formatCell(value, 'count')}
        </Link>
      )}
    </td>
  );

  return (
    <Panel title={t('analytics.parcours')} note={t('analytics.parcoursAide')}>
      <table className="w-full table-fixed">
        <thead>
          <tr className="text-xs text-gray-600">
            <th scope="col" className="pb-2 text-left font-medium">{t('analytics.etape')}</th>
            <th scope="col" title={t('analytics.arrives')} className="w-16 px-2 pb-2 text-right font-medium sm:w-24">{t('analytics.colonneArrives')}</th>
            <th scope="col" title={t('analytics.passage')} className="w-[4.5rem] px-2 pb-2 text-right font-medium sm:w-24">{t('analytics.colonnePassage')}</th>
            <th scope="col" title={t('analytics.maintenant')} className="w-20 pb-2 pl-2 text-right font-medium sm:w-28">{t('analytics.colonneMaintenant')}</th>
          </tr>
        </thead>
        <tbody>
          {path.map((stage) => (
            <tr key={stage.stageId} className="align-bottom">
              <th scope="row" className="py-2 text-left text-sm font-medium text-gray-900">
                <span className="mb-1 block truncate">{stage.stage}</span>
                <span
                  data-testid="funnel-bar"
                  aria-hidden="true"
                  className="block h-5 rounded-r bg-brand-700"
                  style={{ width: `${total > 0 ? (stage.reached / total) * 100 : 0}%`, minWidth: stage.reached > 0 ? 4 : 0 }}
                />
              </th>
              <td className={`${NUMBER} pb-2 font-semibold text-gray-900`}>{formatCell(stage.reached, 'count')}</td>
              <td className={`${NUMBER} pb-2 text-gray-600`}>{stage.fromPrevious !== null && formatCell(Math.round(stage.fromPrevious), 'percent')}</td>
              {now(stage)}
            </tr>
          ))}
        </tbody>
        {aside.length > 0 && (
          <tbody className="border-t border-gray-200">
            {aside.map((stage) => (
              <tr key={stage.stageId}>
                <th scope="row" colSpan={3} className="truncate py-2 text-left text-sm font-normal text-gray-600">{stage.stage}</th>
                {now(stage)}
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </Panel>
  );
}

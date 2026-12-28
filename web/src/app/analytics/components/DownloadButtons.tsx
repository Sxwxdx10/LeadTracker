'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18nScreens';
import type { AnalyticsResponse } from '@/types/analytics';
import { exportReport, type ReportFormat } from '../exportReport';

export function DownloadButtons({ report, userId, disabled }: { report: AnalyticsResponse | null; userId?: string; disabled: boolean }) {
  const [creating, setCreating] = useState<ReportFormat | null>(null);

  const download = async (format: ReportFormat) => {
    if (!report) return;
    setCreating(format);
    try {
      await exportReport(report, userId, format);
    } catch (error) {
      console.error('Error creating the report file:', error);
      toast.error(t('analytics.telechargementImpossible'));
    } finally {
      setCreating(null);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      {(['pdf', 'excel', 'csv'] as const).map((format) => {
        const name = t(`analytics.${format}`);
        return (
          <Button
            key={format}
            variant="outline"
            size="sm"
            ariaLabel={t('analytics.telecharger', { format: name })}
            disabled={disabled || !report || creating !== null}
            loading={creating === format}
            onClick={() => download(format)}
          >
            {creating !== format && <Download className="mr-2 h-4 w-4" aria-hidden="true" />}
            {name}
          </Button>
        );
      })}
    </div>
  );
}

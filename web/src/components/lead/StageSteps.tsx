'use client';

import { Check } from 'lucide-react';
import { NativeSelect } from '@/components/ui/field';
import { t } from '@/lib/i18nScreens';
import { cn } from '@/lib/utils';
import type { Stage } from '@/types/lead';

interface StageStepsProps {
  stages: Stage[];
  stageId: string;
  onChange: (stageId: string) => void;
  disabled?: boolean;
}

/** Where the lead is on its way, and one click to move it. On a phone, the same thing is a list. */
export function StageSteps({ stages, stageId, onChange, disabled = false }: StageStepsProps) {
  const ordered = [...stages].sort((a, b) => a.order - b.order);
  const current = ordered.findIndex(({ id }) => id === stageId);
  // Beyond this, the names no longer fit side by side
  const fits = ordered.length <= 8;
  const isLost = ordered[current]?.isLostStage ?? false;

  return (
    <>
      <div role="group" aria-label={t('leads.etapes')} className={cn('hidden gap-1', fits && 'md:flex')}>
        {ordered.map((stage, index) => {
          const isPassed = index < current && !isLost;
          return (
            <button
              key={stage.id}
              type="button"
              aria-pressed={index === current}
              disabled={disabled}
              title={stage.name}
              onClick={() => index !== current && onChange(stage.id)}
              className={cn(
                'flex min-w-0 flex-1 items-center justify-center gap-1 border px-3 py-2 text-sm transition-colors first:rounded-l-lg last:rounded-r-lg focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                index === current && !isLost && 'border-brand-700 bg-brand-700 font-semibold text-white',
                index === current && isLost && 'border-red-700 bg-red-700 font-semibold text-white',
                index !== current && isPassed && 'border-brand-200 bg-brand-100 text-brand-900 hover:bg-brand-200',
                index !== current && !isPassed && 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100'
              )}
            >
              {isPassed && <Check className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />}
              <span className="truncate">{stage.name}</span>
            </button>
          );
        })}
      </div>
      <NativeSelect
        aria-label={t('leads.etapeLead')}
        className={cn('border-brand-700 font-semibold text-brand-900', fits ? 'md:hidden' : 'md:max-w-sm')}
        value={stageId}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {ordered.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
      </NativeSelect>
    </>
  );
}

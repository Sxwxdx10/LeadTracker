import React from 'react';
import { FilterPill } from '@/components/ui/FilterPill';
import { Button } from '@/components/ui/button';
import { FilterState } from '@/hooks/useFilterPanel';
import { cn } from '@/lib/utils';
import { leadStatusLabels } from '@/hooks/useDynamicFilterOptions';
import { getLocale, plural, t } from '@/lib/i18nScreens';
import type { Lead } from '@/types/lead';

export interface ActiveFiltersDisplayProps {
  filters: FilterState;
  /** Where the names of the owners come from */
  leads?: Lead[];
  onRemoveFilter: (key: keyof FilterState, value?: string) => void;
  onClearAll: () => void;
  resultsCount?: number;
  className?: string;
}

export function ActiveFiltersDisplay({
  filters,
  leads = [],
  onRemoveFilter,
  onClearAll,
  resultsCount,
  className,
}: ActiveFiltersDisplayProps) {
  const activeFilters = React.useMemo(() => {
    const filtersList: Array<{
      key: keyof FilterState;
      label: string;
      value: string;
      count?: number;
    }> = [];

    // Search term
    if (filters.searchTerm) {
      filtersList.push({
        key: 'searchTerm',
        label: t('leads.recherche'),
        value: filters.searchTerm,
      });
    }

    // Stages
    if (filters.stageIds && filters.stageIds.length > 0) {
      filtersList.push({
        key: 'stageIds',
        label: filters.stageIds.length === 1 ? t('common.etape') : t('leads.etapes'),
        value: filters.stageIds.join(', '),
        count: filters.stageIds.length,
      });
    }

    // Owners
    if (filters.ownerIds && filters.ownerIds.length > 0) {
      filtersList.push({
        key: 'ownerIds',
        label: filters.ownerIds.length === 1 ? t('leads.proprietaire') : t('leads.proprietaires'),
        value: filters.ownerIds.map((id) => leads.find((lead) => lead.assignedUserId === id)?.assignedUserName ?? '…').join(', '),
        count: filters.ownerIds.length,
      });
    }

    // Statuses
    if (filters.statuses && filters.statuses.length > 0) {
      filtersList.push({
        key: 'statuses',
        label: filters.statuses.length === 1 ? t('common.statut') : t('leads.statuts'),
        value: filters.statuses.map((status) => leadStatusLabels[status] ?? status).join(', '),
        count: filters.statuses.length,
      });
    }

    // Companies
    if (filters.companies && filters.companies.length > 0) {
      filtersList.push({
        key: 'companies',
        label: filters.companies.length === 1 ? t('common.entreprise') : t('leads.entreprises'),
        value: filters.companies.join(', '),
        count: filters.companies.length,
      });
    }

    // Date range
    if (filters.dateRange.from || filters.dateRange.to) {
      const fromDate = filters.dateRange.from 
        ? new Date(filters.dateRange.from).toLocaleDateString(getLocale())
        : t('leads.debut');
      const toDate = filters.dateRange.to 
        ? new Date(filters.dateRange.to).toLocaleDateString(getLocale())
        : t('leads.fin');
      
      filtersList.push({
        key: 'dateRange',
        label: t('leads.periode'),
        value: `${fromDate} - ${toDate}`,
      });
    }

    // Value range
    if (filters.valueRange.min !== undefined || filters.valueRange.max !== undefined) {
      const min = filters.valueRange.min?.toLocaleString(getLocale()) || '0';
      const max = filters.valueRange.max?.toLocaleString(getLocale()) || '∞';
      
      filtersList.push({
        key: 'valueRange',
        label: t('common.valeur'),
        value: t('leads.montantEntre', { min, max }),
      });
    }

    // Probability range
    if (filters.probabilityRange.min !== undefined || filters.probabilityRange.max !== undefined) {
      const min = filters.probabilityRange.min || 0;
      const max = filters.probabilityRange.max || 100;
      
      filtersList.push({
        key: 'probabilityRange',
        label: t('common.probabilite2'),
        value: `${min}% - ${max}%`,
      });
    }

    return filtersList;
  }, [filters, leads]);

  const hasActiveFilters = activeFilters.length > 0;

  if (!hasActiveFilters) {
    return null;
  }

  return (
    <div role="group" aria-label={t('leads.filtresActifs')} className={cn('flex flex-wrap items-center gap-2 text-sm', className)}>
      {activeFilters.map((filter) => (
        <FilterPill
          key={`${filter.key}-${filter.value}`}
          label={filter.label}
          {...(filter.count !== undefined && { count: filter.count })}
          variant="primary"
          size="sm"
          onRemove={() => onRemoveFilter(filter.key)}
        />
      ))}
      {resultsCount !== undefined && (
        <span className="text-gray-600">{t('leads.resultat3', { resultsCount, s: plural(resultsCount) })}</span>
      )}
      {activeFilters.length > 1 && (
        <Button variant="ghost" size="sm" onClick={onClearAll}>{t('leads.effacerTout')}</Button>
      )}
    </div>
  );
}

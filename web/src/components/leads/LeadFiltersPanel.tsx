import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { StarIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { MoreFields } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SimpleSelect } from '@/components/ui/SimpleSelect';
import { FilterPill } from '@/components/ui/FilterPill';
import { useFocusTrap, useEscapeKey } from '@/hooks/useKeyboardNavigation';
import { FilterState } from '@/hooks/useFilterPanel';
import { SavedFilter } from '@/hooks/useSavedFilters';
import { useDynamicFilterOptions } from '@/hooks/useDynamicFilterOptions';
import { Lead, Stage } from '@/types/lead';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18nScreens';

export interface LeadFiltersPanelProps {
  isOpen: boolean;
  onClose: () => void;
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
  onApply: () => void;
  onReset: () => void;
  savedFilters?: SavedFilter[];
  onLoadSavedFilter?: (filter: SavedFilter) => void;
  onSaveFilter?: (name: string, isFavorite: boolean) => void;
  leads?: Lead[]; // Tous les leads, sans les filtres, pour en extraire les choix
  currentUserId?: string | undefined;
  stages?: Stage[]; // Ajouter les stages pour la logique Kanban
  className?: string;
}

const numberOf = (text: string) => (text ? Number(text) : undefined);

interface RangeProps {
  label: string;
  type?: 'number' | 'date';
  from?: string | number | undefined;
  to?: string | number | undefined;
  onChange: (from: string, to: string) => void;
}

/** From one value to another. Either side may stay empty. */
function Range({ label, type = 'number', from = '', to = '', onChange }: RangeProps) {
  const limits = type === 'number' ? { min: 0 } : {};
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-gray-700">{label}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Input type={type} {...limits} aria-label={`${label}, ${t('leads.debut')}`} placeholder={t('leads.min')} value={from} onChange={(event) => onChange(event.target.value, String(to))} />
        <Input type={type} {...limits} aria-label={`${label}, ${t('leads.fin')}`} placeholder={t('leads.max')} value={to} onChange={(event) => onChange(String(from), event.target.value)} />
      </div>
    </fieldset>
  );
}

export function LeadFiltersPanel({
  isOpen,
  onClose,
  filters,
  onFiltersChange,
  onApply,
  onReset,
  savedFilters = [],
  onLoadSavedFilter,
  onSaveFilter,
  leads = [],
  stages = [],
  currentUserId,
  className,
}: LeadFiltersPanelProps) {
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveFilterName, setSaveFilterName] = useState('');
  const [saveAsFavorite, setSaveAsFavorite] = useState(false);
  
  // Extraire les options de filtres dynamiquement depuis les données des leads
  const filterOptions = useDynamicFilterOptions(leads, stages);
  
  const containerRef = useFocusTrap(isOpen);
  useEscapeKey(onClose, isOpen);

  // Animation variants
  const backdropVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1 },
  };

  const panelVariants = {
    hidden: { 
      x: '100%',
      opacity: 0,
    },
    visible: { 
      x: 0,
      opacity: 1,
      transition: {
        type: 'spring' as const,
        damping: 25,
        stiffness: 200,
      },
    },
    exit: {
      x: '100%',
      opacity: 0,
      transition: {
        duration: 0.2,
      },
    },
  };

  const handleFilterChange = <K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const handleMultiSelectChange = (key: keyof FilterState, values: string | string[]) => {
    const arrayValues = Array.isArray(values) ? values : [values];
    handleFilterChange(key, arrayValues as any);
  };

  const handleSaveFilter = () => {
    if (saveFilterName.trim() && onSaveFilter) {
      onSaveFilter(saveFilterName.trim(), saveAsFavorite);
      setSaveFilterName('');
      setSaveAsFavorite(false);
      setShowSaveModal(false);
    }
  };

  const hasActiveFilters = Object.values(filters).some(value => {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object' && value !== null) {
      return Object.values(value).some(v => v !== undefined && v !== '');
    }
    return value !== '' && value !== undefined;
  });

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              variants={backdropVariants}
              initial="hidden"
              animate="visible"
              exit="hidden"
              className="fixed inset-0 bg-black/50 z-40"
              onClick={onClose}
            />

            {/* Panel */}
            <motion.div
              ref={containerRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="lead-filters-title"
              variants={panelVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className={cn(
                'fixed top-0 right-0 h-full w-full max-w-md bg-white shadow-2xl z-50',
                'flex flex-col',
                className
              )}
            >
              <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
                <h2 id="lead-filters-title" className="text-lg font-semibold text-gray-900">{t('common.filtres')}</h2>
                <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label={t('common.close')} className="h-8 w-8">
                  <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>

              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
                <div className="flex flex-wrap gap-2">
                  {currentUserId && (
                    <FilterPill label={t('leads.mesLeads')} variant="outline" size="sm" onClick={() => handleMultiSelectChange('ownerIds', [currentUserId])} />
                  )}
                  <FilterPill label={t('common.qualifies')} variant="outline" size="sm" onClick={() => handleMultiSelectChange('statuses', ['Qualified'])} />
                  <FilterPill
                    label={t('leads.fortPotentiel')}
                    variant="outline"
                    size="sm"
                    onClick={() => onFiltersChange({ ...filters, valueRange: { min: 50000 }, probabilityRange: { min: 75 } })}
                  />
                  {savedFilters.map((filter) => (
                    <FilterPill
                      key={filter.id}
                      label={filter.name}
                      size="sm"
                      icon={filter.isFavorite ? <StarIcon className="h-3 w-3" aria-hidden="true" /> : undefined}
                      onClick={() => onLoadSavedFilter?.(filter)}
                    />
                  ))}
                </div>

                <SimpleSelect
                  label={t('leads.etapes')}
                  value={filters.stageIds}
                  onChange={(values) => handleMultiSelectChange('stageIds', values)}
                  options={filterOptions.stages}
                  placeholder={t('leads.toutes')}
                  multiple
                />

                <MoreFields label={t('leads.autresFiltres')}>
                  <SimpleSelect
                    label={t('leads.proprietaires')}
                    value={filters.ownerIds}
                    onChange={(values) => handleMultiSelectChange('ownerIds', values)}
                    options={filterOptions.users}
                    placeholder={t('leads.tous')}
                    multiple
                  />
                  <SimpleSelect
                    label={t('leads.entreprises')}
                    value={filters.companies}
                    onChange={(values) => handleMultiSelectChange('companies', values)}
                    options={filterOptions.companies}
                    placeholder={t('leads.toutes')}
                    multiple
                  />
                  <Range
                    label={t('leads.periodeCreation')}
                    type="date"
                    from={filters.dateRange.from}
                    to={filters.dateRange.to}
                    onChange={(from, to) => handleFilterChange('dateRange', { from, to } as FilterState['dateRange'])}
                  />
                  <Range
                    label={t('common.valeurEstimee')}
                    from={filters.valueRange.min}
                    to={filters.valueRange.max}
                    onChange={(min, max) => handleFilterChange('valueRange', { min: numberOf(min), max: numberOf(max) } as FilterState['valueRange'])}
                  />
                  <Range
                    label={t('leads.probabilitePourcent')}
                    from={filters.probabilityRange.min}
                    to={filters.probabilityRange.max}
                    onChange={(min, max) => handleFilterChange('probabilityRange', { min: numberOf(min), max: numberOf(max) } as FilterState['probabilityRange'])}
                  />
                </MoreFields>
              </div>

              <div className="border-t border-gray-200 px-6 py-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onReset}
                    >
                      {t('common.reset')}
                    </Button>
                    {hasActiveFilters && onSaveFilter && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowSaveModal(true)}
                      >
                        {t('common.sauvegarder')}
                      </Button>
                    )}
                  </div>
                  <Button
                    onClick={onApply}
                   
                  >
                    {t('leads.appliquer')}
                  </Button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Save Filter Modal */}
      <AnimatePresence>
        {showSaveModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4"
            onClick={() => setShowSaveModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-lg p-6 w-full max-w-md shadow-2xl"
              onClick={(e: React.MouseEvent<HTMLDivElement>) => e.stopPropagation()}
            >
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                {t('leads.sauvegarderFiltre')}
              </h3>
              
              <div className="space-y-4">
                <Input
                  placeholder={t('leads.nomFiltre')}
                  value={saveFilterName}
                  onChange={(e) => setSaveFilterName(e.target.value)}
                />
                
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAsFavorite}
                    onChange={(e) => setSaveAsFavorite(e.target.checked)}
                    className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span className="text-sm text-gray-700">
                    {t('leads.definirCommeFavori')}
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-3 mt-6">
                <Button
                  variant="outline"
                  onClick={() => setShowSaveModal(false)}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  onClick={handleSaveFilter}
                  disabled={!saveFilterName.trim()}
                 
                >
                  {t('common.sauvegarder')}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

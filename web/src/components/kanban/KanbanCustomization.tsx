'use client';

import React from 'react';
import { KanbanCustomization as KanbanCustomizationType } from '@/types/kanban';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useKanbanStore } from '@/stores/kanbanStore';
import { AdjustmentsHorizontalIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { t } from '@/lib/i18nScreens';

const cardSizeLabels = {
  get small() { return t('kanban.petite'); },
  get medium() { return t('common.moyenne'); },
  get large() { return t('kanban.grande'); },
};

interface KanbanCustomizationProps {
  onCustomizationChange?: (customization: KanbanCustomizationType) => void;
}

export function KanbanCustomization({ onCustomizationChange }: KanbanCustomizationProps) {
  const { customization, setCustomization } = useKanbanStore();

  // Initialize with defaults if not set
  const currentCustomization = {
    showMetrics: customization.showMetrics ?? false,
    showTaskCount: customization.showTaskCount ?? true,
    showOverdue: customization.showOverdue ?? true,
    showAssignedUser: customization.showAssignedUser ?? true,
    cardSize: customization.cardSize ?? 'medium',
    colorScheme: customization.colorScheme ?? 'default',
    columnWidth: customization.columnWidth ?? 320,
    maxLeadsPerColumn: customization.maxLeadsPerColumn ?? 50,
  };

  const handleCustomizationChange = (key: keyof KanbanCustomizationType, value: any) => {
    const newCustomization = { ...currentCustomization, [key]: value };
    setCustomization(newCustomization);
    if (onCustomizationChange) {
      onCustomizationChange(newCustomization as KanbanCustomizationType);
    }
  };

  const resetCustomization = () => {
    const defaultCustomization: Partial<KanbanCustomizationType> = {
      showMetrics: currentCustomization.showMetrics,
      showTaskCount: true,
      showOverdue: true,
      showAssignedUser: true,
      cardSize: 'medium',
      colorScheme: 'default',
      columnWidth: 320,
      maxLeadsPerColumn: 50,
    };
    setCustomization(defaultCustomization);
    if (onCustomizationChange) {
      onCustomizationChange(defaultCustomization as KanbanCustomizationType);
    }
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <AdjustmentsHorizontalIcon className="h-5 w-5 text-gray-600" />
          <h3 className="text-sm font-semibold text-gray-900">
            {t('kanban.personnalisation')}
          </h3>
        </div>
        
        <div className="flex items-center space-x-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={resetCustomization}
            className="text-gray-500 hover:text-gray-700"
          >
            <XMarkIcon className="h-4 w-4 mr-1" />
            {t('common.reset')}
          </Button>
          
        </div>
      </div>

      {/* Basic Customization */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {/* Card Size */}
        <div>
          <Label className="text-xs text-gray-600 mb-2 block">
            {t('kanban.tailleCartes')}
          </Label>
          <select
            value={currentCustomization.cardSize}
            onChange={(e) => handleCustomizationChange('cardSize', e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="small">{cardSizeLabels.small}</option>
            <option value="medium">{cardSizeLabels.medium}</option>
            <option value="large">{cardSizeLabels.large}</option>
          </select>
        </div>

        {/* Column Width */}
        <div>
          <Label className="text-xs text-gray-600 mb-2 block">
            {t('kanban.largeurColonnesPx')}
          </Label>
          <input
            type="number"
            min="250"
            max="500"
            step="10"
            value={currentCustomization.columnWidth}
            onChange={(e) => handleCustomizationChange('columnWidth', Number(e.target.value))}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        {/* Max Leads per Column */}
        <div>
          <Label className="text-xs text-gray-600 mb-2 block">
            {t('kanban.maxLeadsColonne')}
          </Label>
          <input
            type="number"
            min="10"
            max="100"
            step="10"
            value={currentCustomization.maxLeadsPerColumn}
            onChange={(e) => handleCustomizationChange('maxLeadsPerColumn', Number(e.target.value))}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>
      </div>

    </div>
  );
}

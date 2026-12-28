'use client';

import React from 'react';
import { ViewType, VIEW_CONFIGS } from '@/types/views';
import { cn } from '@/lib/utils';
import { Squares2X2Icon, TableCellsIcon, ChartBarIcon, CalendarIcon } from '@heroicons/react/24/outline';
import { t } from '@/lib/i18nScreens';

interface ViewSelectorProps {
  currentView: ViewType;
  onViewChange: (view: ViewType) => void;
  className?: string;
}

const iconMap = {
  kanban: Squares2X2Icon,
  table: TableCellsIcon,
  timeline: ChartBarIcon,
  calendar: CalendarIcon,
};

export function ViewSelector({ currentView, onViewChange, className }: ViewSelectorProps) {
  return (
    <div className={cn(
      "flex max-w-full items-center h-10 bg-gray-200/60 rounded-md p-1",
      className
    )}>
      {VIEW_CONFIGS.map((config) => {
        const Icon = iconMap[config.type];
        
        return (
          <button
            key={config.id}
            onClick={() => onViewChange(config.type)}
            className={cn(
              "flex items-center h-8 gap-2 px-2 rounded sm:px-2.5 transition-all duration-200",
                            currentView === config.type
                ? "bg-white text-brand-800 font-medium"
                : "text-gray-600 hover:text-gray-900"
            )}
            title={config.description}
            aria-label={t('views.basculerVersVue', { name: config.name })}
            aria-pressed={currentView === config.type}
          >
            <Icon className="h-4 w-4" />
            <span className="hidden text-sm lg:inline">{config.name}</span>
          </button>
        );
      })}
    </div>
  );
}

// Quick view switcher (icon only)
export function ViewSwitcher({ currentView, onViewChange }: ViewSelectorProps) {
  return (
    <div className="flex items-center space-x-1">
      {VIEW_CONFIGS.map((config) => {
        const Icon = iconMap[config.type];
        
        return (
          <button
            key={config.id}
            onClick={() => onViewChange(config.type)}
            className={cn(
              "p-2 rounded-md transition-all duration-200",
              "hover:bg-gray-200",
              currentView === config.type
                ? "bg-brand-100 text-brand-600"
                : "text-gray-600 hover:text-gray-900"
            )}
            title={config.name}
            aria-label={t('views.basculerVersVue', { name: config.name })}
          >
            <Icon className="h-5 w-5" />
          </button>
        );
      })}
    </div>
  );
}


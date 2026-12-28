'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { plural, t } from '@/lib/i18nScreens';
import { cn, formatAmount } from '@/lib/utils';
import type { KanbanColumn as KanbanColumnType, KanbanLead } from '@/types/kanban';
import { KanbanCard } from './KanbanCard';

interface KanbanColumnProps {
  column: KanbanColumnType;
  leads: KanbanLead[];
  isOver?: boolean;
  cardSize?: 'small' | 'medium' | 'large';
  /** In pixels. Without one, the columns share the width of the page. */
  columnWidth?: number | undefined;
  maxLeadsPerColumn?: number;
  onLeadSelect?: (leadId: string, selected: boolean) => void;
  showSelectCheckboxes?: boolean;
}

export function KanbanColumnComponent({
  column,
  leads,
  isOver = false,
  cardSize = 'medium',
  columnWidth,
  maxLeadsPerColumn = 50,
  onLeadSelect,
  showSelectCheckboxes = false,
}: KanbanColumnProps) {
  const { setNodeRef } = useDroppable({ id: column.id, data: { type: 'column', column } });
  const shown = leads.slice(0, maxLeadsPerColumn);
  const hidden = leads.length - shown.length;
  const isEmpty = leads.length === 0;

  return (
    <div
      className={cn('flex flex-col', columnWidth ? 'flex-shrink-0' : isEmpty ? 'min-w-[9rem] flex-[0.6]' : 'min-w-[13.5rem] flex-1')}
      style={columnWidth ? { width: `${columnWidth}px` } : undefined}
      data-testid="kanban-column"
    >
      <div className="mb-2 flex items-center gap-2 px-1 text-sm">
        <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: column.color }} aria-hidden="true" />
        <h3 className="truncate font-semibold text-gray-900">{column.name}</h3>
        <span className="tabular-nums text-gray-600">{leads.length}</span>
        {column.totalValue > 0 && <span className="ml-auto whitespace-nowrap tabular-nums text-gray-600">{formatAmount(column.totalValue, 0)}</span>}
      </div>

      <div
        ref={setNodeRef}
        className={cn(
          'min-h-[16rem] flex-1 space-y-2 rounded-lg border-2 border-dashed p-1.5 transition-colors',
          isOver ? 'border-brand-600 bg-brand-50' : 'border-transparent bg-gray-200/50'
        )}
      >
        <SortableContext items={shown.map((lead) => lead.id)} strategy={verticalListSortingStrategy}>
          {shown.map((lead) => (
            <KanbanCard key={lead.id} lead={lead} cardSize={cardSize} onSelect={onLeadSelect} showSelectCheckbox={showSelectCheckboxes} />
          ))}
        </SortableContext>
        {isEmpty && <p className="py-6 text-center text-sm text-gray-600">{t('kanban.aucun')}</p>}
        {hidden > 0 && (
          <p className="px-2 py-1 text-center text-xs text-gray-600">
            {t('kanban.limiteAtteinteLeadMasque', { count: hidden, s: plural(hidden), s2: plural(hidden) })}
          </p>
        )}
      </div>
    </div>
  );
}

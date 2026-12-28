'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { t } from '@/lib/i18nScreens';
import { formatDue } from '@/lib/taskLabels';
import { cn, formatAmount } from '@/lib/utils';
import type { KanbanLead } from '@/types/kanban';

interface KanbanCardProps {
  lead: KanbanLead;
  isDragging?: boolean;
  cardSize?: 'small' | 'medium' | 'large';
  /** What a click does. By default, it opens the page of the lead. */
  onOpen?: ((lead: KanbanLead) => void) | undefined;
  onSelect?: ((leadId: string, selected: boolean) => void) | undefined;
  /** Several leads are being chosen: a click selects */
  showSelectCheckbox?: boolean | undefined;
}

const sizes = {
  small: 'p-2 text-xs',
  medium: 'p-3 text-sm',
  large: 'p-4 text-base',
};

/** A lead on the board: who, how much, what is next. Click to open it, drag to change its stage. */
export function KanbanCard({ lead, isDragging = false, cardSize = 'medium', onOpen, onSelect, showSelectCheckbox = false }: KanbanCardProps) {
  const router = useRouter();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging: isBeingMoved } = useSortable({ id: lead.id });
  const isOpen = !['Won', 'Lost', 'Cancelled'].includes(lead.status);
  const nextTask = lead.nextTaskDueDate;
  const about = [lead.contactName, lead.company].filter((text) => text && text !== lead.title).join(', ');

  const open = () => (onOpen ? onOpen(lead) : router.push(`/leads/${lead.id}`));
  const select = () => onSelect?.(lead.id, !lead.isSelected);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="kanban-card"
      {...attributes}
      {...listeners}
      aria-label={t('leads.ouvrirLead', { title: lead.title })}
      onClick={(event) => ((showSelectCheckbox || event.ctrlKey || event.metaKey) && onSelect ? select() : open())}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) open();
      }}
      className={cn(
        'cursor-pointer rounded-md border border-gray-200 bg-white transition-shadow hover:border-gray-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600',
        (isDragging || isBeingMoved) && 'cursor-grabbing shadow-xl',
        isBeingMoved && !isDragging && 'opacity-40',
        lead.isSelected && 'border-brand-700 ring-1 ring-brand-700',
        sizes[cardSize]
      )}
    >
      <div className="flex items-start gap-2">
        {showSelectCheckbox && (
          <input
            type="checkbox"
            aria-label={lead.title}
            checked={lead.isSelected ?? false}
            onChange={select}
            onClick={(event) => event.stopPropagation()}
            className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-700 focus:ring-brand-600"
          />
        )}
        <h4 className="min-w-0 flex-1 truncate font-semibold text-gray-900" title={lead.title}>{lead.title}</h4>
        {lead.status === 'Won' && <CheckCircleIcon className="h-4 w-4 flex-shrink-0 text-green-500" aria-label={t('common.gagne')} />}
      </div>
      {about && cardSize !== 'small' && <p className="truncate text-gray-600">{about}</p>}
      {(Boolean(lead.estimatedValue) || isOpen) && (
        <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {Boolean(lead.estimatedValue) && <span className="font-medium tabular-nums text-gray-900">{formatAmount(lead.estimatedValue ?? 0, 0)}</span>}
          {isOpen && (nextTask ? (
            <time dateTime={nextTask} title={t('kanban.prochaineTache')} className={cn('text-xs', new Date(nextTask) < new Date() ? 'font-medium text-red-700' : 'text-gray-600')}>
              {formatDue(nextTask)}
            </time>
          ) : (
            <span className="rounded-full bg-gold-100 px-2 py-0.5 text-xs font-semibold text-gold-800">{t('kanban.aPlanifier')}</span>
          ))}
        </p>
      )}
    </div>
  );
}

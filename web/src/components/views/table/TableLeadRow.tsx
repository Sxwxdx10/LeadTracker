'use client';

import React from 'react';
import { t } from '@/lib/i18nScreens';
import { cn } from '@/lib/utils';
import type { Lead } from '@/types/lead';
import type { TableColumnConfig } from '@/types/views';
import { EditableTableCell } from './EditableTableCell';

export interface TableLeadRowProps {
  lead: Lead;
  columns: TableColumnConfig[];
  editingCell: { rowId: string; columnId: string } | null;
  onCellEdit: (leadId: string, columnId: string, value: any) => void;
  onStartEdit: (rowId: string, columnId: string) => void;
  onCancelEdit: () => void;
  onLeadClick?: ((lead: Lead) => void) | undefined;
  onLeadDelete?: ((leadId: string) => Promise<void>) | undefined;
}

/** A lead of the table, alone or in a group. */
export function TableLeadRow({ lead, columns, editingCell, onCellEdit, onStartEdit, onCancelEdit, onLeadClick, onLeadDelete }: TableLeadRowProps) {
  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50">
      {columns.map((column) => (
        <td
          key={column.id}
          className={cn('px-3 py-2', column.align === 'right' && 'text-right', column.align === 'center' && 'text-center')}
          style={{ minWidth: column.minWidth, width: column.width }}
        >
          <EditableTableCell
            lead={lead}
            column={column}
            isEditing={editingCell?.rowId === lead.id && editingCell?.columnId === column.id}
            onEdit={(value) => onCellEdit(lead.id, column.id, value)}
            onStartEdit={() => onStartEdit(lead.id, column.id)}
            onCancelEdit={onCancelEdit}
          />
        </td>
      ))}
      <td className="whitespace-nowrap px-3 py-2 text-right text-sm">
        {onLeadClick && (
          <button type="button" onClick={() => onLeadClick(lead)} className="rounded px-2 py-1 font-medium text-brand-800 hover:bg-brand-50">
            {t('common.view')}
          </button>
        )}
        {onLeadDelete && (
          <button type="button" onClick={() => void onLeadDelete(lead.id)} className="rounded px-2 py-1 text-gray-600 hover:bg-red-50 hover:text-red-700">
            {t('common.delete')}
          </button>
        )}
      </td>
    </tr>
  );
}

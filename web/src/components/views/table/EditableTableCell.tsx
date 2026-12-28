'use client';

import React, { useState, useRef, useEffect } from 'react';
import { TableColumnConfig } from '@/types/views';
import { Lead } from '@/types/lead';
import { formatDate } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { CheckIcon, XMarkIcon, PencilIcon } from '@heroicons/react/24/outline';
import { getLocale, t } from '@/lib/i18nScreens';

interface EditableTableCellProps {
  lead: Lead;
  column: TableColumnConfig;
  isEditing: boolean;
  onEdit: (value: any) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
}

export function EditableTableCell({
  lead,
  column,
  isEditing,
  onEdit,
  onStartEdit,
  onCancelEdit
}: EditableTableCellProps) {
  const [editValue, setEditValue] = useState<any>('');
  const inputRef = useRef<HTMLInputElement | HTMLSelectElement>(null);

  const leadValue = (lead as any)[column.field];

  useEffect(() => {
    if (isEditing && inputRef.current) {
      setEditValue(leadValue || '');
      inputRef.current.focus();
      // Only call select() for input elements (not select dropdowns)
      if (inputRef.current instanceof HTMLInputElement && 'select' in inputRef.current) {
        inputRef.current.select();
      }
    }
  }, [isEditing, leadValue]);

  const handleSave = () => {
    let processedValue: any = editValue;

    // Convert based on type
    if (column.type === 'number') {
      processedValue = Number(editValue) || 0;
    } else if (column.type === 'date') {
      processedValue = editValue || null;
    }

    onEdit(processedValue);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSave();
    } else if (e.key === 'Escape') {
      onCancelEdit();
    }
  };

  // Render based on column type
  const renderValue = () => {
    if (column.formatter && leadValue !== undefined && leadValue !== null) {
      return column.formatter(leadValue);
    }

    switch (column.type) {
      case 'number':
        return leadValue?.toLocaleString(getLocale()) || '-';
      
      case 'date':
        return leadValue ? formatDate(leadValue) : '-';
      
      case 'choice': {
        const color = column.options?.find((option) => option.value === leadValue)?.color;
        return (
          <span className="flex items-center gap-2">
            {color && <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />}
            {column.textOf?.(lead) || '-'}
          </span>
        );
      }

      case 'text':
      default:
        return (column.textOf ? column.textOf(lead) : leadValue) || '-';
    }
  };

  if (!column.editable) {
    return (
      <div className="min-h-[24px] flex items-center">
        {renderValue()}
      </div>
    );
  }

  if (isEditing) {
    return (
      <div className="flex items-center gap-1">
        {column.type === 'number' ? (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement | null>}
            type="number"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            className="px-2 py-1 border border-brand-500 rounded text-sm w-full focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        ) : column.type === 'date' ? (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement | null>}
            type="date"
            value={editValue || ''}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            className="px-2 py-1 border border-brand-500 rounded text-sm w-full focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        ) : column.type === 'choice' ? (
          <select
            ref={inputRef as React.RefObject<HTMLSelectElement | null>}
            aria-label={column.label}
            value={editValue || ''}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            className="px-2 py-1 border border-brand-500 rounded text-sm w-full focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            {column.options?.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        ) : (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement | null>}
            type="text"
            value={editValue || ''}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={handleKeyDown}
            className="px-2 py-1 border border-brand-500 rounded text-sm w-full focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        )}

        <button
          onClick={handleSave}
          className="p-1 text-green-600 hover:bg-green-50 rounded"
          aria-label={t('common.save')}
        >
          <CheckIcon className="h-4 w-4" />
        </button>

        <button
          onClick={onCancelEdit}
          className="p-1 text-red-600 hover:bg-red-50 rounded"
          aria-label={t('common.cancel')}
        >
          <XMarkIcon className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={onStartEdit}
      className="min-h-[24px] flex items-center cursor-pointer hover:bg-brand-50 rounded px-1 -mx-1 group"
    >
      <span className={cn('flex-1', (column.type === 'date' || column.type === 'number') && 'whitespace-nowrap')}>{renderValue()}</span>
      <PencilIcon className="h-3 w-3 text-gray-400 opacity-0 group-hover:opacity-100 ml-2" />
    </div>
  );
}


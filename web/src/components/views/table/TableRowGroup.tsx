'use client';

import React from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { plural, t } from '@/lib/i18nScreens';
import type { Lead } from '@/types/lead';
import { TableLeadRow, type TableLeadRowProps } from './TableLeadRow';

interface TableRowGroupProps extends Omit<TableLeadRowProps, 'lead'> {
  groupKey: string;
  leads: Lead[];
  isExpanded: boolean;
  onToggle: () => void;
}

export function TableRowGroup({ groupKey, leads, isExpanded, onToggle, ...row }: TableRowGroupProps) {
  const Chevron = isExpanded ? ChevronDownIcon : ChevronRightIcon;
  return (
    <>
      <tr className="border-b border-gray-200 bg-gray-100">
        <td colSpan={row.columns.length + 1} className="p-1">
          <button type="button" aria-expanded={isExpanded} onClick={onToggle} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-gray-200">
            <Chevron className="h-4 w-4 text-gray-600" aria-hidden="true" />
            <span className="font-semibold text-gray-900">{groupKey}</span>
            <span className="text-gray-600">{t('views.lead2', { count: leads.length, s: plural(leads.length) })}</span>
          </button>
        </td>
      </tr>
      {isExpanded && leads.map((lead) => <TableLeadRow key={lead.id} lead={lead} {...row} />)}
    </>
  );
}

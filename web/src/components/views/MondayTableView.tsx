'use client';

import React, { useState, useMemo } from 'react';
import { DndContext, closestCenter, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy } from '@dnd-kit/sortable';
import { Lead, Stage } from '@/types/lead';
import { TableColumnConfig } from '@/types/views';
import { TableLeadRow } from './table/TableLeadRow';
import { TableColumnHeader } from './table/TableColumnHeader';
import { TableRowGroup } from './table/TableRowGroup';
import { stageColor } from '@/lib/stageColor';
import { formatAmount, formatDate } from '@/lib/utils';
import Pagination from '@/components/ui/pagination';
import { plural, t } from '@/lib/i18nScreens';

interface MondayTableViewProps {
  leads: Lead[];
  /** The stages that a lead can be moved to */
  stages?: Stage[];
  onLeadClick?: (lead: Lead) => void;
  onLeadUpdate?: (leadId: string, updates: Partial<Lead>) => Promise<void>;
  onLeadDelete?: (leadId: string) => Promise<void>;
  // Pagination props
  totalCount?: number;
  currentPage?: number;
  totalPages?: number;
  hasNextPage?: boolean;
  hasPreviousPage?: boolean;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSize?: number;
  // Sort props for server-side sorting
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
  onSortChange?: (sortBy: string, sortDirection: 'asc' | 'desc') => void;
}

// Default columns configuration
const defaultColumns: TableColumnConfig[] = [
  {
    id: 'title',
    get label() { return t('common.lead'); },
    type: 'text',
    field: 'title',
    width: 250,
    minWidth: 150,
    maxWidth: 400,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: true,
    visible: true,
    align: 'left'
  },
  {
    id: 'contact',
    get label() { return t('views.contact'); },
    type: 'text',
    field: 'firstName',
    textOf: (lead) => `${lead.firstName || ''} ${lead.lastName || ''}`.trim(),
    width: 200,
    minWidth: 120,
    maxWidth: 300,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: false,
    visible: true,
    align: 'left'
  },
  {
    id: 'company',
    get label() { return t('common.entreprise'); },
    type: 'text',
    field: 'company',
    width: 180,
    minWidth: 120,
    maxWidth: 300,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: true,
    visible: true,
    align: 'left'
  },
  {
    id: 'stage',
    get label() { return t('common.etape'); },
    type: 'choice',
    field: 'stageId',
    textOf: (lead) => lead.stage?.name ?? lead.stageName ?? '',
    width: 160,
    minWidth: 100,
    maxWidth: 200,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: true,
    visible: true,
    align: 'left'
  },
  {
    id: 'estimatedValue',
    get label() { return t('common.valeur'); },
    type: 'number',
    field: 'estimatedValue',
    width: 120,
    minWidth: 100,
    maxWidth: 200,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: true,
    visible: true,
    align: 'right',
    formatter: (value) => formatAmount(value as number, Number.isInteger(value) ? 0 : 2)
  },
  {
    id: 'probability',
    get label() { return t('common.probabilite2'); },
    type: 'number',
    field: 'probability',
    width: 120,
    minWidth: 100,
    maxWidth: 150,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: true,
    visible: true,
    align: 'center',
    formatter: (value) => `${value}%`
  },
  {
    id: 'expectedCloseDate',
    get label() { return t('common.datePrevue'); },
    type: 'date',
    field: 'expectedCloseDate',
    width: 140,
    minWidth: 120,
    maxWidth: 200,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: true,
    visible: true,
    align: 'left',
    formatter: (value) => formatDate(value as string)
  },
  {
    id: 'createdAt',
    get label() { return t('views.cree'); },
    type: 'date',
    field: 'createdAt',
    width: 140,
    minWidth: 120,
    maxWidth: 200,
    resizable: true,
    sortable: true,
    filterable: true,
    editable: false,
    visible: false,
    align: 'left',
    formatter: (value) => formatDate(value as string)
  }
];

/** What the table shows: a filter or a group works with the words on the screen. */
const shownValue = (lead: Lead, column: TableColumnConfig) => column.textOf?.(lead) ?? (lead as any)[column.field];

export function MondayTableView({
  leads,
  stages = [],
  onLeadClick,
  onLeadUpdate,
  onLeadDelete,
  totalCount,
  currentPage = 1,
  totalPages = 1,
  hasNextPage: _hasNextPage = false,
  hasPreviousPage: _hasPreviousPage = false,
  onPageChange,
  onPageSizeChange: _onPageSizeChange,
  pageSize = 25,
  sortBy: serverSortBy,
  sortDirection: serverSortDirection,
  onSortChange
}: MondayTableViewProps) {
  const [columns, setColumns] = useState<TableColumnConfig[]>(defaultColumns);
  // Use server-side sort if provided, otherwise use local state
  const sortConfig = serverSortBy && serverSortDirection 
    ? { field: serverSortBy, direction: serverSortDirection }
    : null;
  const [localSortConfig, setLocalSortConfig] = useState<{ field: string; direction: 'asc' | 'desc' } | null>(null);
  
  // Determine which sort config to use
  const effectiveSortConfig = sortConfig || localSortConfig;
  const [groupingField, setGroupingField] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [columnFilters, setColumnFilters] = useState<Record<string, any>>({});
  const [editingCell, setEditingCell] = useState<{ rowId: string; columnId: string } | null>(null);

  // Handle column reordering
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    
    if (!over || active.id === over.id) return;

    setColumns((prev) => {
      const oldIndex = prev.findIndex(col => col.id === active.id);
      const newIndex = prev.findIndex(col => col.id === over.id);
      
      if (oldIndex === -1 || newIndex === -1) return prev;
      
      const newColumns = [...prev];
      const [removed] = newColumns.splice(oldIndex, 1);
      if (removed) {
        newColumns.splice(newIndex, 0, removed);
      }
      
      return newColumns;
    });
  };

  // Handle sorting
  const handleSort = (field: string) => {
    const currentField = effectiveSortConfig?.field;
    const currentDirection = effectiveSortConfig?.direction;
    const newDirection = currentField === field && currentDirection === 'asc' ? 'desc' : 'asc';
    
    // If we have server-side sorting (pagination), notify parent to update server-side
    if (onSortChange && totalCount !== undefined) {
      onSortChange(field, newDirection);
    } else {
      // Otherwise, use local client-side sorting
      setLocalSortConfig({ field, direction: newDirection });
    }
  };

  // Sorted leads - only sort client-side if no pagination info provided (meaning data is already sorted server-side)
  const sortedLeads = useMemo(() => {
    // If we have pagination info, data is already sorted server-side - don't sort again
    if (totalCount !== undefined && currentPage !== undefined && sortConfig) {
      return leads;
    }
    
    // Otherwise, sort client-side using local sort config
    if (!effectiveSortConfig) return leads;
    
    return [...leads].sort((a, b) => {
      const aValue = (a as any)[effectiveSortConfig.field];
      const bValue = (b as any)[effectiveSortConfig.field];
      
      if (aValue === bValue) return 0;
      if (aValue == null) return 1;
      if (bValue == null) return -1;
      
      const comparison = aValue < bValue ? -1 : 1;
      return effectiveSortConfig.direction === 'asc' ? comparison : -comparison;
    });
  }, [leads, effectiveSortConfig, totalCount, currentPage, sortConfig]);

  // Filtered leads
  const filteredLeads = useMemo(() => {
    return sortedLeads.filter(lead => {
      return Object.entries(columnFilters).every(([columnId, filterValue]) => {
        if (!filterValue) return true;
        
        const column = columns.find(col => col.id === columnId);
        if (!column || !column.field) return true;
        
        const value = String(shownValue(lead, column) || '').toLowerCase();
        const filter = String(filterValue).toLowerCase();
        
        return value.includes(filter);
      });
    });
  }, [sortedLeads, columnFilters, columns]);

  // Grouped leads
  const groupedLeads = useMemo(() => {
    if (!groupingField) {
      return { '': filteredLeads };
    }

    const groupingColumn = columns.find((col) => col.field === groupingField);
    if (!groupingColumn) return { '': filteredLeads };
    const groups: Record<string, Lead[]> = {};
    
    filteredLeads.forEach(lead => {
      const groupKey = String(shownValue(lead, groupingColumn) || t('views.sansGroupe'));
      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(lead);
    });

    return groups;
  }, [filteredLeads, groupingField, columns]);

  // Handle cell edit
  const handleCellEdit = async (leadId: string, columnId: string, value: any) => {
    const column = columns.find(col => col.id === columnId);
    if (!column || !onLeadUpdate) {
      setEditingCell(null);
      return;
    }

    const updates = { [column.field]: value };
    await onLeadUpdate(leadId, updates);
    setEditingCell(null);
  };

  // Handle column filter
  const handleColumnFilter = (columnId: string, value: any) => {
    setColumnFilters(prev => ({
      ...prev,
      [columnId]: value || undefined
    }));
  };

  // Toggle group expansion
  const toggleGroup = (groupKey: string) => {
    setExpandedGroups(prev => {
      const newSet = new Set(prev);
      if (newSet.has(groupKey)) {
        newSet.delete(groupKey);
      } else {
        newSet.add(groupKey);
      }
      return newSet;
    });
  };

  const stageOptions = stages.map((stage) => ({ value: stage.id, label: stage.name, color: stageColor(stage) }));
  const visibleColumns = columns.filter(col => col.visible).map((col) => (col.type === 'choice' ? { ...col, options: stageOptions } : col));
  const columnIds = visibleColumns.map(col => col.id);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex justify-end p-2">
        <select
          aria-label={t('views.regrouper')}
          value={groupingField || ''}
          onChange={(e) => setGroupingField(e.target.value || null)}
          className="h-9 rounded-md border border-input bg-white px-2 text-sm text-gray-800"
        >
          <option value="">{t('views.pasRegroupement')}</option>
          {columns
            .filter(col => col.type === 'choice' || col.type === 'text')
            .map(col => (
              <option key={col.id} value={col.field}>
                {t('views.grouper', { label: col.label })}
              </option>
            ))}
        </select>
      </div>

      {/* Table Container */}
      <div className="flex-1 min-h-0 overflow-auto">
        <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <div className="min-w-full">
            <SortableContext items={columnIds} strategy={horizontalListSortingStrategy}>
              <table className="w-full border-collapse">
                <thead className="bg-gray-50 sticky top-0 z-10">
                  <tr>
                    {/* Column headers */}
                    {visibleColumns.map((column) => (
                      <TableColumnHeader
                        key={column.id}
                        column={column}
                        sortConfig={effectiveSortConfig}
                        onSort={handleSort}
                        filterValue={columnFilters[column.id]}
                        onFilter={handleColumnFilter}
                      />
                    ))}

                    <th className="w-32 border-b border-gray-200 px-3 py-2">
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {Object.entries(groupedLeads).map(([groupKey, groupLeads]) => {
                    const row = {
                      columns: visibleColumns,
                      editingCell,
                      onCellEdit: handleCellEdit,
                      onStartEdit: (rowId: string, columnId: string) => setEditingCell({ rowId, columnId }),
                      onCancelEdit: () => setEditingCell(null),
                      onLeadClick,
                      onLeadDelete,
                    };
                    return groupingField && groupKey !== '' ? (
                      <TableRowGroup
                        key={groupKey}
                        groupKey={groupKey}
                        leads={groupLeads}
                        isExpanded={expandedGroups.has(groupKey)}
                        onToggle={() => toggleGroup(groupKey)}
                        {...row}
                      />
                    ) : (
                      groupLeads.map((lead) => <TableLeadRow key={lead.id} lead={lead} {...row} />)
                    );
                  })}

                  {filteredLeads.length === 0 && (
                    <tr>
                      <td colSpan={visibleColumns.length + 1} className="px-4 py-12 text-center text-gray-600">
                        {t('views.aucunLeadTrouve')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </SortableContext>
          </div>
        </DndContext>
      </div>

      {/* Footer with pagination */}
      {totalCount !== undefined && onPageChange && totalPages > 1 ? (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={pageSize}
          onPageChange={onPageChange}
        />
      ) : (
        <div className="px-4 py-3 border-t border-gray-200">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600">
              {totalCount !== undefined && filteredLeads.length !== totalCount
                ? t('views.leadsAffichesSurTotal', { count: filteredLeads.length, s: plural(filteredLeads.length), totalCount })
                : t('common.nombreLeads', { count: filteredLeads.length, s: plural(filteredLeads.length) })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


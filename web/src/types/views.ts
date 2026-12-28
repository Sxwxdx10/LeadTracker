// Monday.com Style Views Types

import type { Lead } from './lead';

export type ViewType = 'kanban' | 'table' | 'timeline' | 'calendar';

export interface ViewConfig {
  id: string;
  name: string;
  type: ViewType;
  icon: string;
  description?: string;
}

export const VIEW_CONFIGS: ViewConfig[] = [
  {
    id: 'kanban',
    get name() { return t('common.kanban'); },
    type: 'kanban',
    icon: 'Squares2X2Icon',
    get description() { return t('common.visualizeLeadsInCardBased'); }
  },
  {
    id: 'table',
    get name() { return t('common.table'); },
    type: 'table',
    icon: 'TableCellsIcon',
    get description() { return t('common.viewLeadsInDetailedTable'); }
  },
  {
    id: 'timeline',
    get name() { return t('common.timeline'); },
    type: 'timeline',
    icon: 'ChartBarIcon',
    get description() { return t('common.timelineViewWithGanttStyle'); }
  },
  {
    id: 'calendar',
    get name() { return t('common.calendar'); },
    type: 'calendar',
    icon: 'CalendarIcon',
    get description() { return t('common.calendarViewForScheduledActivities'); }
  }
];

export interface ViewPreferences {
  currentView: ViewType;
  kanbanPreferences?: KanbanViewPreferences;
  tablePreferences?: TableViewPreferences;
  timelinePreferences?: TimelineViewPreferences;
  calendarPreferences?: CalendarViewPreferences;
}

export interface KanbanViewPreferences {
  swimLaneConfig: SwimLaneConfig;
  cardSize: 'small' | 'medium' | 'large';
  cardLayout: 'compact' | 'detailed';
  columnWidth: number;
  showMetrics: boolean;
  showCounts: boolean;
  colorScheme: 'default' | 'colorful' | 'minimal' | 'dark';
}

export interface TableViewPreferences {
  columns: TableColumnConfig[];
  visibleColumns: string[];
  grouping?: TableGroupingConfig;
  sortColumns: TableSortConfig[];
  rowHeight: 'compact' | 'normal' | 'comfortable';
  showRowNumbers: boolean;
  autoSave: boolean;
}

export interface TimelineViewPreferences {
  timeScale: 'day' | 'week' | 'month' | 'quarter';
  startDate?: string;
  endDate?: string;
  grouping?: 'assignee' | 'stage' | 'none';
  showDependencies: boolean;
  showMilestones: boolean;
  zoomLevel: number;
}

export interface CalendarViewPreferences {
  viewMode: 'month' | 'week' | 'day' | 'agenda';
  firstDayOfWeek: 0 | 1; // 0 = Sunday, 1 = Monday
  showWeekends: boolean;
  timezone?: string;
}

// Table View specific types
export type TableColumnType = 
  | 'text' 
  | 'number' 
  | 'date' 
  | 'person' 
  | 'choice' 
  | 'tags' 
  | 'progress' 
  | 'rating'
  | 'boolean';

export interface TableColumnConfig {
  id: string;
  label: string;
  type: TableColumnType;
  field: string;
  /** What the column shows, when it is not the field as it is */
  textOf?: (lead: Lead) => string;
  /** For a 'choice': what the field may be */
  options?: { value: string; label: string; color: string }[];
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  resizable: boolean;
  sortable: boolean;
  filterable: boolean;
  editable: boolean;
  visible: boolean;
  pinned?: 'left' | 'right';
  align?: 'left' | 'center' | 'right';
  formatter?: (value: any) => string;
}

export interface TableSortConfig {
  field: string;
  direction: 'asc' | 'desc';
}

export interface TableGroupingConfig {
  enabled: boolean;
  field: string;
  collapseByDefault: boolean;
  sortGroups: boolean;
}

// Saved Views
export interface SavedView {
  id: string;
  name: string;
  viewType: ViewType;
  preferences: Partial<ViewPreferences>;
  filters: any;
  isFavorite: boolean;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

// Reference to swim lanes (import from swimlanes.ts)
import type { SwimLaneConfig } from './swimlanes';
import { t } from '@/lib/i18nScreens';


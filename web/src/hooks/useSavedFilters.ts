import { useState, useCallback } from 'react';
import apiClient from '@/lib/api';
import { FilterState } from './useFilterPanel';
import { t } from '@/lib/i18nScreens';

export interface SavedFilter {
  id: string;
  name: string;
  isFavorite: boolean;
  usageCount: number;
  filters: FilterState;
  createdAt: string;
  updatedAt: string;
}

interface SearchCriteria {
  searchQuery?: string | null;
  stageIds?: string[] | null;
  ownerIds?: string[] | null;
  statuses?: string[] | null;
  companies?: string[] | null;
  createdFrom?: string | null;
  createdTo?: string | null;
  minValue?: number | null;
  maxValue?: number | null;
  minProbability?: number | null;
  maxProbability?: number | null;
}

interface SavedFilterResponse {
  id: string;
  name: string;
  description?: string | null;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
  searchCriteria?: SearchCriteria;
}

const emptyFilters = (): FilterState => ({
  searchTerm: '',
  stageIds: [],
  ownerIds: [],
  statuses: [],
  companies: [],
  dateRange: {},
  valueRange: {},
  probabilityRange: {},
});

function fromCriteria(criteria: SearchCriteria = {}): FilterState {
  return {
    searchTerm: criteria.searchQuery ?? '',
    stageIds: criteria.stageIds ?? [],
    ownerIds: criteria.ownerIds ?? [],
    statuses: criteria.statuses ?? [],
    companies: criteria.companies ?? [],
    dateRange: { from: criteria.createdFrom?.slice(0, 10), to: criteria.createdTo?.slice(0, 10) },
    valueRange: { min: criteria.minValue ?? undefined, max: criteria.maxValue ?? undefined },
    probabilityRange: { min: criteria.minProbability ?? undefined, max: criteria.maxProbability ?? undefined },
  };
}

function toSavedFilter(payload: SavedFilterResponse): SavedFilter {
  let filters = fromCriteria(payload.searchCriteria);
  let isFavorite = false;
  if (payload.description) {
    try {
      const parsed = JSON.parse(payload.description) as { isFavorite?: boolean; filters?: FilterState };
      if (parsed.filters) filters = { ...emptyFilters(), ...parsed.filters }; // Saved before the criteria held every filter
      isFavorite = Boolean(parsed.isFavorite);
    } catch {
      // A description written by hand
    }
  }
  return {
    id: payload.id,
    name: payload.name,
    isFavorite,
    usageCount: payload.usageCount,
    filters,
    createdAt: payload.createdAt,
    updatedAt: payload.updatedAt,
  };
}

function toRequest(name: string, filters: FilterState, isFavorite: boolean) {
  return {
    name,
    description: JSON.stringify({ isFavorite }),
    searchCriteria: {
      searchQuery: filters.searchTerm || null,
      stageIds: filters.stageIds,
      ownerIds: filters.ownerIds,
      statuses: filters.statuses,
      companies: filters.companies,
      createdFrom: filters.dateRange.from || null,
      createdTo: filters.dateRange.to || null,
      minValue: filters.valueRange.min ?? null,
      maxValue: filters.valueRange.max ?? null,
      minProbability: filters.probabilityRange.min ?? null,
      maxProbability: filters.probabilityRange.max ?? null,
    },
    isShared: false,
  };
}

export function useSavedFilters() {
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSavedFilters = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await apiClient.get<SavedFilterResponse[]>('/api/leads/filters');
      setSavedFilters((response.data || []).map(toSavedFilter));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.erreurLorsChargementFiltres'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const saveFilter = useCallback(async (name: string, filters: FilterState, isFavorite: boolean = false): Promise<SavedFilter> => {
    const response = await apiClient.post<SavedFilterResponse>('/api/leads/filters', toRequest(name, filters, isFavorite));
    const created = toSavedFilter(response.data);
    setSavedFilters(prev => [created, ...prev]);
    return created;
  }, []);

  const deleteFilter = useCallback(async (id: string): Promise<void> => {
    await apiClient.delete(`/api/leads/filters/${id}`);
    setSavedFilters(prev => prev.filter(filter => filter.id !== id));
  }, []);

  const updateFilterUsage = useCallback(async (id: string): Promise<void> => {
    await apiClient.post(`/api/leads/filters/${id}/use`);
    setSavedFilters(prev => prev.map(filter => filter.id === id ? { ...filter, usageCount: filter.usageCount + 1 } : filter));
  }, []);

  const updateFilter = useCallback(async (id: string, updates: Partial<SavedFilter>): Promise<SavedFilter> => {
    const current = savedFilters.find(filter => filter.id === id);
    const next: SavedFilter = {
      id,
      name: updates.name || current?.name || t('common.filtre'),
      isFavorite: updates.isFavorite ?? current?.isFavorite ?? false,
      usageCount: current?.usageCount || 0,
      filters: updates.filters || current?.filters || emptyFilters(),
      createdAt: current?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const response = await apiClient.put<SavedFilterResponse>(`/api/leads/filters/${id}`, toRequest(next.name, next.filters, next.isFavorite));
    const saved = toSavedFilter(response.data);
    setSavedFilters(prev => prev.map(filter => filter.id === id ? saved : filter));
    return saved;
  }, [savedFilters]);

  const toggleFavorite = useCallback(async (id: string): Promise<void> => {
    const current = savedFilters.find(filter => filter.id === id);
    if (!current) return;
    await updateFilter(id, { isFavorite: !current.isFavorite });
  }, [savedFilters, updateFilter]);

  const clearError = useCallback(() => setError(null), []);

  return {
    savedFilters,
    favoriteFilters: savedFilters.filter(filter => filter.isFavorite),
    mostUsedFilters: [...savedFilters].sort((a, b) => b.usageCount - a.usageCount),
    isLoading,
    error,
    loadSavedFilters,
    saveFilter,
    deleteFilter,
    updateFilterUsage,
    updateFilter,
    toggleFavorite,
    clearError,
  };
}

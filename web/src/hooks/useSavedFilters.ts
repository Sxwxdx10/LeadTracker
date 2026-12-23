import { useState, useCallback } from 'react';
import apiClient from '@/lib/api';
import { FilterState } from './useFilterPanel';

export interface SavedFilter {
  id: string;
  name: string;
  isFavorite: boolean;
  usageCount: number;
  filters: FilterState;
  createdAt: string;
  updatedAt: string;
}

interface SavedFilterResponse {
  id: string;
  name: string;
  description?: string | null;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
  searchCriteria?: { searchQuery?: string | null };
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

function toSavedFilter(payload: SavedFilterResponse): SavedFilter {
  let filters = emptyFilters();
  let isFavorite = false;
  if (payload.description) {
    try {
      const parsed = JSON.parse(payload.description) as { isFavorite?: boolean; filters?: FilterState };
      if (parsed.filters) filters = { ...emptyFilters(), ...parsed.filters };
      isFavorite = Boolean(parsed.isFavorite);
    } catch {
      filters = { ...emptyFilters(), searchTerm: payload.searchCriteria?.searchQuery || '' };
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
    description: JSON.stringify({ isFavorite, filters }),
    searchCriteria: {
      searchQuery: filters.searchTerm || null,
      stageIds: filters.stageIds,
      ownerIds: filters.ownerIds,
      statuses: filters.statuses,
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
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des filtres');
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
      name: updates.name || current?.name || 'Filtre',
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

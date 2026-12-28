'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { EllipsisHorizontalIcon, FunnelIcon, PlusIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import Loading from '@/components/ui/loading';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { KanbanBoard } from '@/components/kanban/KanbanBoard';
import { MondayTableView } from '@/components/views/MondayTableView';
import { TimelineView } from '@/components/views/TimelineView';
import { CalendarView } from '@/components/views/CalendarView';
import { ViewSelector } from '@/components/views/ViewSelector';
import { useUpdateLead } from '@/hooks/useLeads';
import { DeleteLeadDialog } from '@/components/leads/DeleteLeadDialog';
import { LeadStats } from '@/components/leads/LeadStats';
import { LeadFiltersPanel } from '@/components/leads/LeadFiltersPanel';
import { ActiveFiltersDisplay } from '@/components/leads/ActiveFiltersDisplay';
import { LeadSearch } from '@/components/leads/LeadSearch';
import { useSignalR } from '@/hooks/useSignalR';
import { useFilterPanel } from '@/hooks/useFilterPanel';
import { useSavedFilters } from '@/hooks/useSavedFilters';
import { useKanbanStore } from '@/stores/kanbanStore';
import { useAuth } from '@/contexts/AuthContext';
import { useLeads, useStages } from '@/hooks/useLeads';
import { ViewType } from '@/types/views';
import { Lead, UpdateLeadDto, LeadStatus } from '@/types/lead';
import { CreateLeadModal, FirstLeads, type LeadSource } from '@/components/leads/import';
import { exportLeadsToCsv } from '@/utils/csvExport';
import { leadsApi } from '@/lib/api';
import { toast } from 'react-hot-toast';
import { t } from '@/lib/i18nScreens';

function LeadsPageContent() {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<ViewType>('kanban');
  /** The way to add leads that the window opens on. Null when it is closed. */
  const [addingWith, setAddingWith] = useState<LeadSource | null>(null);
  const [showCustomization, setShowCustomization] = useState(false);
  const { customization, setCustomization, isMultiSelectMode, setMultiSelectMode, clearSelections } = useKanbanStore();
  const [queryParams, setQueryParams] = useState<{
    page: number;
    pageSize: number;
    sortBy: string;
    sortDirection: 'asc' | 'desc';
  }>({
    page: 1,
    pageSize: 25,
    sortBy: 'createdAt',
    sortDirection: 'desc',
  });

  // Initialize SignalR connection for real-time updates
  const { isConnected } = useSignalR();

  // Filter panel hooks
  const filterPanel = useFilterPanel();
  const savedFilters = useSavedFilters();
  const { user } = useAuth();

  // Mutation hooks
  const updateLeadMutation = useUpdateLead();
  const [leadToDelete, setLeadToDelete] = React.useState<Lead | null>(null);
  
  // Récupérer les données des leads pour les options dynamiques (paginées pour le tableau)
  const pageQuery = useLeads({
    ...queryParams,
    ...filterPanel.toQueryParams(),
  });
  
  // Récupérer TOUS les leads pour le Kanban (sans pagination)
  const allQuery = useLeads({
    page: 1,
    pageSize: 1000, // Large page size to get all leads
    sortBy: queryParams.sortBy,
    sortDirection: queryParams.sortDirection,
    ...filterPanel.toQueryParams(),
  });
  
  // Les choix des filtres viennent de tous les leads, pour pouvoir en cocher plusieurs
  const unfilteredQuery = useLeads({
    page: 1,
    pageSize: 1000,
    sortBy: queryParams.sortBy,
    sortDirection: queryParams.sortDirection,
  });

  // Récupérer les stages pour la logique Kanban
  const stagesQuery = useStages();

  const leadsData = pageQuery.data;
  const allLeadsData = allQuery.data;
  const unfilteredLeadsData = unfilteredQuery.data;
  const stagesData = stagesQuery.data;
  // No answer is not the same as no lead: the page says which one it is
  const queries = [pageQuery, allQuery, unfilteredQuery, stagesQuery];
  const hasFailed = queries.some(({ isError, data }) => isError && !data);
  const isWaiting = !hasFailed && queries.some(({ data }) => !data);

  // What is found starts on the first page
  useEffect(() => {
    setQueryParams(prev => ({ ...prev, page: 1 }));
  }, [filterPanel.filters]);

  // Load saved filters on mount
  useEffect(() => {
    savedFilters.loadSavedFilters();
  }, []);

  const handleExportCSV = async () => {
    try {
      // Show loading toast
      const loadingToast = toast.loading(t('leads.recuperationLeads'));
      
      // Get all leads with current filters applied
      // First, get the total count to know how many leads to fetch
      const filterParams = {
        ...filterPanel.toQueryParams(),
        page: 1,
        pageSize: 1000, // Large page size to get all leads at once
        sortBy: queryParams.sortBy,
        sortDirection: queryParams.sortDirection,
      };
      
      const response = await leadsApi.getLeads(filterParams);
      
      // If there are more leads, we might need to fetch them in batches
      let allLeads = [...response.data];
      
      if (response.totalCount > 1000) {
        // Fetch remaining pages
        const totalPages = Math.ceil(response.totalCount / 1000);
        const remainingPages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
        
        const additionalResponses = await Promise.all(
          remainingPages.map(page =>
            leadsApi.getLeads({ ...filterParams, page, pageSize: 1000 })
          )
        );
        
        additionalResponses.forEach(res => {
          allLeads = [...allLeads, ...res.data];
        });
      }
      
      // Apply client-side filters if needed
      const filteredLeads = filterPanel.applyClientSideFilters(
        allLeads,
        stagesData || [],
        filterPanel.filters
      );
      
      if (filteredLeads.length === 0) {
        toast.dismiss(loadingToast);
        toast.error(t('leads.aucunLeadExporterFiltresActuels'));
        return;
      }
      
      // Export to CSV
      exportLeadsToCsv(filteredLeads);
      
      toast.dismiss(loadingToast);
      toast.success(t('leads.leadExporteSucces', { count: filteredLeads.length }));
    } catch (error: any) {
      console.error('Erreur lors de l\'export CSV:', error);
      toast.error(error.response?.data?.message || t('leads.erreurLorsExportCsv'));
    }
  };

  const handleSaveFilter = async (name: string, isFavorite: boolean) => {
    try {
      await savedFilters.saveFilter(name, filterPanel.filters, isFavorite);
    } catch (error) {
      console.error('Erreur de sauvegarde:', error);
      toast.error(t('leads.impossibleSauvegarderFiltre'));
    }
  };

  const handleLoadSavedFilter = (savedFilter: any) => {
    filterPanel.loadSavedFilter(savedFilter);
  };

  const handleRemoveFilter = (key: string, value?: string) => {
    if (value) {
      filterPanel.removeFilterValue(key as any, value);
    } else {
      filterPanel.updateFilter(key as any, 
        key === 'searchTerm' ? '' : 
        key === 'dateRange' ? {} :
        key === 'valueRange' ? {} :
        key === 'probabilityRange' ? {} :
        []
      );
    }
  };

  const menuItems: MenuItem[] = [
    { label: t('leads.exportCsv'), onSelect: () => void handleExportCSV() },
    ...(viewMode === 'kanban' ? [
      {
        label: t('kanban.selectionMultiple'),
        checked: isMultiSelectMode,
        onSelect: () => {
          clearSelections();
          setMultiSelectMode(!isMultiSelectMode);
        },
      },
      { label: t('kanban.metriques'), checked: customization.showMetrics ?? false, onSelect: () => setCustomization({ showMetrics: !customization.showMetrics }) },
      { label: t('kanban.personnaliser'), checked: showCustomization, onSelect: () => setShowCustomization(!showCustomization) },
    ] : []),
  ];

  const hasNoLeads = unfilteredLeadsData?.totalCount === 0;

  const boardLeads = allLeadsData?.data
    ? filterPanel.applyClientSideFilters(allLeadsData.data, stagesData || [], filterPanel.filters)
    : [];

  return (
    <div className="mx-auto w-full min-w-0 max-w-[90rem] px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">{t('common.leads')}</h1>
        {!hasNoLeads && <div className="order-last w-full sm:order-none sm:w-auto sm:flex-1"><LeadStats /></div>}
        <Button onClick={() => setAddingWith('manual')}>
          <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('leads.nouveauLead')}
        </Button>
      </header>

      {hasNoLeads ? (
        <div className="mt-6"><FirstLeads onChoose={setAddingWith} /></div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <LeadSearch
              value={filterPanel.filters.searchTerm}
              onChange={(value) => filterPanel.updateFilter('searchTerm', value)}
              className="w-full sm:w-auto sm:min-w-[16rem] sm:flex-1"
            />
            <ViewSelector currentView={viewMode} onViewChange={setViewMode} />
            <Button variant="outline" onClick={filterPanel.openPanel} className="ml-auto sm:ml-0">
              <FunnelIcon className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('common.filtres')}
              {filterPanel.getActiveFiltersCount > 0 && (
                <span className="ml-2 rounded-full bg-brand-700 px-1.5 text-xs font-semibold text-white">{filterPanel.getActiveFiltersCount}</span>
              )}
            </Button>
            <Menu
              label={t('leads.autresActions')}
              icon={<EllipsisHorizontalIcon className="h-5 w-5" aria-hidden="true" />}
              items={menuItems}
            />
          </div>

          {filterPanel.hasActiveFilters && (
            <ActiveFiltersDisplay
              filters={filterPanel.filters}
              leads={unfilteredLeadsData?.data || []}
              onRemoveFilter={handleRemoveFilter}
              onClearAll={filterPanel.clearFilters}
              className="mt-3"
            />
          )}

          <div className="mt-4 min-w-0">
          {hasFailed ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {t('leads.echecChargement')}
              <Button type="button" size="sm" variant="outline" onClick={() => queries.forEach((query) => void query.refetch())}>{t('app.reessayer')}</Button>
            </div>
          ) : isWaiting ? (
            <div className="flex gap-3 overflow-hidden" aria-label={t('common.loading')}>
              {[1, 2, 3, 4].map((column) => <Skeleton key={column} className="h-72 min-w-[14rem] flex-1" />)}
            </div>
          ) : viewMode === 'table' ? (
            <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto overflow-y-hidden">
              <MondayTableView
                stages={stagesData || []}
                leads={leadsData?.data ? filterPanel.applyClientSideFilters(leadsData.data, stagesData || [], filterPanel.filters) : []}
                {...(leadsData?.totalCount !== undefined && { totalCount: leadsData.totalCount })}
                currentPage={leadsData?.page || queryParams.page}
                totalPages={leadsData?.totalPages || 1}
                hasNextPage={leadsData?.hasNextPage || false}
                hasPreviousPage={leadsData?.hasPreviousPage || false}
                pageSize={queryParams.pageSize}
                sortBy={queryParams.sortBy}
                sortDirection={queryParams.sortDirection}
                onPageChange={(page) => {
                  setQueryParams(prev => ({ ...prev, page }));
                }}
                onSortChange={(sortBy, sortDirection) => {
                  setQueryParams(prev => ({ 
                    ...prev, 
                    sortBy, 
                    sortDirection,
                    page: 1 // Reset to first page when sorting changes
                  }));
                }}
                onLeadClick={(lead) => {
                  router.push(`/leads/${lead.id}`);
                }}
                onLeadUpdate={async (leadId, updates) => {
                  // Récupérer le lead actuel depuis les données chargées
                  const currentLead = leadsData?.data?.find(lead => lead.id === leadId);
                  if (!currentLead) {
                    toast.error(t('leads.leadIntrouvable'));
                    return;
                  }
                  
                  // Détecter si c'est un changement de statut ou d'étape
                  const isStatusChange = 'status' in updates && updates.status !== currentLead.status;
                  const isStageChange = 'stageId' in updates && updates.stageId !== currentLead.stageId;
                  
                  // Fusionner les mises à jour avec les données existantes
                  // S'assurer que tous les champs requis sont présents
                  const fullUpdate: UpdateLeadDto = {
                    title: currentLead.title,
                    firstName: currentLead.firstName || '',
                    lastName: currentLead.lastName || '',
                    ...(currentLead.email && { email: currentLead.email }),
                    ...(currentLead.phoneNumber && { phoneNumber: currentLead.phoneNumber }),
                    ...(currentLead.website && { website: currentLead.website }),
                    ...(currentLead.company && { company: currentLead.company }),
                    ...(currentLead.jobTitle && { jobTitle: currentLead.jobTitle }),
                    ...(currentLead.estimatedValue !== undefined && { estimatedValue: currentLead.estimatedValue }),
                    ...(currentLead.probability !== undefined && { probability: currentLead.probability }),
                    ...(currentLead.expectedCloseDate && { expectedCloseDate: currentLead.expectedCloseDate }),
                    ...(currentLead.notes && { notes: currentLead.notes }),
                    ...(currentLead.source && { source: currentLead.source }),
                    // CRITICAL: Toujours envoyer le status et stageId actuels
                    // Le backend vérifiera si le stageId correspond au nouveau statut et synchronisera si nécessaire
                    status: isStatusChange ? (updates.status as LeadStatus) : currentLead.status,
                    stageId: isStageChange ? (updates.stageId as string) : currentLead.stageId,
                    // Appliquer les autres mises à jour par-dessus
                    ...Object.fromEntries(
                      Object.entries(updates).filter(([key]) => key !== 'status' && key !== 'stageId')
                    ),
                  };
                  
                  await updateLeadMutation.mutateAsync({ id: leadId, data: fullUpdate });
                }}
                onLeadDelete={async (leadId) => {
                  setLeadToDelete(leadsData?.data?.find(lead => lead.id === leadId) ?? null);
                }}
            />
            </div>
          ) : viewMode === 'kanban' ? (
            <KanbanBoard leads={boardLeads} stages={stagesData || []} isConnected={isConnected} showCustomization={showCustomization} />
          ) : viewMode === 'timeline' ? (
            <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
              <TimelineView leads={boardLeads} onLeadClick={(lead) => router.push(`/leads/${lead.id}`)} />
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
              <CalendarView leads={boardLeads} onLeadClick={(lead) => router.push(`/leads/${lead.id}`)} />
            </div>
          )}
          </div>
        </>
      )}

      {/* Panneau de filtres */}
      <LeadFiltersPanel
        isOpen={filterPanel.isOpen}
        onClose={filterPanel.closePanel}
        filters={filterPanel.filters}
        onFiltersChange={(newFilters) => {
          // Mettre à jour tous les filtres
          Object.keys(newFilters).forEach(key => {
            filterPanel.updateFilter(key as any, (newFilters as any)[key]);
          });
        }}
        onApply={filterPanel.applyFilters}
        onReset={filterPanel.resetFilters}
        savedFilters={savedFilters.savedFilters}
        onLoadSavedFilter={handleLoadSavedFilter}
        onSaveFilter={handleSaveFilter}
        leads={unfilteredLeadsData?.data || []}
        stages={stagesData || []}
        currentUserId={user?.id}
      />

      {/* Modal de création de leads */}
      <CreateLeadModal
        isOpen={addingWith !== null}
        firstTab={addingWith ?? 'manual'}
        onClose={() => setAddingWith(null)}
        onSuccess={() => router.refresh()}
      />
      {leadToDelete && <DeleteLeadDialog lead={leadToDelete} onClose={() => setLeadToDelete(null)} />}
    </div>
  );
}

export default function LeadsPage() {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <Loading className="min-h-[60vh]" />
    );
  }

  return (
    <Suspense fallback={
      <Loading className="min-h-[60vh]" />
    }>
      <LeadsPageContent />
    </Suspense>
  );
}

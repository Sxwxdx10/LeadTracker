import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { leadsApi, stagesApi } from '@/lib/api';
import { LeadQueryParams, CreateLeadDto, UpdateLeadDto, Lead, DeleteLeadConfirmation } from '@/types/lead';
import { t } from '@/lib/i18nScreens';

// Query keys
export const leadKeys = {
  all: ['leads'] as const,
  lists: () => [...leadKeys.all, 'list'] as const,
  list: (params?: LeadQueryParams) => [...leadKeys.lists(), params] as const,
  details: () => [...leadKeys.all, 'detail'] as const,
  detail: (id: string) => [...leadKeys.details(), id] as const,
  stats: () => [...leadKeys.all, 'stats'] as const,
};

export const stageKeys = {
  all: ['stages'] as const,
  lists: () => [...stageKeys.all, 'list'] as const,
  details: () => [...stageKeys.all, 'detail'] as const,
  detail: (id: string) => [...stageKeys.details(), id] as const,
};

// Hook pour récupérer la liste des leads
export function useLeads(params?: LeadQueryParams) {
  return useQuery({
    queryKey: leadKeys.list(params),
    queryFn: () => leadsApi.getLeads(params),
    placeholderData: keepPreviousData, // While a filter or a page loads, the leads stay on the screen
    staleTime: 0, // Always consider data stale to allow immediate refetch after updates
    gcTime: 10 * 60 * 1000, // 10 minutes
    refetchOnMount: 'always', // Always refetch when component mounts
    refetchOnWindowFocus: true, // Refetch when window regains focus
    refetchOnReconnect: true, // Refetch when network reconnects
  });
}

// Hook pour récupérer un lead spécifique
export function useLead(id: string) {
  return useQuery({
    queryKey: leadKeys.detail(id),
    queryFn: () => leadsApi.getLead(id),
    enabled: !!id,
  });
}

// Hook pour récupérer les statistiques des leads
export function useLeadStats() {
  return useQuery({
    queryKey: leadKeys.stats(),
    queryFn: () => leadsApi.getLeadStats(),
    staleTime: 10 * 60 * 1000, // 10 minutes
  });
}

// Hook pour récupérer les stages
export function useStages() {
  return useQuery({
    queryKey: stageKeys.lists(),
    queryFn: () => stagesApi.getStages(),
    staleTime: 15 * 60 * 1000, // 15 minutes
  });
}

// Hook pour créer un lead
export function useCreateLead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateLeadDto) => leadsApi.createLead(data),
    onSuccess: (_newLead) => {
      // Invalider et refetch les listes de leads
      queryClient.invalidateQueries({ queryKey: leadKeys.lists() });
      queryClient.invalidateQueries({ queryKey: leadKeys.stats() });
      
      toast.success(t('leads.leadCreeSucces'));
    },
    onError: (error: any) => {
      console.error('Erreur lors de la création du lead:', error);
      toast.error(error.response?.data?.message || t('leads.erreurLorsCreationLead'));
    },
  });
}

// Hook pour mettre à jour un lead
export function useUpdateLead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateLeadDto }) => 
      leadsApi.updateLead(id, data),
    onSuccess: (updatedLead, { id }, _variables) => {
      // Mettre à jour le cache pour ce lead spécifique
      queryClient.setQueryData(leadKeys.detail(id), updatedLead);
      
      // Mise à jour optimiste dans toutes les listes de leads
      queryClient.setQueriesData(
        { queryKey: leadKeys.lists() },
        (oldData: any) => {
          if (!oldData?.data) return oldData;
          return {
            ...oldData,
            data: oldData.data.map((lead: Lead) => 
              lead.id === id ? { ...updatedLead, nextTaskDueDate: lead.nextTaskDueDate } : lead
            ),
          };
        }
      );
      
      // Invalider et refetch immédiatement toutes les queries liées
      queryClient.invalidateQueries({ queryKey: leadKeys.lists(), refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: leadKeys.stats(), refetchType: 'active' });
      // Also invalidate Kanban data since status/stage changes affect Kanban
      queryClient.invalidateQueries({ queryKey: ['kanban'], refetchType: 'active' });
      
      // Force refetch of all active queries
      queryClient.refetchQueries({ queryKey: leadKeys.lists() });
      queryClient.refetchQueries({ queryKey: leadKeys.stats() });
      
      toast.success(t('leads.leadMisJourSucces'));
    },
    onError: (error: any) => {
      console.error('Erreur lors de la mise à jour du lead:', error);
      toast.error(error.response?.data?.message || t('leads.erreurLorsMiseJourLead'));
    },
  });
}

// Hook pour supprimer un lead
export function useDeleteLead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, confirmation }: { id: string; confirmation?: DeleteLeadConfirmation }) =>
      leadsApi.deleteLead(id, confirmation),
    onSuccess: (_, { id: deletedId }) => {
      // Supprimer du cache
      queryClient.removeQueries({ queryKey: leadKeys.detail(deletedId) });
      
      // Invalider les listes
      queryClient.invalidateQueries({ queryKey: leadKeys.lists() });
      queryClient.invalidateQueries({ queryKey: leadKeys.stats() });
      
      toast.success(t('leads.leadSupprimeSucces'));
    },
    onError: (error: any) => {
      if (error.response?.status === 409) {
        // Le lead a des tâches à confirmer : la boîte de dialogue les affiche
        return;
      }
      console.error('Erreur lors de la suppression du lead:', error);
      toast.error(error.response?.data?.message || t('leads.erreurLorsSuppressionLead'));
    },
  });
}

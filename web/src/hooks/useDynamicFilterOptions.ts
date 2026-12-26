import { useMemo } from 'react';
import { Lead, Stage } from '@/types/lead';
import { getStageFilterOptions } from '@/utils/kanbanFilterUtils';
import { t } from '@/lib/i18nScreens';

export interface FilterOption {
  value: string;
  label: string;
}

export interface DynamicFilterOptions {
  stages: FilterOption[];
  users: FilterOption[];
  statuses: FilterOption[];
  companies: FilterOption[];
}

export const leadStatusLabels: Record<string, string> = {
  get Open() { return t('common.ouvert'); },
  get InProgress() { return t('common.cours'); },
  get Qualified() { return t('common.qualifie'); },
  get Won() { return t('common.gagne'); },
  get Lost() { return t('common.perdu'); },
  get Cancelled() { return t('common.annule'); },
  get Unqualified() { return t('common.nonQualifie'); },
};

// Hook pour extraire les options de filtres dynamiquement depuis les données des leads
export const useDynamicFilterOptions = (leads: Lead[] = [], stages: Stage[] = []) => {
  return useMemo(() => {
    // Utiliser la logique du Kanban pour les stages
    const stageOptions = getStageFilterOptions(stages, leads);

    // Extraire les utilisateurs uniques (propriétaires)
    const userMap = new Map<string, string>();
    leads.forEach(lead => {
      const assignedUserId = lead.assignedUserId;
      const assignedUserName = lead.assignedUserName;
      
      if (assignedUserId && assignedUserName) {
        userMap.set(assignedUserId, assignedUserName);
      }
    });
    
    const users: FilterOption[] = Array.from(userMap.entries()).map(([id, name]) => ({
      value: id,
      label: name,
    }));

    // Extraire les statuts uniques
    const statusMap = new Map<string, string>();
    leads.forEach(lead => {
      if (lead.status) {
        statusMap.set(lead.status, leadStatusLabels[lead.status] || lead.status);
      }
    });
    const statuses: FilterOption[] = Array.from(statusMap.entries()).map(([value, label]) => ({
      value,
      label,
    }));

    // Extraire les entreprises uniques
    const companyMap = new Map<string, string>();
    leads.forEach(lead => {
      if (lead.company) {
        companyMap.set(lead.company, lead.company);
      }
    });
    const companies: FilterOption[] = Array.from(companyMap.entries()).map(([value, label]) => ({
      value,
      label,
    }));

    return {
      stages: stageOptions,
      users,
      statuses,
      companies,
    };
  }, [leads, stages]);
};

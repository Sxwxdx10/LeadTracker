'use client';

import React from 'react';
import { ConfirmDeletionDialog } from '@/components/ui/ConfirmDeletionDialog';
import { useDeleteLead } from '@/hooks/useLeads';
import { useToast } from '@/hooks/useToast';
import { tasksApi } from '@/lib/tasksApi';
import { formatDateTime } from '@/lib/utils';
import type { LeadTaskToDelete } from '@/types/lead';
import { t } from '@/lib/i18nScreens';

const statusLabels: Record<string, string> = {
  get Pending() { return t('common.attente'); },
  get Completed() { return t('common.terminee'); },
  get Cancelled() { return t('common.annulee'); },
};

interface DeleteLeadDialogProps {
  lead: { id: string; title: string };
  onClose: () => void;
  onDeleted?: () => void;
}

/**
 * Confirme la suppression d'un lead. S'il a des tâches, elles sont toutes affichées et
 * l'utilisateur confirme deux fois, car elles sont supprimées avec lui.
 */
export function DeleteLeadDialog({ lead, onClose, onDeleted }: DeleteLeadDialogProps) {
  const toast = useToast();
  const { mutateAsync: deleteLead } = useDeleteLead();
  const [tasks, setTasks] = React.useState<LeadTaskToDelete[] | null>(null);
  const taskCount = tasks?.length === 1 ? t('leads.n1Tache') : t('leads.taches', { tasks: tasks?.length ?? 0 });

  return (
    <ConfirmDeletionDialog
      title={t('leads.supprimerLead')}
      texts={{
        loading: t('leads.verificationTachesLead'),
        loadError: t('leads.impossibleVerifierTachesLeadRien'),
        question: t('leads.etesVouloirSupprimerLead', { title: lead.title }),
        warning: t('leads.attentionSupprimerLeadSupprimeraAussi', { title: lead.title, taskCount }),
        listLabel: t('leads.tachesSerontSupprimees'),
        lastConfirmation: t('leads.derniereConfirmationLeadSerontSupprimes', { title: lead.title, taskCount }),
        changed: t('leads.tachesLeadOntChangeVerifiez'),
        failure: t('leads.impossibleSupprimerLeadVeuillezReessayer'),
      }}
      items={tasks}
      setItems={setTasks}
      loadItems={() => tasksApi.getTasksByLead(lead.id)}
      changedItems={(data) => (data as { tasks?: LeadTaskToDelete[] } | undefined)?.tasks}
      renderItem={(task) => (
        <>
          <p className="font-medium text-gray-900">{task.title}</p>
          <p className="text-gray-500">
            {[formatDateTime(task.dueDate), statusLabels[task.status] ?? task.status, task.assignedUserName]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </>
      )}
      onDelete={async (confirmed) => {
        await deleteLead(
          confirmed.length > 0
            ? { id: lead.id, confirmation: { confirmedTaskIds: confirmed.map((task) => task.id), confirmedTwice: true } }
            : { id: lead.id }
        );
        toast.success(t('leads.leadSupprime'), t('leads.leadEteSupprimeSucces', { title: lead.title }));
        onClose();
        onDeleted?.();
      }}
      onClose={onClose}
    />
  );
}

'use client';

import React from 'react';
import { ConfirmDeletionDialog } from '@/components/ui/ConfirmDeletionDialog';
import { useDeleteLead } from '@/hooks/useLeads';
import { useToast } from '@/hooks/useToast';
import { tasksApi } from '@/lib/tasksApi';
import { formatDateTime } from '@/lib/utils';
import type { LeadTaskToDelete } from '@/types/lead';

const statusLabels: Record<string, string> = {
  Pending: 'En attente',
  Completed: 'Terminée',
  Cancelled: 'Annulée',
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
  const taskCount = tasks?.length === 1 ? '1 tâche' : `${tasks?.length ?? 0} tâches`;

  return (
    <ConfirmDeletionDialog
      title="Supprimer le lead"
      texts={{
        loading: 'Vérification des tâches du lead...',
        loadError: "Impossible de vérifier les tâches de ce lead. Rien n'a été supprimé.",
        question: `Êtes-vous sûr de vouloir supprimer le lead "${lead.title}" ?`,
        warning: `Attention : supprimer le lead "${lead.title}" supprimera aussi ${taskCount}.`,
        listLabel: 'Tâches qui seront supprimées',
        lastConfirmation: `Dernière confirmation : le lead "${lead.title}" et ${taskCount} seront supprimés définitivement.`,
        changed: 'Les tâches de ce lead ont changé. Vérifiez la liste avant de confirmer.',
        failure: 'Impossible de supprimer le lead. Veuillez réessayer.',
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
        toast.success('Lead supprimé', `Le lead "${lead.title}" a été supprimé avec succès`);
        onClose();
        onDeleted?.();
      }}
      onClose={onClose}
    />
  );
}

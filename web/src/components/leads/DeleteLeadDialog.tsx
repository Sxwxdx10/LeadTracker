'use client';

import React from 'react';
import { isAxiosError } from 'axios';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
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
  const { mutateAsync: deleteLead, isPending } = useDeleteLead();
  const [tasks, setTasks] = React.useState<LeadTaskToDelete[] | null>(null);
  const [confirmedOnce, setConfirmedOnce] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadTasks = React.useCallback(async () => {
    setError(null);
    try {
      setTasks(await tasksApi.getTasksByLead(lead.id));
    } catch {
      setError('Impossible de vérifier les tâches de ce lead. Rien n\'a été supprimé.');
    }
  }, [lead.id]);

  React.useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const handleDelete = async (shownTasks: LeadTaskToDelete[]) => {
    setError(null);
    try {
      await deleteLead(
        shownTasks.length > 0
          ? { id: lead.id, confirmation: { confirmedTaskIds: shownTasks.map((task) => task.id), confirmedTwice: true } }
          : { id: lead.id }
      );
    } catch (err) {
      const newTasks: LeadTaskToDelete[] | undefined =
        isAxiosError(err) && err.response?.status === 409 ? err.response.data?.tasks : undefined;
      if (newTasks) {
        setTasks(newTasks);
        setConfirmedOnce(false);
        setError('Les tâches de ce lead ont changé. Vérifiez la liste avant de confirmer.');
      } else {
        setError('Impossible de supprimer le lead. Veuillez réessayer.');
      }
      return;
    }

    toast.success('Lead supprimé', `Le lead "${lead.title}" a été supprimé avec succès`);
    onClose();
    onDeleted?.();
  };

  const count = tasks?.length ?? 0;
  const taskCount = count === 1 ? '1 tâche' : `${count} tâches`;

  return (
    <Modal isOpen onClose={onClose} closable={!isPending} title="Supprimer le lead" size="lg">
      <div className="space-y-4 text-sm text-gray-700">
        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-red-700">
            {error}
          </p>
        )}

        {tasks === null && !error && <p>Vérification des tâches du lead...</p>}

        {tasks !== null && count === 0 && (
          <p>Êtes-vous sûr de vouloir supprimer le lead &quot;{lead.title}&quot; ?</p>
        )}

        {tasks !== null && count > 0 && !confirmedOnce && (
          <>
            <p className="flex items-start gap-2 rounded-md border border-yellow-200 bg-yellow-50 p-3 text-yellow-800">
              <AlertTriangle className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
              <span>
                Attention : supprimer le lead &quot;{lead.title}&quot; supprimera aussi {taskCount}.
              </span>
            </p>
            <ul
              aria-label="Tâches qui seront supprimées"
              className="max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200"
            >
              {tasks.map((task) => (
                <li key={task.id} className="p-3">
                  <p className="font-medium text-gray-900">{task.title}</p>
                  <p className="text-gray-500">
                    {[formatDateTime(task.dueDate), statusLabels[task.status] ?? task.status, task.assignedUserName]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {confirmedOnce && (
          <p>
            Dernière confirmation : le lead &quot;{lead.title}&quot; et {taskCount} seront supprimés définitivement.
          </p>
        )}

        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Annuler
          </Button>
          {tasks === null && error && <Button onClick={loadTasks}>Réessayer</Button>}
          {tasks !== null && count > 0 && !confirmedOnce && (
            <Button key="first" variant="destructive" onClick={() => setConfirmedOnce(true)}>
              Continuer
            </Button>
          )}
          {tasks !== null && (count === 0 || confirmedOnce) && (
            <Button key="last" variant="destructive" onClick={() => handleDelete(tasks)} loading={isPending}>
              Supprimer définitivement
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

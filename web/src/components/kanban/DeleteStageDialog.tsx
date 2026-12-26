'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDeletionDialog } from '@/components/ui/ConfirmDeletionDialog';
import { Modal } from '@/components/ui/modal';
import { leadStatusLabels } from '@/hooks/useDynamicFilterOptions';
import { useDeleteStage } from '@/hooks/useKanban';
import { useToast } from '@/hooks/useToast';
import { leadsApi } from '@/lib/api';
import type { StageLeadToMove } from '@/types/lead';

const UNASSIGNED = 'Non assigné';

interface DeleteStageDialogProps {
  stage: { id: string; name: string };
  onClose: () => void;
  onDeleted?: () => void;
}

/**
 * Confirme la suppression d'une étape. Si elle a des leads, ils sont tous affichés et l'utilisateur
 * confirme deux fois, car ils sont déplacés vers « Non assigné ».
 */
export function DeleteStageDialog({ stage, onClose, onDeleted }: DeleteStageDialogProps) {
  const toast = useToast();
  const { mutateAsync: deleteStage } = useDeleteStage();
  const [leads, setLeads] = React.useState<StageLeadToMove[] | null>(null);
  const count = leads?.length ?? 0;
  const leadCount = count === 1 ? '1 lead' : `${count} leads`;

  if (stage.name === UNASSIGNED && count > 0) {
    return (
      <Modal isOpen onClose={onClose} title="Supprimer l'étape" size="lg">
        <div className="space-y-4 text-sm text-gray-700">
          <p>
            L&apos;étape &quot;{UNASSIGNED}&quot; contient {leadCount}. Déplacez-les d&apos;abord vers une autre étape.
          </p>
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>Compris</Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <ConfirmDeletionDialog
      title="Supprimer l'étape"
      texts={{
        loading: "Vérification des leads de l'étape...",
        loadError: "Impossible de vérifier les leads de cette étape. Rien n'a été supprimé.",
        question: `Êtes-vous sûr de vouloir supprimer l'étape "${stage.name}" ? Elle ne contient aucun lead.`,
        warning: `Attention : supprimer l'étape "${stage.name}" déplacera ${leadCount} vers "${UNASSIGNED}".`,
        listLabel: 'Leads qui seront déplacés',
        lastConfirmation: `Dernière confirmation : l'étape "${stage.name}" sera supprimée définitivement et ${leadCount} ${count === 1 ? 'ira' : 'iront'} dans "${UNASSIGNED}".`,
        changed: 'Les leads de cette étape ont changé. Vérifiez la liste avant de confirmer.',
        failure: "Impossible de supprimer l'étape. Veuillez réessayer.",
      }}
      items={leads}
      setItems={setLeads}
      loadItems={async () => (await leadsApi.getLeads({ stageId: stage.id, pageSize: 1000, sortBy: 'title', sortDirection: 'asc' })).data}
      changedItems={(data) => (data as { leads?: StageLeadToMove[] } | undefined)?.leads}
      renderItem={(lead) => (
        <>
          <p className="font-medium text-gray-900">{lead.title}</p>
          <p className="text-gray-500">
            {[lead.fullName, lead.company, leadStatusLabels[lead.status] ?? lead.status, lead.assignedUserName].filter(Boolean).join(' · ')}
          </p>
        </>
      )}
      onDelete={async (confirmed) => {
        await deleteStage(
          confirmed.length > 0
            ? { id: stage.id, confirmation: { confirmedLeadIds: confirmed.map((lead) => lead.id), confirmedTwice: true } }
            : { id: stage.id }
        );
        toast.success('Étape supprimée', confirmed.length > 0 ? `${leadCount} déplacé${count === 1 ? '' : 's'} vers "${UNASSIGNED}".` : `L'étape "${stage.name}" a été supprimée.`);
        onClose();
        onDeleted?.();
      }}
      onClose={onClose}
    />
  );
}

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
import { plural, t } from '@/lib/i18nScreens';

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
  const leadCount = count === 1 ? '1 lead' : t('kanban.leads', { count });

  if (stage.name === UNASSIGNED && count > 0) {
    return (
      <Modal isOpen onClose={onClose} title={t('kanban.supprimerEtape')} size="lg">
        <div className="space-y-4 text-sm text-gray-700">
          <p>
            {t('kanban.etapeContientDeplacezAbordVers', { UNASSIGNED, leadCount })}
          </p>
          <div className="flex justify-end">
            <Button variant="outline" onClick={onClose}>{t('kanban.compris')}</Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <ConfirmDeletionDialog
      title={t('kanban.supprimerEtape')}
      texts={{
        loading: t('kanban.verificationLeadsEtape'),
        loadError: t('kanban.impossibleVerifierLeadsEtapeRien'),
        question: t('kanban.etesVouloirSupprimerEtapeElle', { name: stage.name }),
        warning: t('kanban.attentionSupprimerEtapeDeplaceraVers', { name: stage.name, leadCount, UNASSIGNED }),
        listLabel: t('kanban.leadsSerontDeplaces'),
        lastConfirmation: t('kanban.derniereConfirmationEtapeSeraSupprimee', { name: stage.name, leadCount, verb: count === 1 ? 'ira' : 'iront', UNASSIGNED }),
        changed: t('kanban.leadsEtapeOntChangeVerifiez'),
        failure: t('kanban.impossibleSupprimerEtapeVeuillezReessayer'),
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
        toast.success(t('kanban.etapeSupprimee'), confirmed.length > 0 ? t('kanban.deplaceVers', { leadCount, s: plural(count), UNASSIGNED }) : t('kanban.etapeEteSupprimee', { name: stage.name }));
        onClose();
        onDeleted?.();
      }}
      onClose={onClose}
    />
  );
}

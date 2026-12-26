import { Lead, Stage } from '@/types/lead';

/**
 * La colonne du tableau où se trouve un lead : son étape. Seul un lead gagné ou perdu resté dans une étape
 * ordinaire est montré dans l'étape gagnée ou perdue, s'il y en a une.
 */
export const getBoardStageId = (lead: Pick<Lead, 'stageId' | 'status'>, stages: Stage[]): string => {
  const ownStage = stages.find((stage) => stage.id === lead.stageId);
  if (ownStage?.isWonStage || ownStage?.isLostStage) return ownStage.id;

  const closedStage =
    lead.status === 'Won' ? stages.find((stage) => stage.isWonStage) :
    lead.status === 'Lost' ? stages.find((stage) => stage.isLostStage) :
    undefined;
  return closedStage?.id ?? lead.stageId;
};

// Filtrer les leads par étape, comme les colonnes du Kanban
export const mapStageFilterToKanbanLogic = (
  stageIds: string[],
  stages: Stage[],
  leads: Lead[]
): Lead[] => {
  if (stageIds.length === 0) return leads;

  return leads.filter((lead) => stageIds.includes(getBoardStageId(lead, stages)));
};

// Les choix du filtre d'étapes, avec le nombre de leads de chaque colonne
export const getStageFilterOptions = (stages: Stage[], leads: Lead[]) => {
  return stages.map((stage) => {
    const count = leads.filter((lead) => getBoardStageId(lead, stages) === stage.id).length;
    return { value: stage.id, label: `${stage.name} (${count})`, count };
  });
};

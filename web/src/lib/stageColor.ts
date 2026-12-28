import type { Stage } from '@/types/lead';

/** The colors that new organizations get from the API, and what they look like among greens and gold. */
const PALETTE: Record<string, string> = {
  '#3B82F6': '#93a199',
  '#10B981': '#6ee7b7',
  '#F59E0B': '#10b981',
  '#8B5CF6': '#c4932a',
  '#059669': '#065f46',
  '#DC2626': '#b4532a',
  '#EF4444': '#b4532a',
};

/** The color of a stage. One that the organization chose itself is kept. */
export function stageColor(stage: Pick<Stage, 'color' | 'isWonStage' | 'isLostStage'>): string {
  if (stage.color) return PALETTE[stage.color.toUpperCase()] ?? stage.color;
  if (stage.isWonStage) return '#065f46';
  return stage.isLostStage ? '#b4532a' : '#93a199';
}

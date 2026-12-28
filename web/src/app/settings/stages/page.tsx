'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { SettingsNav } from '@/components/layout/SettingsNav';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { stagesApi } from '@/lib/api';
import { DeleteStageDialog } from '@/components/kanban/DeleteStageDialog';
import { stageKeys } from '@/hooks/useLeads';
import type { Stage } from '@/types/lead';
import { useToast } from '@/hooks/useToast';
import { t } from '@/lib/i18nScreens';
import { stageColor } from '@/lib/stageColor';

export default function StagesManagementPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [stages, setStages] = useState<Stage[]>([]);
  const [name, setName] = useState('');
  const [stageToDelete, setStageToDelete] = useState<Stage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastLoad = useRef(0);

  const loadStages = async () => {
    const load = ++lastLoad.current;
    try {
      setLoading(true);
      setError(null);
      const loaded = await stagesApi.getStages();
      if (load === lastLoad.current) setStages(loaded); // An older answer can come last, without the newest changes
    } catch {
      if (load === lastLoad.current) setError(t('stages.impossibleChargerEtapes'));
    } finally {
      if (load === lastLoad.current) setLoading(false);
    }
  };

  useEffect(() => {
    void loadStages();
  }, []);

  const createStage = async () => {
    if (!name.trim()) return;
    try {
      await stagesApi.createStage({ name: name.trim() });
      setName('');
      void queryClient.invalidateQueries({ queryKey: stageKeys.all }); // The board and the filters show it at once
      await loadStages();
      toast.success(t('stages.etapeCreee'), t('stages.nouvelleEtapePipeline'));
    } catch {
      toast.error(t('common.error'), t('stages.impossibleCreerEtape'));
    }
  };

  const renameStage = async (stage: Stage, nextName: string) => {
    if (!nextName.trim() || nextName === stage.name) return;
    try {
      await stagesApi.updateStage(stage.id, {
        name: nextName.trim(),
        ...(stage.description ? { description: stage.description } : {}),
        ...(stage.color ? { color: stage.color } : {}),
      });
      void queryClient.invalidateQueries({ queryKey: stageKeys.all });
      await loadStages();
    } catch {
      toast.error(t('common.error'), t('stages.impossibleRenommerEtape'));
    }
  };

  return (
    <>
      <SettingsNav />
      <Page title={t('common.etapesPipeline')}>
        <div className="space-y-4">
          {loading && stages.length === 0 && <Skeleton className="h-64 w-full" />}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

          {stages.length > 0 && (
            <ol className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
              {stages.map((stage) => (
                <li key={stage.id} className="flex items-center gap-3 px-3 py-2 sm:px-4">
                  <span className="h-3 w-3 flex-shrink-0 rounded-full" style={{ backgroundColor: stageColor(stage) }} aria-hidden="true" />
                  <Input
                    key={stage.name}
                    aria-label={t('stages.nomEtape', { name: stage.name })}
                    defaultValue={stage.name}
                    className="border-transparent font-medium hover:border-gray-300 focus:border-gray-300"
                    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                    onBlur={(event) => void renameStage(stage, event.target.value)}
                  />
                  {!stage.isWonStage && !stage.isLostStage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={t('stages.supprimerEtape', { name: stage.name })}
                      title={t('common.delete')}
                      onClick={() => setStageToDelete(stage)}
                    >
                      <Trash2 className="h-4 w-4 text-gray-500" aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          )}

          {/* Closed until the list is there: before that, the text would be lost and the list would push the button away */}
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void createStage(); }}>
            <Input disabled={loading && stages.length === 0} value={name} onChange={(event) => setName(event.target.value)} aria-label={t('stages.nouvelleEtape')} placeholder={t('stages.nouvelleEtape')} />
            <Button type="submit" variant="outline" disabled={!name.trim()}>{t('common.add')}</Button>
          </form>
        </div>
      </Page>
      {stageToDelete && (
        <DeleteStageDialog stage={stageToDelete} onClose={() => setStageToDelete(null)} onDeleted={() => void loadStages()} />
      )}
    </>
  );
}

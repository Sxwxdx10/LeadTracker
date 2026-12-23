'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { stagesApi } from '@/lib/api';
import type { Stage } from '@/types/lead';
import { useToast } from '@/hooks/useToast';

export default function StagesManagementPage() {
  const toast = useToast();
  const [stages, setStages] = useState<Stage[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStages = async () => {
    try {
      setLoading(true);
      setError(null);
      setStages(await stagesApi.getStages());
    } catch {
      setError('Impossible de charger les étapes.');
    } finally {
      setLoading(false);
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
      await loadStages();
      toast.success('Étape créée', 'La nouvelle étape est dans le pipeline.');
    } catch {
      toast.error('Erreur', "Impossible de créer l'étape.");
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
      await loadStages();
    } catch {
      toast.error('Erreur', "Impossible de renommer l'étape.");
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Étapes du pipeline</h1>
          <p className="text-sm text-gray-600">Ces étapes viennent de votre organisation.</p>
        </div>

        <div className="flex gap-2">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nouvelle étape" />
          <Button type="button" onClick={() => void createStage()}>Ajouter</Button>
        </div>

        {loading && <p className="text-sm text-gray-600">Chargement des étapes...</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}

        <ul className="space-y-2">
          {stages.map((stage) => (
            <li key={stage.id} className="flex items-center gap-3 rounded-md border border-gray-200 bg-white p-3">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: stage.color || '#3B82F6' }} />
              <Input
                defaultValue={stage.name}
                onBlur={(event) => void renameStage(stage, event.target.value)}
              />
              <span className="text-xs text-gray-500">Ordre {stage.order}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

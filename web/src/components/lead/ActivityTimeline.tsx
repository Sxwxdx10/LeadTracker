'use client';

import React, { useState } from 'react';
import { CalendarIcon, CheckCircleIcon, ClipboardDocumentCheckIcon, ClockIcon, DocumentTextIcon, EnvelopeIcon, PhoneIcon, PlusIcon, TrashIcon, UserIcon } from '@heroicons/react/24/outline';
import { Activity, ActivityType, CompleteActivityDto, CreateActivityDto } from '@/types/task';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/utils';

interface ActivityTimelineProps {
  activities: Activity[];
  isLoading?: boolean;
  onCreate: (activity: Omit<CreateActivityDto, 'leadId'>) => Promise<boolean>;
  onComplete: (id: string, result: CompleteActivityDto) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}

const TYPES: Record<ActivityType, { label: string; icon: typeof PhoneIcon; color: string }> = {
  Call: { label: 'Appel', icon: PhoneIcon, color: 'bg-green-100 border-green-200 text-green-600' },
  Email: { label: 'Email', icon: EnvelopeIcon, color: 'bg-brand-100 border-brand-200 text-brand-600' },
  Meeting: { label: 'Réunion', icon: CalendarIcon, color: 'bg-indigo-100 border-indigo-200 text-indigo-500' },
  Note: { label: 'Note', icon: DocumentTextIcon, color: 'bg-gray-100 border-gray-200 text-gray-500' },
  Task: { label: 'Tâche', icon: ClipboardDocumentCheckIcon, color: 'bg-orange-100 border-orange-200 text-orange-500' },
};

const NEW_TYPES: ActivityType[] = ['Call', 'Email', 'Meeting', 'Note'];

function NewActivityForm({ onCreate }: Pick<ActivityTimelineProps, 'onCreate'>) {
  const [type, setType] = useState<ActivityType>('Call');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    const created = await onCreate({
      type,
      title: title.trim(),
      ...(description.trim() && { description: description.trim() }),
      ...(date && { scheduledAt: new Date(date).toISOString() }),
    });
    setSaving(false);
    if (created) {
      setTitle('');
      setDate('');
      setDescription('');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-lg border border-gray-200 p-4">
      <div className="grid gap-3 sm:grid-cols-[9rem_1fr_14rem]">
        <select
          aria-label="Type d'activité"
          value={type}
          onChange={(event) => setType(event.target.value as ActivityType)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          {NEW_TYPES.map((value) => <option key={value} value={value}>{TYPES[value].label}</option>)}
        </select>
        <Input aria-label="Titre de l'activité" placeholder="Titre" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
        <Input aria-label="Date de l'activité" type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} />
      </div>
      <Textarea aria-label="Description de l'activité" placeholder="Description (facultatif)" rows={2} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={!title.trim() || saving} className="flex items-center gap-2">
          <PlusIcon className="h-4 w-4" />
          Ajouter l&apos;activité
        </Button>
      </div>
    </form>
  );
}

function CompleteForm({ onComplete, onClose }: { onComplete: (result: CompleteActivityDto) => Promise<boolean>; onClose: () => void }) {
  const [outcome, setOutcome] = useState('');
  const [minutes, setMinutes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const completed = await onComplete({
      ...(outcome.trim() && { outcome: outcome.trim() }),
      ...(minutes && { durationMinutes: Number(minutes) }),
    });
    setSaving(false);
    if (completed) onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="mt-3 space-y-3 rounded-md bg-gray-50 p-3">
      <Textarea aria-label="Résultat" placeholder="Résultat (facultatif)" rows={2} maxLength={2000} value={outcome} onChange={(event) => setOutcome(event.target.value)} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="w-40">
          <Input aria-label="Durée en minutes" placeholder="Durée (minutes)" type="number" min={0} step={1} value={minutes} onChange={(event) => setMinutes(event.target.value)} />
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>Annuler</Button>
          <Button type="submit" size="sm" disabled={saving}>Enregistrer</Button>
        </div>
      </div>
    </form>
  );
}

function ActivityItem({ activity, onComplete, onDelete }: { activity: Activity } & Pick<ActivityTimelineProps, 'onComplete' | 'onDelete'>) {
  const [completing, setCompleting] = useState(false);
  const { label, icon: Icon, color } = TYPES[activity.type] ?? TYPES.Note;
  const canComplete = activity.status === 'Planned' && activity.type !== 'Note';

  const handleDelete = () => {
    if (window.confirm(`Êtes-vous sûr de vouloir supprimer l'activité « ${activity.title} » ?`)) {
      void onDelete(activity.id);
    }
  };

  return (
    <li className="flex gap-3">
      <div className={`h-9 w-9 flex-shrink-0 rounded-full border-2 p-1.5 ${color}`}>
        <Icon className="h-full w-full" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-4">
          <div className="min-w-0 text-sm">
            <span className="break-words font-medium text-gray-900">{activity.title}</span>
            <span className="ml-2 text-xs text-gray-500">{label}</span>
            {activity.isOverdue && canComplete && <span className="ml-2 text-xs font-medium text-red-600">En retard</span>}
          </div>
          <div className="text-xs text-gray-500">
            {formatDateTime(activity.completedAt ?? activity.scheduledAt ?? activity.createdAt)}
          </div>
        </div>
        {activity.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-600">{activity.description}</p>}
        {activity.outcome && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">Résultat : {activity.outcome}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
          {activity.userName && <span className="flex items-center"><UserIcon className="mr-1 h-3 w-3" />{activity.userName}</span>}
          {activity.isCompleted && <span className="flex items-center text-green-700"><CheckCircleIcon className="mr-1 h-3 w-3" />Terminée</span>}
          {activity.durationMinutes != null && <span className="flex items-center"><ClockIcon className="mr-1 h-3 w-3" />{activity.durationMinutes} min</span>}
          {canComplete && !completing && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setCompleting(true)}>Terminer</Button>
          )}
          <Button size="sm" variant="ghost" aria-label={`Supprimer l'activité ${activity.title}`} className="h-7 px-2 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={handleDelete}>
            <TrashIcon className="h-4 w-4" />
          </Button>
        </div>
        {completing && <CompleteForm onComplete={(result) => onComplete(activity.id, result)} onClose={() => setCompleting(false)} />}
      </div>
    </li>
  );
}

export function ActivityTimeline({ activities, isLoading, onCreate, onComplete, onDelete }: ActivityTimelineProps) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex animate-pulse space-x-3">
            <div className="h-10 w-10 flex-shrink-0 rounded-full bg-gray-200"></div>
            <div className="min-w-0 flex-1">
              <div className="mb-2 h-4 w-3/4 rounded bg-gray-200"></div>
              <div className="h-3 w-1/2 rounded bg-gray-200"></div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-medium text-gray-900">Activités ({activities.length})</h3>
      <NewActivityForm onCreate={onCreate} />
      {activities.length === 0 ? (
        <div className="py-8 text-center">
          <ClockIcon className="mx-auto h-12 w-12 text-gray-400" />
          <h3 className="mt-2 text-sm font-semibold text-gray-900">Aucune activité</h3>
          <p className="mt-1 text-sm text-gray-500">Ajoutez un appel, un email, une réunion ou une note.</p>
        </div>
      ) : (
        <ul className="space-y-6">
          {activities.map((activity) => (
            <ActivityItem key={activity.id} activity={activity} onComplete={onComplete} onDelete={onDelete} />
          ))}
        </ul>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { FileText, Mail, Phone, Repeat, StickyNote, Users, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, MoreFields, NativeSelect } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { leadsApi } from '@/lib/api';
import { toDueDate } from '@/lib/dueDate';
import { t } from '@/lib/i18nScreens';
import { taskPriorityLabels, taskTypeLabels } from '@/lib/taskLabels';
import { usersApi, type SimpleUser } from '@/lib/usersApi';
import { cn, toDateInputValue } from '@/lib/utils';
import type { Lead } from '@/types/lead';
import type { CreateTaskDto, Task, TaskPriority, TaskType } from '@/types/task';

interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Rejects when nothing was saved: the form stays open, with what was typed */
  onSubmit: (data: CreateTaskDto) => Promise<unknown>;
  /** The task to edit; without it, the form creates one */
  task?: Task | null | undefined;
  /** On the page of a lead, there is no lead to choose */
  leadId?: string;
  /** What a new task starts with */
  suggestion?: Partial<Pick<Task, 'title' | 'type' | 'dueDate'>> | undefined;
}

const typeIcons: Record<TaskType, LucideIcon> = {
  Call: Phone, Email: Mail, Meeting: Users, 'Follow-up': Repeat, Note: StickyNote, Document: FileText,
};
const types = Object.keys(typeIcons) as TaskType[];
const priorities: TaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

const reminders: Record<number, () => string> = {
  15: () => t('tasks.n15MinutesAvant'),
  30: () => t('tasks.n30MinutesAvant'),
  60: () => t('tasks.n1HeureAvant'),
  120: () => t('tasks.n2HeuresAvant'),
  240: () => t('tasks.n4HeuresAvant'),
  1440: () => t('tasks.n1JourAvant'),
  2880: () => t('tasks.n2JoursAvant'),
  10080: () => t('tasks.n1SemaineAvant'),
};

type Recurrence = NonNullable<Task['recurrencePattern']>;
const recurrences: Record<Recurrence, () => string> = {
  Daily: () => t('tasks.quotidien'),
  Weekly: () => t('tasks.hebdomadaire'),
  Monthly: () => t('tasks.mensuel'),
  Custom: () => t('tasks.personnalise'),
};
/** 'Custom' only stays on the tasks that have it: with an interval, the others say it all */
const patternsFor = (task?: Task | null): Recurrence[] =>
  (Object.keys(recurrences) as Recurrence[]).filter((pattern) => pattern !== 'Custom' || task?.recurrencePattern === 'Custom');

/** The time of a task, or nothing when it is due at the end of its day (see lib/dueDate). */
function timeOf(dueDate: string): string {
  const due = new Date(dueDate);
  const time = `${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`;
  return time === '23:59' ? '' : time;
}

function startValues(task: Task | null | undefined, userId: string, suggestion?: TaskFormModalProps['suggestion']) {
  return {
    title: task?.title ?? suggestion?.title ?? '',
    leadId: task?.leadId ?? '',
    type: task?.type ?? suggestion?.type ?? ('Call' as TaskType),
    dueDate: task ? (task.dueDate && toDateInputValue(task.dueDate)) : toDateInputValue(suggestion?.dueDate ?? new Date()),
    dueTime: task?.dueDate ? timeOf(task.dueDate) : '',
    priority: task?.priority ?? ('Medium' as TaskPriority),
    assignedUserId: task?.assignedUserId || userId,
    description: task?.description ?? '',
    notes: task?.notes ?? '',
    // Until it is chosen, there is a reminder one hour before a task that has a time
    reminder: task ? String((task.hasReminder && task.reminderMinutesBefore) || '') : null as string | null,
    recurrence: (task?.isRecurring && task.recurrencePattern) || ('' as Recurrence | ''),
    recurrenceInterval: String(task?.recurrenceInterval ?? 1),
    recurrenceEndDate: task?.recurrenceEndDate ? toDateInputValue(task.recurrenceEndDate) : '',
  };
}

const leadLabel = (lead: Lead) =>
  [`${lead.firstName || ''} ${lead.lastName || ''}`.trim(), lead.company].filter(Boolean).join(', ') || lead.title || lead.email;

function TaskForm({ onClose, onSubmit, task, leadId, suggestion }: Omit<TaskFormModalProps, 'isOpen'>) {
  const { user } = useAuth();
  const isAdmin = user?.roles?.some((role) => role.toLowerCase() === 'admin') ?? false;
  const [values, setValues] = useState(() => startValues(task, user?.id ?? '', suggestion));
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [isChecked, setIsChecked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (changes: Partial<typeof values>) => setValues((current) => ({ ...current, ...changes }));

  useEffect(() => {
    if (leadId) return;
    leadsApi.getLeads({ page: 1, pageSize: 1000 })
      .then((response) => setLeads(response.data))
      .catch(() => setError(t('tasks.impossibleChargerLeads')));
  }, [leadId]);

  useEffect(() => {
    if (!isAdmin) return;
    usersApi.getSimpleUsers()
      .then(setUsers)
      .catch(() => setError(t('tasks.impossibleChargerListeUtilisateurs')));
  }, [isAdmin]);

  const missing = {
    title: !values.title.trim() && t('common.titreRequis'),
    // A task made without a lead can stay without one
    leadId: !leadId && !values.leadId && (!task || task.leadId) && t('tasks.leadRequis'),
    dueDate: !values.dueDate && t('tasks.dateEcheanceRequise'),
  };
  const errorOf = (field: keyof typeof missing) => (isChecked && missing[field]) || undefined;
  const reminder = values.reminder ?? (values.dueTime ? '60' : '');
  // A reminder that was not touched stays as it is
  const isReminderChosen = !task || values.reminder !== startValues(task, '').reminder;
  const isKnownReminder = !reminder || Number(reminder) in reminders;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (Object.values(missing).some(Boolean)) return;

    const chosenLeadId = leadId || values.leadId;
    setIsSaving(true);
    setError('');
    try {
      await onSubmit({
        title: values.title.trim(),
        type: values.type,
        dueDate: toDueDate(values.dueDate, values.dueTime),
        priority: values.priority,
        assignedUserId: values.assignedUserId,
        // An emptied text has to be sent too when the task has one
        ...((values.description.trim() || task) && { description: values.description.trim() }),
        ...((values.notes.trim() || task) && { notes: values.notes.trim() }),
        ...(chosenLeadId && { leadId: chosenLeadId }),
        ...(isReminderChosen && { hasReminder: Boolean(reminder), ...(reminder && { reminderMinutesBefore: Number(reminder) }) }),
        isRecurring: Boolean(values.recurrence),
        ...(values.recurrence && {
          recurrencePattern: values.recurrence,
          recurrenceInterval: Number(values.recurrenceInterval) || 1,
          ...(values.recurrenceEndDate && { recurrenceEndDate: toDueDate(values.recurrenceEndDate) }),
        }),
      });
      onClose();
    } catch {
      setError(t(task ? 'tasks.impossibleModifierTache' : 'tasks.impossibleCreerTache'));
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <fieldset>
        <legend className="sr-only">{t('tasks.type')}</legend>
        <div className="flex flex-wrap gap-2">
          {types.map((type) => {
            const Icon = typeIcons[type];
            return (
              <label
                key={type}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm focus-within:ring-2 focus-within:ring-ring',
                  values.type === type ? 'border-brand-700 bg-brand-50 font-medium text-brand-900' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                )}
              >
                <input type="radio" name="type" value={type} checked={values.type === type} onChange={() => set({ type })} className="sr-only" />
                <Icon className="h-4 w-4" aria-hidden="true" />
                {taskTypeLabels[type]}
              </label>
            );
          })}
        </div>
      </fieldset>

      <Field id="title" label={t('common.titre')} error={errorOf('title')}>
        <Input id="title" value={values.title} maxLength={200} onChange={(event) => set({ title: event.target.value })} placeholder={t('tasks.exAppelerClientAbc')} error={Boolean(errorOf('title'))} />
      </Field>

      {!leadId && (
        <Field id="leadId" label={t('common.lead')} error={errorOf('leadId')}>
          <NativeSelect id="leadId" value={leads ? values.leadId : ''} disabled={!leads} onChange={(event) => set({ leadId: event.target.value })}>
            <option value="" disabled>
              {!leads ? t('tasks.chargementLeads') : t(leads.length === 0 ? 'tasks.aucunLeadDisponible' : 'tasks.selectionnerLead')}
            </option>
            {leads?.map((lead) => <option key={lead.id} value={lead.id}>{leadLabel(lead)}</option>)}
          </NativeSelect>
        </Field>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field id="dueDate" label={t('tasks.dateEcheance')} error={errorOf('dueDate')}>
          <Input id="dueDate" type="date" value={values.dueDate} onChange={(event) => set({ dueDate: event.target.value })} error={Boolean(errorOf('dueDate'))} />
        </Field>
        <Field id="dueTime" label={t('tasks.heureOptionnel')}>
          <Input id="dueTime" type="time" value={values.dueTime} onChange={(event) => set({ dueTime: event.target.value })} />
        </Field>
      </div>

      <MoreFields label={t('leads.plusDetails')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="priority" label={t('tasks.priorite')}>
            <NativeSelect id="priority" value={values.priority} onChange={(event) => set({ priority: event.target.value as TaskPriority })}>
              {priorities.map((priority) => <option key={priority} value={priority}>{taskPriorityLabels[priority]}</option>)}
            </NativeSelect>
          </Field>
          {isAdmin && (
            <Field id="assignedUserId" label={t('tasks.assigner')}>
              <NativeSelect id="assignedUserId" value={values.assignedUserId} onChange={(event) => set({ assignedUserId: event.target.value })}>
                {!users.some(({ id }) => id === values.assignedUserId) && (
                  <option value={values.assignedUserId}>{task?.assignedUserName || user?.fullName || user?.email}</option>
                )}
                {users.map(({ id, fullName, email }) => <option key={id} value={id}>{fullName || email}</option>)}
              </NativeSelect>
            </Field>
          )}
          <Field id="reminder" label={t('tasks.rappel')}>
            <NativeSelect id="reminder" value={reminder} onChange={(event) => set({ reminder: event.target.value })}>
              <option value="">{t('tasks.aucunRappel')}</option>
              {!isKnownReminder && <option value={reminder}>{t('tasks.minutesAvant', { count: reminder })}</option>}
              {Object.entries(reminders).map(([minutes, label]) => <option key={minutes} value={minutes}>{label()}</option>)}
            </NativeSelect>
          </Field>
          <Field id="recurrence" label={t('tasks.frequence')}>
            <NativeSelect id="recurrence" value={values.recurrence} onChange={(event) => set({ recurrence: event.target.value as Recurrence | '' })}>
              <option value="">{t('tasks.uneFois')}</option>
              {patternsFor(task).map((pattern) => <option key={pattern} value={pattern}>{recurrences[pattern]()}</option>)}
            </NativeSelect>
          </Field>
          {values.recurrence && (
            <>
              <Field id="recurrenceInterval" label={t('tasks.intervalle')}>
                <Input id="recurrenceInterval" type="number" min="1" max="365" value={values.recurrenceInterval} onChange={(event) => set({ recurrenceInterval: event.target.value })} />
              </Field>
              <Field id="recurrenceEndDate" label={t('tasks.dateFinOptionnel')}>
                <Input id="recurrenceEndDate" type="date" value={values.recurrenceEndDate} onChange={(event) => set({ recurrenceEndDate: event.target.value })} />
              </Field>
            </>
          )}
        </div>
        <Field id="description" label={t('common.description')}>
          <Textarea id="description" rows={2} maxLength={2000} value={values.description} onChange={(event) => set({ description: event.target.value })} />
        </Field>
        <Field id="notes" label={t('common.notes')}>
          <Textarea id="notes" rows={2} maxLength={1000} value={values.notes} onChange={(event) => set({ notes: event.target.value })} />
        </Field>
      </MoreFields>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onClose} disabled={isSaving}>{t('common.cancel')}</Button>
        <Button type="submit" loading={isSaving} disabled={isSaving}>{t(task ? 'common.save' : 'common.create')}</Button>
      </div>
    </form>
  );
}

/** The one form for a task, everywhere in the app. */
export function TaskFormModal({ isOpen, onClose, task, ...props }: TaskFormModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={task ? t('tasks.modifierTache') : t('common.nouvelleTache')} size="lg">
      <TaskForm key={task?.id ?? 'new'} task={task} onClose={onClose} {...props} />
    </Modal>
  );
}

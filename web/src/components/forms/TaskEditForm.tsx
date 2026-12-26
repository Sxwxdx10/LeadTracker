'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarIcon, ClockIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Task, TaskType, TaskPriority } from '@/types/task';
import { useToast } from '@/hooks/useToast';
import { cn, toDateInputValue } from '@/lib/utils';
import { t } from '@/lib/i18nScreens';

// Built when the form opens, so that its messages are in the current language
const taskEditSchema = () => z.object({
  title: z.string().min(1, t('common.titreRequis')).max(100, t('tasks.titreNePeutPasDepasser')),
  description: z.string().max(500, t('tasks.descriptionNePeutPasDepasser')).optional(),
  type: z.enum(['Call', 'Email', 'Meeting', 'Follow-up', 'Note', 'Document']),
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
  dueDate: z.string().min(1, t('tasks.dateEcheanceRequise')),
  dueTime: z.string().optional(),
  notes: z.string().max(1000, t('tasks.notesNePeuventPasDepasser')).optional(),
  assignedUserId: z.string().optional(),
  durationMinutes: z.number().min(1, t('tasks.dureeDoitEtreMoins1')).max(480, t('tasks.dureeNePeutPasDepasser')).optional(),
});

type TaskEditFormData = z.infer<ReturnType<typeof taskEditSchema>>;

interface TaskEditFormProps {
  task: Task;
  onSubmit: (id: string, data: Partial<Task>) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
  assignedUsers?: Array<{ id: string; name: string }>;
}

const taskTypeOptions = [
  { value: 'Call', get label() { return t('common.appel'); }, icon: '📞', get description() { return t('tasks.appelTelephonique'); } },
  { value: 'Email', get label() { return t('common.email2'); }, icon: '📧', get description() { return t('tasks.envoiEmail'); } },
  { value: 'Meeting', get label() { return t('common.reunion'); }, icon: '🤝', get description() { return t('tasks.reunionPersonneOuVirtuelle'); } },
  { value: 'Follow-up', get label() { return t('common.suivi'); }, icon: '🔄', get description() { return t('tasks.suiviActionPrecedente'); } },
  { value: 'Note', get label() { return t('common.note'); }, icon: '📝', get description() { return t('tasks.noteOuRappel'); } },
  { value: 'Document', get label() { return t('common.document'); }, icon: '📄', get description() { return t('tasks.creationOuRevisionDocument'); } }
];

const priorityOptions = [
  { value: 'Low', get label() { return t('tasks.faible'); }, color: 'bg-gray-100 text-gray-800', get description() { return t('tasks.peutAttendre'); } },
  { value: 'Medium', get label() { return t('common.moyenne'); }, color: 'bg-brand-100 text-brand-800', get description() { return t('tasks.prioriteNormale'); } },
  { value: 'High', get label() { return t('common.elevee'); }, color: 'bg-orange-100 text-orange-800', get description() { return t('tasks.importantFaire'); } },
  { value: 'Urgent', get label() { return t('common.urgente'); }, color: 'bg-red-100 text-red-800', get description() { return t('tasks.tresUrgentFaireImmediatement'); } }
];

export function TaskEditForm({
  task,
  onSubmit,
  onCancel,
  isLoading = false,
  assignedUsers: _assignedUsers = []
}: TaskEditFormProps) {
  
  const [selectedType, setSelectedType] = useState<TaskType>(task.type);
  const [selectedPriority, setSelectedPriority] = useState<TaskPriority>(task.priority);
  const toast = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
  } = useForm<TaskEditFormData>({
    resolver: zodResolver(taskEditSchema()),
    defaultValues: {
      title: task.title,
      description: task.description || '',
      type: task.type,
      priority: task.priority,
      dueDate: task.dueDate ? toDateInputValue(task.dueDate) : '',
      dueTime: task.dueDate ? new Date(task.dueDate).toTimeString().slice(0, 5) : '',
      notes: task.notes || '',
      assignedUserId: task.assignedUserId || '',
      durationMinutes: task.durationMinutes || 30,
    } as TaskEditFormData
  });

  const handleFormSubmit = async (data: TaskEditFormData) => {
    try {
      // Combine date and time if both are provided
      let dueDate = data.dueDate;
      if (data.dueTime && data.dueDate) {
        const [hours, minutes] = data.dueTime.split(':');
        // Create date in local timezone properly
        const localDate = new Date(data.dueDate + 'T00:00:00'); // Force local timezone interpretation
        localDate.setHours(parseInt(hours || '0'), parseInt(minutes || '0'), 0, 0);
        // Convert to UTC for storage
        dueDate = localDate.toISOString();
      } else if (data.dueDate) {
        // If only date is provided, treat as end of day in local timezone
        const localDate = new Date(data.dueDate + 'T00:00:00'); // Force local timezone interpretation
        localDate.setHours(23, 59, 59, 999); // End of day
        dueDate = localDate.toISOString();
      }

      // Build task data object, only including optional properties when they have values
      const taskData: Partial<Task> = {
        title: data.title,
        type: data.type,
        dueDate,
        priority: data.priority,
        description: data.description ?? '',
        notes: data.notes ?? '',
      };

      // Conditionally add optional properties
      if (data.assignedUserId) {
        taskData.assignedUserId = data.assignedUserId;
      }
      if (data.durationMinutes) {
        taskData.durationMinutes = data.durationMinutes;
      }

      await onSubmit(task.id, taskData);
      
      toast.success(
        t('tasks.tacheMiseJour'),
        t('tasks.tacheEteMiseJourSucces2', { title: data.title })
      );
      
    } catch (error) {
      console.error('Error updating task:', error);
      toast.error(
        t('tasks.erreurMiseJour'),
        t('tasks.impossibleMettreJourTacheVeuillez')
      );
    }
  };

  const handleTypeChange = (type: TaskType) => {
    setSelectedType(type);
    setValue('type', type);
  };

  const handlePriorityChange = (priority: TaskPriority) => {
    setSelectedPriority(priority);
    setValue('priority', priority);
  };

  return (
    <div className="border border-gray-200 rounded-lg p-6 bg-white shadow-sm">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-lg font-semibold text-gray-900">{t('tasks.modifierTache')}</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={onCancel}
          disabled={isLoading}
        >
          {t('common.cancel')}
        </Button>
      </div>

      <form onSubmit={handleSubmit(handleFormSubmit as any)} className="space-y-6">
        {/* Title */}
        <div className="space-y-2">
          <Label htmlFor="title">{t('tasks.titre')}</Label>
          <Input
            id="title"
            {...register('title')}
            placeholder={t('tasks.entrezTitreTache')}
            className={cn(errors.title && 'border-red-500')}
          />
          {errors.title && (
            <p className="text-sm text-red-600">{errors.title.message}</p>
          )}
        </div>

        {/* Description */}
        <div className="space-y-2">
          <Label htmlFor="description">{t('common.description')}</Label>
          <Textarea
            id="description"
            {...register('description')}
            placeholder={t('tasks.decrivezTache')}
            rows={3}
            className={cn(errors.description && 'border-red-500')}
          />
          {errors.description && (
            <p className="text-sm text-red-600">{errors.description.message}</p>
          )}
        </div>

        {/* Type and Priority */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Task Type */}
          <div className="space-y-2">
            <Label>{t('tasks.typeTache')}</Label>
            <div className="grid grid-cols-2 gap-2">
              {taskTypeOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleTypeChange(option.value as TaskType)}
                  className={cn(
                    'p-3 rounded-lg border text-left transition-all',
                    selectedType === option.value
                      ? 'border-brand-500 bg-brand-50 text-brand-700'
                      : 'border-gray-200 hover:border-gray-300'
                  )}
                >
                  <div className="flex items-center space-x-2">
                    <span className="text-lg">{option.icon}</span>
                    <div>
                      <div className="font-medium text-sm">{option.label}</div>
                      <div className="text-xs text-gray-500">{option.description}</div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Priority */}
          <div className="space-y-2">
            <Label>{t('tasks.priorite2')}</Label>
            <div className="space-y-2">
              {priorityOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handlePriorityChange(option.value as TaskPriority)}
                  className={cn(
                    'w-full p-3 rounded-lg border text-left transition-all',
                    selectedPriority === option.value
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-gray-200 hover:border-gray-300'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">{option.label}</div>
                      <div className="text-sm text-gray-500">{option.description}</div>
                    </div>
                    <Badge className={option.color}>
                      {option.label}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Due Date and Time */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <Label htmlFor="dueDate">{t('tasks.dateEcheance2')}</Label>
            <div className="relative">
              <CalendarIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                id="dueDate"
                type="date"
                {...register('dueDate')}
                className={cn('pl-10', errors.dueDate && 'border-red-500')}
              />
            </div>
            {errors.dueDate && (
              <p className="text-sm text-red-600">{errors.dueDate.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="dueTime">{t('tasks.heureOptionnel')}</Label>
            <div className="relative">
              <ClockIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                id="dueTime"
                type="time"
                {...register('dueTime')}
                className="pl-10"
              />
            </div>
          </div>
        </div>

        {/* Notes */}
        <div className="space-y-2">
          <Label htmlFor="notes">{t('common.notes')}</Label>
          <Textarea
            id="notes"
            {...register('notes')}
            placeholder={t('tasks.notesSupplementaires')}
            rows={3}
            className={cn(errors.notes && 'border-red-500')}
          />
          {errors.notes && (
            <p className="text-sm text-red-600">{errors.notes.message}</p>
          )}
        </div>

        {/* Submit Button */}
        <div className="flex justify-end space-x-3 pt-4 border-t">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isLoading}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            disabled={isLoading}
            className="min-w-[120px]"
          >
            {isLoading ? t('tasks.miseJour') : t('common.update')}
          </Button>
        </div>
      </form>
    </div>
  );
}

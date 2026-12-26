'use client';

import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarIcon, ClockIcon, UserIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select-radix';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { CreateTaskDto, TaskType, TaskPriority } from '@/types/task';
import { useToast } from '@/hooks/useToast';
import { cn } from '@/lib/utils';
import { usersApi, SimpleUser } from '@/lib/usersApi';
import { useAuth } from '@/contexts/AuthContext';
import { getLocale, t } from '@/lib/i18nScreens';

// Built when the form opens, so that its messages are in the current language
const taskSchema = () => z.object({
  title: z.string().min(1, t('common.titreRequis')).max(100, t('tasks.titreNePeutPasDepasser')),
  description: z.string().max(500, t('tasks.descriptionNePeutPasDepasser')).optional(),
  type: z.enum(['Call', 'Email', 'Meeting', 'Follow-up', 'Note', 'Document']),
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
  dueDate: z.string().min(1, t('tasks.dateEcheanceRequise')),
  dueTime: z.string().optional(),
  notes: z.string().max(1000, t('tasks.notesNePeuventPasDepasser')).optional(),
  assignedUserId: z.string().min(1, t('tasks.assignationObligatoire')),
  durationMinutes: z.number().min(1, t('tasks.dureeDoitEtreMoins1')).max(480, t('tasks.dureeNePeutPasDepasser')).optional(),
  // Reminder fields
  hasReminder: z.boolean().optional(),
  reminderMinutesBefore: z.number().min(1).max(10080).optional(), // Max 1 week
  // Recurrence fields
  isRecurring: z.boolean().optional(),
  recurrencePattern: z.enum(['Daily', 'Weekly', 'Monthly', 'Custom']).optional(),
  recurrenceInterval: z.number().min(1).max(365).optional(),
  recurrenceEndDate: z.string().optional(),
});

type TaskFormData = z.infer<ReturnType<typeof taskSchema>>;

interface TaskCreationFormProps {
  leadId?: string;
  onSubmit: (data: CreateTaskDto) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
  assignedUsers?: SimpleUser[]; // This will be ignored, we fetch users internally
  defaultValues?: Partial<TaskFormData>;
}

// Task type options with icons and descriptions
const taskTypeOptions = [
  { value: 'Call' as const, get label() { return t('tasks.appelTelephonique'); }, icon: '📞', get description() { return t('tasks.appelClientOuProspect'); } },
  { value: 'Email' as const, get label() { return t('common.email2'); }, icon: '📧', get description() { return t('tasks.envoiOuReponseEmail'); } },
  { value: 'Meeting' as const, get label() { return t('common.reunion'); }, icon: '🤝', get description() { return t('tasks.reunionPersonneOuLigne'); } },
  { value: 'Follow-up' as const, get label() { return t('common.suivi'); }, icon: '🔄', get description() { return t('tasks.actionSuiviOuRelance'); } },
  { value: 'Note' as const, get label() { return t('common.note'); }, icon: '📝', get description() { return t('tasks.ajoutNotesOuDocumentation'); } },
  { value: 'Document' as const, get label() { return t('common.document'); }, icon: '📄', get description() { return t('tasks.creationOuRevisionDocument'); } },
];

// Priority options with colors
const priorityOptions = [
  { value: 'Low' as const, get label() { return t('tasks.faible'); }, color: 'bg-gray-100 text-gray-800', get description() { return t('tasks.peutEtreFaitPlusTard'); } },
  { value: 'Medium' as const, get label() { return t('common.moyenne'); }, color: 'bg-brand-100 text-brand-800', get description() { return t('tasks.prioriteNormale'); } },
  { value: 'High' as const, get label() { return t('common.elevee'); }, color: 'bg-orange-100 text-orange-800', get description() { return t('tasks.importantFaireRapidement'); } },
  { value: 'Urgent' as const, get label() { return t('common.urgente'); }, color: 'bg-red-100 text-red-800', get description() { return t('tasks.tresUrgentFaireImmediatement'); } },
];

export function TaskCreationForm({
  leadId,
  onSubmit,
  onCancel,
  isLoading = false,
  assignedUsers: _providedUsers = [],
  defaultValues
}: TaskCreationFormProps) {
  const { user } = useAuth();
  const [selectedType, setSelectedType] = useState<TaskType>(defaultValues?.type || 'Call');
  const [selectedPriority, setSelectedPriority] = useState<TaskPriority>(defaultValues?.priority || 'Medium');
  const [hasReminder, setHasReminder] = useState(true);
  const [isRecurring, setIsRecurring] = useState(false);
  const [assignedUsers, setAssignedUsers] = useState<SimpleUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const toast = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
    reset
  } = useForm<TaskFormData>({
    resolver: zodResolver(taskSchema()),
    defaultValues: {
      title: defaultValues?.title || '',
      description: defaultValues?.description || '',
      type: defaultValues?.type || 'Call',
      priority: defaultValues?.priority || 'Medium',
      dueDate: defaultValues?.dueDate || '',
      dueTime: defaultValues?.dueTime || '',
      notes: defaultValues?.notes || '',
      assignedUserId: defaultValues?.assignedUserId || '',
      durationMinutes: defaultValues?.durationMinutes || 30,
      hasReminder: true,
      reminderMinutesBefore: 60,
      isRecurring: false,
      recurrencePattern: 'Daily',
      recurrenceInterval: 1,
    }
  });

  const assignedUserId = watch('assignedUserId');
  const watchedTitle = watch('title');
  const watchedDescription = watch('description');
  const watchedDueDate = watch('dueDate');
  const watchedDueTime = watch('dueTime');

  // Load users if admin, otherwise auto-assign to current user
  useEffect(() => {
    const fetchUsers = async () => {
      const isAdmin = user?.roles?.includes('admin') || user?.roles?.includes('Admin');
      
      if (isAdmin) {
        // Admin can assign to anyone - load all users
        try {
          setLoadingUsers(true);
          const users = await usersApi.getSimpleUsers();
          setAssignedUsers(users);
          
          // Auto-select current user as default
          if (user?.id) {
            setValue('assignedUserId', user.id);
          }
        } catch (error) {
          console.error('Error fetching users:', error);
          toast.error(t('common.error'), t('tasks.impossibleChargerListeUtilisateurs'));
        } finally {
          setLoadingUsers(false);
        }
      } else {
        // Non-admin: auto-assign to self
        if (user?.id) {
          setValue('assignedUserId', user.id);
          setAssignedUsers([{
            id: user.id,
            firstName: user.firstName || '',
            lastName: user.lastName || '',
            fullName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email,
            email: user.email
          }]);
        }
        setLoadingUsers(false);
      }
    };

    fetchUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Run only once on mount

  // Get current task type info
  const currentTypeInfo = taskTypeOptions.find(option => option.value === selectedType);
  const currentPriorityInfo = priorityOptions.find(option => option.value === selectedPriority);

  const handleFormSubmit = async (data: TaskFormData) => {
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
      const taskData: CreateTaskDto = {
        title: data.title,
        type: data.type,
        dueDate,
        priority: data.priority,
        assignedUserId: data.assignedUserId, // Now required
      };

      // Conditionally add optional properties
      if (data.description) {
        taskData.description = data.description;
      }
      if (data.notes) {
        taskData.notes = data.notes;
      }
      if (leadId) {
        taskData.leadId = leadId;
      }
      
      // Reminder configuration
      if (data.hasReminder !== undefined) {
        taskData.hasReminder = data.hasReminder;
      }
      if (data.reminderMinutesBefore) {
        taskData.reminderMinutesBefore = data.reminderMinutesBefore;
      }
      
      // Recurrence configuration
      if (data.isRecurring) {
        taskData.isRecurring = data.isRecurring;
        if (data.recurrencePattern) {
          taskData.recurrencePattern = data.recurrencePattern;
        }
        if (data.recurrenceInterval) {
          taskData.recurrenceInterval = data.recurrenceInterval;
        }
        if (data.recurrenceEndDate) {
          const lastDay = new Date(data.recurrenceEndDate + 'T00:00:00'); // Local, like the due date
          lastDay.setHours(23, 59, 59, 999);
          taskData.recurrenceEndDate = lastDay.toISOString();
        }
      }

      await onSubmit(taskData);
      
      toast.success(
        t('common.tacheCreee'),
        t('common.tacheEteCreeeSucces', { title: data.title })
      );
      
      reset();
    } catch (error) {
      console.error('Error creating task:', error);
      toast.error(
        t('tasks.erreurCreation'),
        t('tasks.impossibleCreerTacheVeuillezReessayer')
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
      <div className="mb-6">
        <h3 className="text-lg font-medium text-gray-900 mb-2">
          {t('tasks.creerNouvelleTache')}
        </h3>
        <p className="text-sm text-gray-600">
          {t('tasks.remplissezInformationsCiDessousCreer')}
        </p>
      </div>

      <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-6">
        {/* Title */}
        <div>
          <Label htmlFor="title" className="form-label">
            {t('tasks.titreTache')}
          </Label>
          <Input
            id="title"
            {...register('title')}
            placeholder={t('tasks.exAppelerClientDiscuterBesoins')}
            className={cn('form-input', errors.title && 'border-red-300 focus:border-red-500 focus:ring-red-500')}
          />
          {errors.title && (
            <p className="form-error">{errors.title.message}</p>
          )}
          {watchedTitle && (
            <p className="form-help">
              {t('tasks.n100Caracteres', { count: watchedTitle.length })}
            </p>
          )}
        </div>

        {/* Type Selection */}
        <div>
          <Label className="form-label">
            {t('tasks.typeTache')}
          </Label>
          <div className="grid grid-cols-2 gap-3">
            {taskTypeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => handleTypeChange(option.value)}
                className={cn(
                  'p-3 border rounded-lg text-left transition-all hover:border-brand-500',
                  selectedType === option.value
                    ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500'
                    : 'border-gray-200 hover:bg-gray-50'
                )}
              >
                <div className="flex items-center space-x-3">
                  <span className="text-lg">{option.icon}</span>
                  <div>
                    <div className="font-medium text-sm text-gray-900">
                      {option.label}
                    </div>
                    <div className="text-xs text-gray-500">
                      {option.description}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Priority Selection */}
        <div>
          <Label className="form-label">
            {t('tasks.priorite2')}
          </Label>
          <div className="grid grid-cols-2 gap-3">
            {priorityOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => handlePriorityChange(option.value)}
                className={cn(
                  'p-3 border rounded-lg text-left transition-all hover:border-brand-500',
                  selectedPriority === option.value
                    ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500'
                    : 'border-gray-200 hover:bg-gray-50'
                )}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-sm text-gray-900">
                      {option.label}
                    </div>
                    <div className="text-xs text-gray-500">
                      {option.description}
                    </div>
                  </div>
                  <Badge className={cn('text-xs', option.color)}>
                    {option.label}
                  </Badge>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Due Date and Time */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="dueDate" className="form-label">
              {t('tasks.dateEcheance2')}
            </Label>
            <div className="relative">
              <CalendarIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                id="dueDate"
                type="date"
                {...register('dueDate')}
                className={cn('form-input pl-10', errors.dueDate && 'border-red-300 focus:border-red-500 focus:ring-red-500')}
              />
            </div>
            {errors.dueDate && (
              <p className="form-error">{errors.dueDate.message}</p>
            )}
          </div>

          <div>
            <Label htmlFor="dueTime" className="form-label">
              {t('tasks.heureOptionnel')}
            </Label>
            <div className="relative">
              <ClockIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                id="dueTime"
                type="time"
                {...register('dueTime')}
                className="form-input pl-10"
              />
            </div>
          </div>
        </div>

        {/* Duration */}
        <div>
          <Label htmlFor="durationMinutes" className="form-label">
            {t('tasks.dureeEstimeeMinutes')}
          </Label>
          <Select onValueChange={(value) => setValue('durationMinutes', parseInt(value))}>
            <SelectTrigger className="form-input">
              <SelectValue placeholder={t('tasks.selectionnerDuree')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="15">{t('tasks.n15Minutes')}</SelectItem>
              <SelectItem value="30">{t('tasks.n30Minutes')}</SelectItem>
              <SelectItem value="45">{t('tasks.n45Minutes')}</SelectItem>
              <SelectItem value="60">{t('tasks.n1Heure')}</SelectItem>
              <SelectItem value="90">1h30</SelectItem>
              <SelectItem value="120">{t('tasks.n2Heures')}</SelectItem>
              <SelectItem value="180">{t('tasks.n3Heures')}</SelectItem>
              <SelectItem value="240">{t('tasks.n4Heures')}</SelectItem>
            </SelectContent>
          </Select>
          {errors.durationMinutes && (
            <p className="form-error">{errors.durationMinutes.message}</p>
          )}
        </div>

        {/* Assigned User - Admin can choose, non-admin auto-assigned */}
        <div>
          <Label htmlFor="assignedUserId" className="form-label">
            {t('tasks.assigner2', { includes: (user?.roles?.includes('admin') || user?.roles?.includes('Admin')) && '*' })}
          </Label>
          <div className="relative">
            <UserIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
            {loadingUsers ? (
              <div className="form-input pl-10 flex items-center text-gray-500">
                {t('tasks.chargementUtilisateurs')}
              </div>
            ) : (user?.roles?.includes('admin') || user?.roles?.includes('Admin')) ? (
              // Admin: Show dropdown with all users
              <Select value={assignedUserId} onValueChange={(value) => setValue('assignedUserId', value, { shouldValidate: true })} required>
                <SelectTrigger className={cn('form-input pl-10', errors.assignedUserId && 'border-red-300')}>
                  <SelectValue placeholder={t('tasks.selectionnerUtilisateur2')} />
                </SelectTrigger>
                <SelectContent>
                  {assignedUsers.length > 0 ? (
                    assignedUsers.map((assignedUser) => (
                      <SelectItem key={assignedUser.id} value={assignedUser.id}>
                        {assignedUser.fullName}
                      </SelectItem>
                    ))
                  ) : (
                    <SelectItem value="no-users-placeholder" disabled>
                      {t('tasks.aucunUtilisateurDisponible')}
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            ) : (
              // Non-admin: Just show current user (read-only)
              <div className="form-input pl-10 flex items-center text-gray-700 bg-gray-50 cursor-not-allowed">
                {t('tasks.vous', { firstName: user?.firstName, lastName: user?.lastName })}
              </div>
            )}
          </div>
          {errors.assignedUserId && (
            <p className="form-error">{errors.assignedUserId.message}</p>
          )}
          <p className="form-help">
            {(user?.roles?.includes('admin') || user?.roles?.includes('Admin'))
              ? t('tasks.utilisateurDisponible', { count: assignedUsers.length })
              : t('tasks.assigneAutomatiquement')
            }
          </p>
        </div>

        {/* Description */}
        <div>
          <Label htmlFor="description" className="form-label">
            {t('common.description')}
          </Label>
          <Textarea
            id="description"
            {...register('description')}
            placeholder={t('tasks.decrivezDetailsTache')}
            rows={3}
            className={cn('form-input', errors.description && 'border-red-300 focus:border-red-500 focus:ring-red-500')}
          />
          {errors.description && (
            <p className="form-error">{errors.description.message}</p>
          )}
          {watchedDescription && (
            <p className="form-help">
              {t('tasks.n500Caracteres', { count: watchedDescription.length })}
            </p>
          )}
        </div>

        {/* Reminder Section */}
        <div className="border-t pt-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <Label className="form-label">{t('tasks.rappel2')}</Label>
              <p className="text-xs text-gray-500">{t('tasks.recevezRappelAvantEcheance')}</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={hasReminder}
                onChange={(e) => {
                  setHasReminder(e.target.checked);
                  setValue('hasReminder', e.target.checked);
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-600"></div>
            </label>
          </div>

          {hasReminder && (
            <div>
              <Label htmlFor="reminderMinutesBefore" className="form-label">
                {t('tasks.rappelerAvantEcheance')}
              </Label>
              <Select 
                onValueChange={(value) => setValue('reminderMinutesBefore', parseInt(value))}
                defaultValue="60"
              >
                <SelectTrigger className="form-input">
                  <SelectValue placeholder={t('tasks.selectionnerDelai')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">{t('tasks.n15MinutesAvant')}</SelectItem>
                  <SelectItem value="30">{t('tasks.n30MinutesAvant')}</SelectItem>
                  <SelectItem value="60">{t('tasks.n1HeureAvant')}</SelectItem>
                  <SelectItem value="120">{t('tasks.n2HeuresAvant')}</SelectItem>
                  <SelectItem value="240">{t('tasks.n4HeuresAvant')}</SelectItem>
                  <SelectItem value="1440">{t('tasks.n1JourAvant')}</SelectItem>
                  <SelectItem value="2880">{t('tasks.n2JoursAvant')}</SelectItem>
                  <SelectItem value="10080">{t('tasks.n1SemaineAvant')}</SelectItem>
                </SelectContent>
              </Select>
              <p className="form-help">
                {t('tasks.recevrezEmailNotificationInApp')}
              </p>
            </div>
          )}
        </div>

        {/* Recurrence Section */}
        <div className="border-t pt-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <Label className="form-label">{t('tasks.recurrence')}</Label>
              <p className="text-xs text-gray-500">{t('tasks.creerAutomatiquementTacheManiereRepetee')}</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => {
                  setIsRecurring(e.target.checked);
                  setValue('isRecurring', e.target.checked);
                }}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-600"></div>
            </label>
          </div>

          {isRecurring && (
            <div className="space-y-4">
              {/* Recurrence Pattern */}
              <div>
                <Label htmlFor="recurrencePattern" className="form-label">
                  {t('tasks.frequence')}
                </Label>
                <Select 
                  onValueChange={(value) => setValue('recurrencePattern', value as any)}
                  defaultValue="Daily"
                >
                  <SelectTrigger className="form-input">
                    <SelectValue placeholder={t('tasks.selectionnerFrequence')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Daily">{t('tasks.quotidien')}</SelectItem>
                    <SelectItem value="Weekly">{t('tasks.hebdomadaire')}</SelectItem>
                    <SelectItem value="Monthly">{t('tasks.mensuel')}</SelectItem>
                    <SelectItem value="Custom">{t('tasks.personnalise')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Recurrence Interval */}
              <div>
                <Label htmlFor="recurrenceInterval" className="form-label">
                  {t('tasks.intervalle')}
                </Label>
                <Input
                  id="recurrenceInterval"
                  type="number"
                  min="1"
                  max="365"
                  defaultValue="1"
                  {...register('recurrenceInterval', { valueAsNumber: true })}
                  className="form-input"
                />
                <p className="form-help">
                  {t('tasks.repeterTousXJoursSemaines')}
                </p>
              </div>

              {/* Recurrence End Date */}
              <div>
                <Label htmlFor="recurrenceEndDate" className="form-label">
                  {t('tasks.dateFinOptionnel')}
                </Label>
                <Input
                  id="recurrenceEndDate"
                  type="date"
                  {...register('recurrenceEndDate')}
                  className="form-input"
                />
                <p className="form-help">
                  {t('tasks.laisserVideRecurrenceSansFin')}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Notes */}
        <div>
          <Label htmlFor="notes" className="form-label">
            {t('tasks.notesPrivees')}
          </Label>
          <Textarea
            id="notes"
            {...register('notes')}
            placeholder={t('tasks.ajoutezNotesPriveesTache')}
            rows={2}
            className={cn('form-input', errors.notes && 'border-red-300 focus:border-red-500 focus:ring-red-500')}
          />
          {errors.notes && (
            <p className="form-error">{errors.notes.message}</p>
          )}
        </div>

        {/* Preview */}
        {(watchedTitle || watchedDueDate) && (
          <div className="border-t pt-6">
            <Label className="form-label mb-3">{t('tasks.apercuTache')}</Label>
            <div className="bg-gray-50 rounded-lg p-4 space-y-2">
              <div className="flex items-center space-x-2">
                <span className="text-lg">{currentTypeInfo?.icon}</span>
                <h4 className="font-medium text-gray-900">
                  {watchedTitle || t('tasks.titreTache2')}
                </h4>
              </div>
              <div className="flex items-center space-x-4 text-sm text-gray-600">
                <Badge className={currentPriorityInfo?.color}>
                  {currentPriorityInfo?.label}
                </Badge>
                {watchedDueDate && (
                  <span>{t('tasks.echeance', { toLocaleDateString: new Date(watchedDueDate).toLocaleDateString(getLocale()) })}</span>
                )}
                {watchedDueTime && (
                  <span>{t('tasks.aHeure', { time: watchedDueTime })}</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Form Actions */}
        <div className="flex justify-end space-x-3 pt-6 border-t">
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
            loading={isLoading}
            loadingText={t('tasks.creation')}
          >
            {t('tasks.creerTache')}
          </Button>
        </div>
      </form>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CalendarPlus } from 'lucide-react';
import { LeadFacts } from '@/components/lead/LeadFacts';
import { LeadActivities, LeadAttachments, LeadComments } from '@/components/lead/LeadRecords';
import { StageSteps } from '@/components/lead/StageSteps';
import { TaskList } from '@/components/lead/TaskList';
import { DeleteLeadDialog } from '@/components/leads/DeleteLeadDialog';
import { LeadNotFound } from '@/components/leads/LeadNotFound';
import { ContactButtons, GoldCard, NextActionCard } from '@/components/tasks/NextActionCard';
import { TaskFormModal } from '@/components/tasks/TaskFormModal';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { DeleteConfirmationModal } from '@/components/ui/confirmation-modal';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import { leadStatusLabels } from '@/hooks/useDynamicFilterOptions';
import { useLead, useStages, useUpdateLead } from '@/hooks/useLeads';
import { useTasksByLead } from '@/hooks/useTasks';
import { useToast } from '@/hooks/useToast';
import { nextWorkingDay, toDueDate } from '@/lib/dueDate';
import { t } from '@/lib/i18nScreens';
import { tasksApi } from '@/lib/tasksApi';
import type { CreateTaskDto, Task } from '@/types/task';

type TaskForm = { task?: Task; isFollowUp?: boolean };

export default function LeadDetailPage() {
  const leadId = useParams()?.id as string;
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const { data: lead, isLoading, error } = useLead(leadId);
  const { data: stages } = useStages();
  const updateLead = useUpdateLead();
  const { tasks, loading: areTasksLoading, error: tasksError, refreshTasks } = useTasksByLead(leadId);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [taskForm, setTaskForm] = useState<TaskForm | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [isDeletingTask, setIsDeletingTask] = useState(false);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (error || !lead) return <LeadNotFound error={error} />;

  const name = `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
  const subtitle = [name, lead.jobTitle, lead.company].filter((text) => text && text !== lead.title).join(', ');
  const isClosed = lead.status === 'Won' || lead.status === 'Lost';
  const nextTask = tasks
    .filter(({ status }) => status === 'Pending')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  const followUp = {
    title: t('leads.relancerLead', { leadName: name || lead.company || lead.title }).slice(0, 200),
    type: lead.phoneNumber ? 'Call' as const : lead.email ? 'Email' as const : 'Follow-up' as const,
    dueDate: toDueDate(nextWorkingDay()),
  };

  const changeStage = (stageId: string) =>
    updateLead.mutateAsync({ id: leadId, data: { title: lead.title, stageId } }).catch(() => undefined); // The hook says it

  const saveTask = async (data: CreateTaskDto) => {
    if (taskForm?.task) {
      await tasksApi.updateTask(taskForm.task.id, data);
    } else {
      await tasksApi.createTask(data);
    }
    toast.success(t(taskForm?.task ? 'common.tacheModifiee' : 'common.tacheCreee'));
    await refreshTasks();
  };

  const completeTask = async (task: Task) => {
    try {
      await tasksApi.completeTask(task.id);
      toast.success(t('tasks.tacheTerminee'));
      await refreshTasks();
    } catch {
      toast.error(t('tasks.impossibleTerminerTache'));
    }
  };

  const deleteTask = async () => {
    if (!taskToDelete) return;
    setIsDeletingTask(true);
    try {
      await tasksApi.deleteTask(taskToDelete.id);
      toast.success(t('common.tacheSupprimee'));
      setTaskToDelete(null);
      await refreshTasks();
    } catch {
      toast.error(t('tasks.impossibleSupprimerTache'));
    } finally {
      setIsDeletingTask(false);
    }
  };

  const taskActions = {
    onComplete: (task: Task) => void completeTask(task),
    onEdit: (task: Task) => setTaskForm({ task }),
    onDelete: setTaskToDelete,
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <Link href="/leads" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('common.leads')}
      </Link>

      <header className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-3 break-words text-2xl font-bold tracking-tight text-gray-900">
            {lead.title}
            {isClosed && <Badge variant={lead.status === 'Won' ? 'success' : 'destructive'}>{leadStatusLabels[lead.status]}</Badge>}
          </h1>
          {subtitle && <p className="mt-0.5 break-words text-sm text-gray-600">{subtitle}</p>}
        </div>
        <div className="-ml-3 flex sm:ml-0">
          <Link href={`/leads/${leadId}/edit`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>{t('common.edit')}</Link>
          <Button type="button" variant="ghost" size="sm" onClick={() => setIsDeleteOpen(true)}>{t('common.delete')}</Button>
        </div>
      </header>

      <div className="mt-4">
        <StageSteps stages={stages ?? []} stageId={lead.stageId} onChange={(stageId) => void changeStage(stageId)} disabled={updateLead.isPending} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
        {nextTask ? (
          <div className="min-w-0 lg:col-span-2">
            <NextActionCard task={nextTask} lead={lead} onLeadPage {...taskActions} />
          </div>
        ) : !areTasksLoading && !tasksError && !isClosed && (
          <div className="min-w-0 lg:col-span-2">
            <GoldCard label={t('nextAction.titre')}>
              <p className="mt-2 text-xl font-bold text-gray-900">{t('nextAction.aucune')}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" onClick={() => setTaskForm({ isFollowUp: true })}>
                  <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('nextAction.planifier')}
                </Button>
                <ContactButtons lead={lead} quiet />
              </div>
            </GoldCard>
          </div>
        )}

        <div className="min-w-0 lg:col-start-3 lg:row-span-2 lg:row-start-1">
          <LeadFacts lead={lead} />
        </div>

        <div className="min-w-0 lg:col-span-2">
          <Tabs defaultValue="tasks" variant="underline">
            <TabsList className="flex w-full justify-start overflow-x-auto">
              <TabsTrigger value="tasks">{t('common.taches')}</TabsTrigger>
              <TabsTrigger value="activities">{t('leads.activites')}</TabsTrigger>
              <TabsTrigger value="comments">{t('leads.commentaires')}</TabsTrigger>
              <TabsTrigger value="attachments">{t('leads.piecesJointes')}</TabsTrigger>
            </TabsList>

            <TabsContent value="tasks">
              {tasksError ? (
                <p role="alert" className="text-sm text-red-700">{t('leads.chargementEchoueRechargezPageReessayer')}</p>
              ) : (
                <TaskList
                  tasks={tasks.filter((task) => task !== nextTask)}
                  isLoading={areTasksLoading && tasks.length === 0}
                  currentUserId={user?.id}
                  onCreate={() => setTaskForm({})}
                  {...taskActions}
                />
              )}
            </TabsContent>
            <TabsContent value="activities"><LeadActivities leadId={leadId} /></TabsContent>
            <TabsContent value="comments"><LeadComments leadId={leadId} /></TabsContent>
            <TabsContent value="attachments"><LeadAttachments leadId={leadId} /></TabsContent>
          </Tabs>
        </div>
      </div>

      <TaskFormModal
        isOpen={taskForm !== null}
        onClose={() => setTaskForm(null)}
        onSubmit={saveTask}
        task={taskForm?.task}
        leadId={leadId}
        suggestion={taskForm?.isFollowUp ? followUp : undefined}
      />
      <DeleteConfirmationModal
        isOpen={taskToDelete !== null}
        onClose={() => setTaskToDelete(null)}
        onConfirm={deleteTask}
        title={t('tasks.supprimerTache')}
        message={t('leads.etesVouloirSupprimerTache2', { title: taskToDelete?.title })}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        isLoading={isDeletingTask}
      />
      {isDeleteOpen && (
        <DeleteLeadDialog lead={lead} onClose={() => setIsDeleteOpen(false)} onDeleted={() => router.push('/leads')} />
      )}
    </div>
  );
}

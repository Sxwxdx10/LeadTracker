'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Page } from '@/components/layout/Page';
import { NextActionCard } from '@/components/tasks/NextActionCard';
import { TaskRow, TaskRows } from '@/components/tasks/TaskRow';
import { TaskFormModal } from '@/components/tasks/TaskFormModal';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useLead, useLeadStats } from '@/hooks/useLeads';
import { useToast } from '@/hooks/useToast';
import { leadsApi } from '@/lib/api';
import { apiRequest } from '@/lib/apiClient';
import { followUpFor } from '@/lib/followUp';
import { getLocale, t } from '@/lib/i18nScreens';
import { tasksApi } from '@/lib/tasksApi';
import { formatDue } from '@/lib/taskLabels';
import { cn } from '@/lib/utils';
import type { Lead } from '@/types/lead';
import type { CreateTaskDto, MyDayTasksResponse, Task } from '@/types/task';

export default function MyDayPage() {
  const toast = useToast();
  const { user } = useAuth();
  const [day, setDay] = useState<MyDayTasksResponse | null>(null);
  const [failed, setFailed] = useState(false);
  /** The lead that nothing is planned with anymore, now that its task is done */
  const [leadToFollowUp, setLeadToFollowUp] = useState<Lead | null>(null);
  /** The task whose new date is not one of those of the menu */
  const [taskToMove, setTaskToMove] = useState<Task | null>(null);
  const { data: stats } = useLeadStats();
  const hasNoLeads = stats?.totalLeads === 0;

  const load = useCallback(async () => {
    try {
      const timeZone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
      setDay(await apiRequest<MyDayTasksResponse>(`/api/tasks/my-day?timeZone=${timeZone}`));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sections = day
    ? [
        { title: t('myDay.retard', { count: day.totalOverdueCount }), tasks: [...day.overdueTasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate)) },
        { title: t('myDay.aujourdHui', { count: day.totalTodayCount }), tasks: day.todayTasks },
        { title: t('myDay.semaine2', { count: day.totalThisWeekCount }), tasks: day.thisWeekTasks },
      ].filter((section) => section.tasks.length > 0)
    : [];
  // Among what is late, or else of the day: what is urgent, then what has waited the longest
  const next = sections[0]?.tasks.find(({ priority }) => priority === 'Urgent') ?? sections[0]?.tasks[0];
  const { data: nextLead } = useLead(next?.leadId ?? '');

  const complete = async (task: Task) => {
    try {
      await apiRequest(`/api/tasks/${task.id}/complete`, { method: 'POST' });
      toast.success(t('tasks.tacheTerminee'), task.title);
      await load();
    } catch {
      toast.error(t('common.error'), t('tasks.impossibleTerminerTache'));
      return;
    }
    if (task.leadId) await offerFollowUp(task.leadId);
  };

  const postpone = async (task: Task, dueDate?: string) => {
    if (!dueDate) {
      setTaskToMove(task);
      return;
    }
    try {
      await tasksApi.updateTask(task.id, { dueDate });
      toast.success(t('postpone.tacheReportee', { date: formatDue(dueDate) }), task.title);
      await load();
    } catch {
      toast.error(t('common.error'), t('postpone.impossibleReporterTache'));
    }
  };

  const saveMovedTask = async (task: Task, data: CreateTaskDto) => {
    await tasksApi.updateTask(task.id, data);
    toast.success(t('postpone.tacheReportee', { date: formatDue(data.dueDate) }), data.title);
    await load();
  };

  const offerFollowUp = async (leadId: string) => {
    try {
      const [lead, tasks] = await Promise.all([leadsApi.getLead(leadId), tasksApi.getTasksByLead(leadId)]);
      const isOpen = !['Won', 'Lost', 'Cancelled'].includes(lead.status);
      if (isOpen && !tasks.some(({ status }) => status === 'Pending')) setLeadToFollowUp(lead);
    } catch {
      // The task is done all the same: the board still says that nothing is planned with this lead
    }
  };

  const planFollowUp = async (data: CreateTaskDto) => {
    await tasksApi.createTask(data);
    toast.success(t('common.tacheCreee'), data.title);
    await load();
  };

  return (
    <Page
      title={t('common.maJournee')}
      subtitle={new Intl.DateTimeFormat(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}
    >
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {t('myDay.echecChargementTaches')}
          <Button type="button" size="sm" variant="outline" onClick={() => void load()}>{t('app.reessayer')}</Button>
        </div>
      )}

      {!day && !failed && (
        <div className="animate-pulse space-y-3" aria-label={t('common.loading')}>
          <div className="h-40 rounded-lg bg-gray-200" />
          <div className="h-16 rounded-lg bg-gray-200" />
          <div className="h-16 rounded-lg bg-gray-200" />
        </div>
      )}

      {day && !next && (
        <div className="rounded-lg border border-gray-200 bg-white px-4 py-12 text-center">
          <h2 className="text-lg font-semibold text-gray-900">{t(hasNoLeads ? 'myDay.bienvenue' : 'myDay.rienPrevu')}</h2>
          <p className="mt-1 text-sm text-gray-600">{t(hasNoLeads ? 'myDay.premierLeadComment' : 'myDay.choisirLead')}</p>
          <Link href="/leads" className={cn(buttonVariants({ className: 'mt-5' }), hasNoLeads && 'bg-gold-500 text-gray-900 hover:bg-gold-400')}>
            {t(hasNoLeads ? 'myDay.premierLead' : 'myDay.voirLeads')}
          </Link>
        </div>
      )}

      <div className="space-y-8">
        {sections.map(({ title, tasks }) => {
          const others = tasks.filter((task) => task !== next);
          return (
            <section key={title} className="space-y-3">
              <h2 className="font-semibold text-gray-900">{title}</h2>
              {next && others.length < tasks.length && <NextActionCard task={next} lead={nextLead} onComplete={(task) => void complete(task)} onPostpone={(task, dueDate) => void postpone(task, dueDate)} />}
              {others.length > 0 && (
                <TaskRows>
                  {others.map((task) => (
                    <TaskRow key={task.id} task={task} currentUserId={user?.id} onComplete={(done) => void complete(done)} onPostpone={(late, dueDate) => void postpone(late, dueDate)} />
                  ))}
                </TaskRows>
              )}
            </section>
          );
        })}
      </div>

      <TaskFormModal
        isOpen={leadToFollowUp !== null}
        onClose={() => setLeadToFollowUp(null)}
        onSubmit={planFollowUp}
        {...(leadToFollowUp && { leadId: leadToFollowUp.id, suggestion: followUpFor(leadToFollowUp) })}
      />
      {taskToMove && (
        <TaskFormModal isOpen task={taskToMove} onClose={() => setTaskToMove(null)} onSubmit={(data) => saveMovedTask(taskToMove, data)} />
      )}
    </Page>
  );
}

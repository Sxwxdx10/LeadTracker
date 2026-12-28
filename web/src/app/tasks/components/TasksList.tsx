'use client';

import React, { useMemo, useState } from 'react';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { TaskRow, TaskRows } from '@/components/tasks/TaskRow';
import { Input } from '@/components/ui/input';
import Loading from '@/components/ui/loading';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { t } from '@/lib/i18nScreens';
import { cn } from '@/lib/utils';
import type { Task } from '@/types/task';

interface TasksListProps {
  tasks: Task[];
  loading?: boolean;
  currentUserId?: string | undefined;
  onEdit: (task: Task) => void;
  onDelete: (taskId: string) => void;
  onComplete: (taskId: string) => void;
}

const tabs = [
  { value: 'today', get label() { return t('common.aujourdHui'); }, get empty() { return t('tasks.aucuneTacheAujourdHui'); } },
  { value: 'overdue', get label() { return t('common.retard'); }, get empty() { return t('tasks.aucuneTacheRetard'); } },
  { value: 'upcoming', get label() { return t('tasks.venir'); }, get empty() { return t('tasks.aucuneTacheVenir'); } },
  { value: 'completed', get label() { return t('tasks.terminees'); }, get empty() { return t('tasks.aucuneTacheTerminee'); } },
] as const;

type TabValue = (typeof tabs)[number]['value'];

/** The tasks of each tab. A task due earlier today is both for today and late. */
function sortIntoTabs(tasks: Task[]): Record<TabValue, Task[]> {
  const now = new Date();
  const today = now.toDateString();
  const pending = tasks.filter((task) => task.status === 'Pending');
  const isToday = (task: Task) => new Date(task.dueDate).toDateString() === today;
  return {
    today: pending.filter(isToday),
    overdue: pending.filter((task) => new Date(task.dueDate) < now),
    upcoming: pending.filter((task) => new Date(task.dueDate) >= now && !isToday(task)),
    completed: tasks.filter((task) => task.status === 'Completed'),
  };
}

export default function TasksList({ tasks, loading = false, currentUserId, onEdit, onDelete, onComplete }: TasksListProps) {
  const [search, setSearch] = useState('');
  const [chosenTab, setChosenTab] = useState<TabValue | null>(null);

  const all = useMemo(() => sortIntoTabs(tasks), [tasks]);
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    if (!words) return all;
    return sortIntoTabs(tasks.filter((task) =>
      [task.title, task.description, task.leadTitle].some((text) => text?.toLowerCase().includes(words))));
  }, [all, search, tasks]);

  // Until a tab is chosen, the page opens on the tasks that wait
  const activeTab = chosenTab ?? (all.today.length === 0 && all.overdue.length > 0 ? 'overdue' : 'today');

  if (loading) {
    return <Loading />;
  }

  return (
    <Tabs value={activeTab} onValueChange={(value) => setChosenTab(value as TabValue)} defaultValue="today" variant="underline">
      <TabsList className="flex w-full justify-start overflow-x-auto">
        {tabs.map(({ value, label }) => (
          <TabsTrigger key={value} value={value} className="px-3">
            {label}
            {value !== 'completed' && all[value].length > 0 && (
              <span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-semibold', value === 'overdue' ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-700')}>
                {all[value].length}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>

      {tasks.length > 0 && (
        <div className="relative mt-4">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" aria-hidden="true" />
          <Input
            type="search"
            aria-label={t('tasks.rechercherTache')}
            placeholder={t('tasks.rechercherTache')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-10"
          />
        </div>
      )}

      {tabs.map(({ value, empty }) => (
        <TabsContent key={value} value={value}>
          {shown[value].length === 0 ? (
            <p className="py-12 text-center text-sm text-gray-600">{empty}</p>
          ) : (
            <TaskRows>
              {shown[value].map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  currentUserId={currentUserId}
                  onComplete={() => onComplete(task.id)}
                  onEdit={onEdit}
                  onDelete={() => onDelete(task.id)}
                />
              ))}
            </TaskRows>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}

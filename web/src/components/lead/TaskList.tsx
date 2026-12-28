'use client';

import { useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { TaskRow, TaskRows } from '@/components/tasks/TaskRow';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { t } from '@/lib/i18nScreens';
import type { Task } from '@/types/task';

interface TaskListProps {
  tasks: Task[];
  isLoading?: boolean;
  currentUserId?: string | undefined;
  onCreate: () => void;
  onComplete: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
}

/** The tasks of a lead: the ones to do, and behind a button the ones that are over. */
export function TaskList({ tasks, isLoading = false, currentUserId, onCreate, onComplete, onEdit, onDelete }: TaskListProps) {
  const [showsDone, setShowsDone] = useState(false);

  if (isLoading) return <Skeleton className="h-24 w-full" />;

  const toDo = tasks.filter(({ status }) => status === 'Pending');
  const done = tasks.filter(({ status }) => status !== 'Pending');
  const rows = (some: Task[]) => (
    <TaskRows>
      {some.map((task) => (
        <TaskRow key={task.id} task={task} showLead={false} currentUserId={currentUserId} onComplete={onComplete} onEdit={onEdit} onDelete={onDelete} />
      ))}
    </TaskRows>
  );

  return (
    <div className="space-y-4">
      {toDo.length > 0 && rows(toDo)}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onCreate}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {t('common.nouvelleTache')}
        </Button>
        {done.length > 0 && (
          <Button type="button" size="sm" variant="ghost" aria-expanded={showsDone} onClick={() => setShowsDone(!showsDone)}>
            {t('leads.tachesTerminees', { count: done.length })}
            <ChevronDown className={`ml-1 h-4 w-4 transition-transform ${showsDone ? 'rotate-180' : ''}`} aria-hidden="true" />
          </Button>
        )}
      </div>
      {showsDone && done.length > 0 && rows(done)}
    </div>
  );
}

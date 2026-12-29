'use client';

import Link from 'next/link';
import { Bell, Check, Pencil, Trash2 } from 'lucide-react';
import { PostponeMenu, type PostponeMenuProps } from '@/components/tasks/PostponeMenu';
import { t } from '@/lib/i18nScreens';
import { formatDue, taskPriorityLabels, taskTypeLabels } from '@/lib/taskLabels';
import { cn, formatDateTime } from '@/lib/utils';
import type { Task } from '@/types/task';

interface TaskRowProps {
  task: Task;
  onComplete?: ((task: Task) => void) | undefined;
  /** Asks for another day, chosen in a menu */
  onPostpone?: PostponeMenuProps['onPostpone'];
  onEdit?: ((task: Task) => void) | undefined;
  onDelete?: ((task: Task) => void) | undefined;
  /** Not on the page of the lead itself */
  showLead?: boolean;
  /** The user does not need to read their own name */
  currentUserId?: string | undefined;
}

/** A task on one or two lines. Only what is out of the ordinary has a color. */
export function TaskRow({ task, onComplete, onPostpone, onEdit, onDelete, showLead = true, currentUserId }: TaskRowProps) {
  const isPending = task.status === 'Pending';
  const isLate = isPending && new Date(task.dueDate) < new Date();
  const isPressing = isPending && (task.priority === 'High' || task.priority === 'Urgent');
  const when = task.completedAt
    ? t('leads.termine2', { completedAt: formatDateTime(task.completedAt) })
    : formatDue(task.dueDate);

  return (
    <li className="flex items-start gap-3 px-3 py-3 sm:px-4">
      {isPending && onComplete ? (
        <button
          type="button"
          onClick={() => onComplete(task)}
          title={t('tasks.marquerCommeTerminee')}
          aria-label={t('tasks.terminerTache', { title: task.title })}
          className="group -m-2 flex-shrink-0 rounded-full p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-gray-300 text-transparent transition-colors group-hover:border-brand-700 group-hover:bg-brand-700 group-hover:text-white">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      ) : (
        <span className={cn('flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full', isPending ? 'border-2 border-gray-300' : 'bg-gray-100 text-gray-500')}>
          {!isPending && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
        </span>
      )}

      <div className="min-w-0 flex-1">
        <h3 className={cn('break-words font-medium text-gray-900', !isPending && 'text-gray-500 line-through')}>
          {task.title}
          {isPressing && (
            <span
              className={cn(
                'ml-2 inline-block rounded-full px-2 py-0.5 align-middle text-xs font-semibold',
                task.priority === 'Urgent' ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-800'
              )}
            >
              {taskPriorityLabels[task.priority]}
            </span>
          )}
        </h3>
        {task.description && <p className="truncate text-sm text-gray-600">{task.description}</p>}
        <p className="flex flex-wrap gap-x-3 text-sm text-gray-600">
          <time dateTime={task.dueDate} className={cn(isLate && 'font-medium text-red-700')}>{when}</time>
          <span>{taskTypeLabels[task.type] ?? task.type}</span>
          {task.durationMinutes ? <span>{t('common.min', { durationMinutes: task.durationMinutes })}</span> : null}
          {task.hasReminder && isPending && <Bell role="img" aria-label={t('tasks.rappel')} className="h-3.5 w-3.5 self-center text-gray-500" />}
          {task.assignedUserName && task.assignedUserId !== currentUserId && <span>{task.assignedUserName}</span>}
          {showLead && task.leadTitle && (
            task.leadId
              ? <Link href={`/leads/${task.leadId}`} className="font-medium text-brand-800 hover:underline">{task.leadTitle}</Link>
              : <span>{task.leadTitle}</span>
          )}
        </p>
      </div>

      {onPostpone && isPending && <PostponeMenu task={task} onPostpone={onPostpone} compact />}
      {(onEdit || onDelete) && (
        <div className="flex flex-shrink-0 text-gray-500">
          {onEdit && (
            <button type="button" title={t('common.edit')} onClick={() => onEdit(task)} className="rounded-md p-2 hover:bg-gray-100 hover:text-gray-900">
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onDelete && (
            <button type="button" title={t('common.delete')} onClick={() => onDelete(task)} className="rounded-md p-2 hover:bg-red-50 hover:text-red-700">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** The rows share one card, with a line between them. */
export function TaskRows({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">{children}</ul>;
}

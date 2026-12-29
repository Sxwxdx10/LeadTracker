'use client';

import { CalendarClock } from 'lucide-react';
import { Menu } from '@/components/ui/menu';
import { inOneWeek, moveDueDate, nextWorkingDay } from '@/lib/dueDate';
import { t } from '@/lib/i18nScreens';
import { formatDue } from '@/lib/taskLabels';
import type { Task } from '@/types/task';

export interface PostponeMenuProps {
  task: Task;
  /** Without a date, the user wants to choose another one */
  onPostpone: (task: Task, dueDate?: string) => void;
  /** Only the icon, on the rows */
  compact?: boolean;
}

/** Nobody answered: the task moves to another day, in two clicks. */
export function PostponeMenu({ task, onPostpone, compact = false }: PostponeMenuProps) {
  const days = [nextWorkingDay(), inOneWeek()].map((day) => moveDueDate(task.dueDate, day));
  const icon = <CalendarClock className={compact ? 'h-4 w-4' : 'mr-2 h-4 w-4'} aria-hidden="true" />;

  return (
    <Menu
      label={compact ? t('postpone.reporterTache', { title: task.title }) : t('postpone.reporter')}
      icon={icon}
      showLabel={!compact}
      items={[
        ...days.map((dueDate) => ({ label: formatDue(dueDate), onSelect: () => onPostpone(task, dueDate) })),
        { label: t('postpone.autreDate'), onSelect: () => onPostpone(task) },
      ]}
    />
  );
}

import { getLocale, t } from '@/lib/i18nScreens';
import type { TaskPriority, TaskType } from '@/types/task';

export const taskTypeLabels: Record<TaskType, string> = {
  get Call() { return t('common.appel'); },
  get Email() { return t('common.email2'); },
  get Meeting() { return t('common.reunion'); },
  get 'Follow-up'() { return t('common.suivi'); },
  get Note() { return t('common.note'); },
  get Document() { return t('common.document'); },
};

export const taskPriorityLabels: Record<TaskPriority, string> = {
  get Urgent() { return t('common.urgente'); },
  get High() { return t('common.elevee'); },
  get Medium() { return t('common.moyenne'); },
  get Low() { return t('tasks.basse'); },
};

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** When a task is due, in the fewest words: "Hier", "Aujourd'hui, 14 h 30", "jeu. 15 janv.". */
export function formatDue(dueDate: string, now: Date = new Date()): string {
  const due = new Date(dueDate);
  const daysAway = Math.round((startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000);
  const day =
    daysAway === 0 ? t('common.aujourdHui')
    : daysAway === -1 ? t('nextAction.hier')
    : daysAway === 1 ? t('nextAction.demain')
    : new Intl.DateTimeFormat(getLocale(), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(due.getFullYear() !== now.getFullYear() && { year: 'numeric' as const }),
      }).format(due);
  // A task without a time is due at the end of its day (see lib/dueDate)
  if (due.getHours() === 23 && due.getMinutes() === 59) return day;
  const time = new Intl.DateTimeFormat(getLocale(), { hour: 'numeric', minute: '2-digit' }).format(due);
  return t('nextAction.dateHeure', { day, time });
}

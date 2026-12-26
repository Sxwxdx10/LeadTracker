import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { t } from '@/lib/i18nScreens';
import { usersApi, type SimpleUser } from '@/lib/usersApi';
import type { TaskType } from '@/types/task';

export const TASK_TYPES: { value: TaskType; readonly label: string }[] = [
  { value: 'Call', get label() { return t('tasks.appelTelephonique'); } },
  { value: 'Email', get label() { return t('common.email2'); } },
  { value: 'Meeting', get label() { return t('common.reunion'); } },
  { value: 'Follow-up', get label() { return t('common.suivi'); } },
  { value: 'Note', get label() { return t('common.note'); } },
  { value: 'Document', get label() { return t('common.document'); } },
];

export const SELECT_CLASS =
  'h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500';

/** Who can do the next step. The current user is always there, even when the others can't be loaded. */
export function useAssignees(): { currentUserId: string; choices: Pick<SimpleUser, 'id' | 'fullName'>[] } {
  const { user } = useAuth();
  const [users, setUsers] = useState<SimpleUser[]>([]);

  useEffect(() => {
    let left = false;
    usersApi.getSimpleUsers().then(
      (found) => { if (!left) setUsers(found); },
      (error) => console.error('Error fetching users:', error)
    );
    return () => { left = true; };
  }, []);

  const choices = users.some((choice) => choice.id === user?.id) || !user
    ? users
    : [{ id: user.id, fullName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email }, ...users];
  return { currentUserId: user?.id ?? '', choices };
}

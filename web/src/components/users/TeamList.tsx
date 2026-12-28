'use client';

import { MoreHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { getLocale, t } from '@/lib/i18nScreens';
import { cn } from '@/lib/utils';
import { ROLE_DISPLAY_NAMES, type User, type UserInvitation } from '@/types/user';

/** The role of nearly everyone goes without saying */
const roleNames = (roles: string[]) => roles
  .filter((role) => role.toLowerCase() !== 'user')
  .map((role) => ROLE_DISPLAY_NAMES[role.toLowerCase() as keyof typeof ROLE_DISPLAY_NAMES] ?? role)
  .join(', ');
const isAdmin = (user: User) => user.roles.some((role) => role.toLowerCase() === 'admin');
const day = (date: string) => new Date(date).toLocaleDateString(getLocale());

interface RowProps {
  name: string;
  about: string;
  role: string;
  /** Only what is out of the ordinary */
  note?: string | undefined;
  isAlarming?: boolean;
  actions: MenuItem[];
  isFaded?: boolean;
}

function Row({ name, about, role, note, isAlarming = false, actions, isFaded = false }: RowProps) {
  const initials = name.split(' ').map((word) => word.charAt(0)).join('').slice(0, 2).toUpperCase();
  return (
    <li className="flex items-center gap-3 px-3 py-3 sm:px-4">
      <span aria-hidden="true" className={cn('flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-sm font-semibold', isFaded ? 'bg-gray-100 text-gray-500' : 'bg-brand-100 text-brand-800')}>
        {initials}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate font-medium', isFaded ? 'text-gray-500' : 'text-gray-900')}>{name}</p>
        <p className="truncate text-sm text-gray-600">{about}</p>
        {note && <p className={cn('text-sm', isAlarming ? 'font-medium text-red-700' : 'text-gray-600')}>{note}</p>}
      </div>
      {role && <Badge variant="secondary">{role}</Badge>}
      {actions.length > 0 && <Menu label={t('users.actionsPour', { name })} icon={<MoreHorizontal className="h-4 w-4" aria-hidden="true" />} items={actions} />}
    </li>
  );
}

const Rows = ({ children }: { children: React.ReactNode }) => (
  <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">{children}</ul>
);

interface TeamListProps {
  users: User[];
  /** The user does not deactivate themselves here */
  currentUserId?: string | undefined;
  canManage: boolean;
  onMakeAdmin: (user: User) => void;
  onToggleStatus: (user: User) => void;
}

export function TeamList({ users, currentUserId, canManage, onMakeAdmin, onToggleStatus }: TeamListProps) {
  return (
    <Rows>
      {users.map((user) => (
        <Row
          key={user.id}
          name={user.fullName}
          about={[user.email, user.jobTitle].filter(Boolean).join(' · ')}
          role={roleNames(user.roles)}
          note={user.isActive ? undefined : t('users.desactive')}
          isFaded={!user.isActive}
          actions={!canManage || user.id === currentUserId ? [] : [
            ...(user.isActive && !isAdmin(user) ? [{ label: t('organization.makeAdmin'), onSelect: () => onMakeAdmin(user) }] : []),
            { label: user.isActive ? t('users.desactiver') : t('users.activer'), onSelect: () => onToggleStatus(user) },
          ]}
        />
      ))}
    </Rows>
  );
}

interface InvitationListProps {
  invitations: UserInvitation[];
  onCopyLink: (invitation: UserInvitation) => void;
  onResend: (invitation: UserInvitation) => void;
  onCancel: (invitation: UserInvitation) => void;
}

export function InvitationList({ invitations, onCopyLink, onResend, onCancel }: InvitationListProps) {
  return (
    <Rows>
      {invitations.map((invitation) => (
        <Row
          key={invitation.id}
          name={`${invitation.firstName} ${invitation.lastName}`}
          about={invitation.email}
          role={roleNames([invitation.role])}
          note={invitation.isExpired ? t('organization.expiree') : t('organization.expire', { toLocaleDateString: day(invitation.expiresAt) })}
          isAlarming={invitation.isExpired}
          isFaded
          actions={[
            { label: t('organization.copierLienInvitation'), onSelect: () => onCopyLink(invitation) },
            { label: t('common.renvoyerInvitation'), onSelect: () => onResend(invitation) },
            { label: t('organization.annulerInvitation'), onSelect: () => onCancel(invitation) },
          ]}
        />
      ))}
    </Rows>
  );
}

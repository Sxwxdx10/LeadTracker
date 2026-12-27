'use client';

import { useState } from 'react';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { Button } from '@/components/ui/button';
import { UsersTable } from '@/components/users/UsersTable';
import { InviteUserModal } from '@/components/users/InviteUserModal';
import { useUsers } from '@/hooks/useUsers';
import { useToast } from '@/hooks/useToast';
import { plural, t } from '@/lib/i18nScreens';

export default function UsersPage() {
  const toast = useToast();
  const { users, totalCount, isLoading, error, roles, inviteUser, toggleUserStatus, refetch } = useUsers();
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{t('users.gestionUtilisateurs')}</h1>
              <p className="text-sm text-gray-600">
                {t('users.nombreUtilisateurs', { totalCount, s: plural(totalCount) })}
              </p>
            </div>
            <Button type="button" onClick={() => setInviteOpen(true)}>
              {t('users.inviterUtilisateur')}
            </Button>
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
              <button type="button" className="ml-3 underline" onClick={() => refetch()}>
                {t('users.reessayer')}
              </button>
            </div>
          )}

          <UsersTable
            users={users}
            isLoading={isLoading}
            onToggleStatus={(user) => toggleUserStatus(user.id, !user.isActive).catch(() => undefined)} // Le hook affiche l'erreur
          />
        </div>
      </div>

      <InviteUserModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roles={roles}
        onInvite={async (data) => {
          await inviteUser(data);
          toast.success(t('users.invitationEnvoyee'), t('users.personneInvitee', { email: data.email }));
          setInviteOpen(false);
        }}
      />
    </ProtectedRoute>
  );
}

'use client';

import { useState } from 'react';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { Button } from '@/components/ui/button';
import { UsersTable } from '@/components/users/UsersTable';
import { InviteUserModal } from '@/components/users/InviteUserModal';
import { useUsers } from '@/hooks/useUsers';
import { useToast } from '@/hooks/useToast';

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
              <h1 className="text-2xl font-bold text-gray-900">Gestion des utilisateurs</h1>
              <p className="text-sm text-gray-600">
                {`${totalCount} utilisateur${totalCount === 1 ? '' : 's'}`}
              </p>
            </div>
            <Button type="button" onClick={() => setInviteOpen(true)}>
              Inviter un utilisateur
            </Button>
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
              <button type="button" className="ml-3 underline" onClick={() => refetch()}>
                Reessayer
              </button>
            </div>
          )}

          <UsersTable
            users={users}
            isLoading={isLoading}
            onToggleStatus={(user) => toggleUserStatus(user.id, !user.isActive)}
          />
        </div>
      </div>

      <InviteUserModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roles={roles}
        onInvite={async (data) => {
          await inviteUser(data);
          toast.success('Invitation envoyee', `${data.email} a ete invite.`);
          setInviteOpen(false);
        }}
      />
    </ProtectedRoute>
  );
}

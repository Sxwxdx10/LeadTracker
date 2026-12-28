'use client';

import { useCallback, useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { Page } from '@/components/layout/Page';
import { SettingsNav } from '@/components/layout/SettingsNav';
import { Button } from '@/components/ui/button';
import { ConfirmationModal } from '@/components/ui/confirmation-modal';
import { Skeleton } from '@/components/ui/skeleton';
import { InviteUserModal } from '@/components/users/InviteUserModal';
import { InvitationList, TeamList } from '@/components/users/TeamList';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/useToast';
import { useUsers } from '@/hooks/useUsers';
import { t } from '@/lib/i18nScreens';
import { usersApi } from '@/lib/users-api';
import type { User, UserInvitation } from '@/types/user';

type Question = { title: string; message: string; confirmText: string; isDestructive?: boolean; onConfirm: () => Promise<void> };

function Team() {
  const toast = useToast();
  const { user } = useAuth();
  const { users, isLoading, error, roles, inviteUser, toggleUserStatus, updateUserRoles, refetch } = useUsers({ page: 1, pageSize: 100 });
  const [invitations, setInvitations] = useState<UserInvitation[]>([]);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [isAnswering, setIsAnswering] = useState(false);
  const canManage = user?.roles?.some((role) => role.toLowerCase() === 'admin') ?? false;

  const loadInvitations = useCallback(async () => {
    try {
      setInvitations(await usersApi.getPendingInvitations());
    } catch {
      toast.error(t('organization.erreurLorsChargementInvitations'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toast is new at every render
  }, []);

  useEffect(() => {
    if (canManage) void loadInvitations();
  }, [canManage, loadInvitations]);

  const askToMakeAdmin = (member: User) => setQuestion({
    title: t('organization.makeAdmin'),
    message: t('organization.makeAdminQuestion', { name: member.fullName }),
    confirmText: t('organization.makeAdmin'),
    onConfirm: async () => {
      try {
        await updateUserRoles(member.id, ['Admin']);
        toast.success(t('organization.makeAdminDone', { name: member.fullName }));
      } catch {
        toast.error(t('organization.makeAdminFailure'));
      }
    },
  });

  const askToCancel = (invitation: UserInvitation) => setQuestion({
    title: t('organization.annulerInvitation'),
    message: t('organization.etesVouloirAnnulerInvitation'),
    confirmText: t('organization.annulerInvitation'),
    isDestructive: true,
    onConfirm: async () => {
      try {
        await usersApi.cancelInvitation(invitation.id);
        toast.success(t('organization.invitationAnnuleeSucces'));
        await loadInvitations();
      } catch {
        toast.error(t('organization.erreurLorsAnnulationInvitation'));
      }
    },
  });

  const copyLink = async ({ invitationToken }: UserInvitation) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/register?token=${invitationToken}`);
      toast.success(t('organization.lienInvitationCopiePressePapiers'));
    } catch {
      toast.error(t('assistants.copieImpossible'));
    }
  };

  const resend = async ({ id }: UserInvitation) => {
    try {
      await usersApi.resendInvitation(id);
      toast.success(t('organization.invitationRenvoyeeSucces'));
      await loadInvitations();
    } catch {
      toast.error(t('common.erreurLorsRenvoiInvitation'));
    }
  };

  return (
    <>
      <SettingsNav />
      <Page
        title={t('settings.equipe')}
        actions={canManage && (
          <Button type="button" onClick={() => setIsInviteOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('users.inviter')}
          </Button>
        )}
      >
        <div className="space-y-6">
          {error && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
              <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>{t('users.reessayer')}</Button>
            </div>
          )}

          {isLoading && users.length === 0
            ? <Skeleton className="h-40 w-full" />
            : users.length > 0 && (
              <TeamList
                users={users}
                currentUserId={user?.id}
                canManage={canManage}
                onMakeAdmin={askToMakeAdmin}
                onToggleStatus={(member) => void toggleUserStatus(member.id, !member.isActive).catch(() => undefined)} // The hook shows the error
              />
            )}

          {invitations.length > 0 && (
            <section aria-labelledby="invitations-title" className="space-y-3">
              <h2 id="invitations-title" className="font-semibold text-gray-900">{t('organization.invitationsAttente')}</h2>
              <InvitationList
                invitations={invitations}
                onCopyLink={(invitation) => void copyLink(invitation)}
                onResend={(invitation) => void resend(invitation)}
                onCancel={askToCancel}
              />
            </section>
          )}
        </div>
      </Page>

      <InviteUserModal
        isOpen={isInviteOpen}
        onClose={() => setIsInviteOpen(false)}
        roles={roles}
        onInvite={async (data) => {
          await inviteUser(data);
          toast.success(t('users.invitationEnvoyee'), t('users.personneInvitee', { email: data.email }));
          await loadInvitations();
        }}
      />
      {question && (
        <ConfirmationModal
          isOpen
          onClose={() => setQuestion(null)}
          onConfirm={async () => {
            setIsAnswering(true);
            await question.onConfirm();
            setIsAnswering(false);
            setQuestion(null);
          }}
          title={question.title}
          message={question.message}
          confirmText={question.confirmText}
          variant={question.isDestructive ? 'destructive' : 'default'}
          isLoading={isAnswering}
        />
      )}
    </>
  );
}

export default function UsersPage() {
  return <ProtectedRoute><Team /></ProtectedRoute>;
}

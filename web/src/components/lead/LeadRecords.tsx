'use client';

import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLeadRecords } from '@/hooks/useLeadRecords';
import { tasksApi } from '@/lib/tasksApi';
import { ActivityTimeline } from './ActivityTimeline';
import { AttachmentSection } from './AttachmentSection';
import { CommentSection } from './CommentSection';
import { t } from '@/lib/i18nScreens';

function LoadError() {
  return <p role="alert" className="py-8 text-center text-sm text-red-600">{t('leads.chargementEchoueRechargezPageReessayer')}</p>;
}

export function LeadActivities({ leadId }: { leadId: string }) {
  const { records, isLoading, isLoadingError, run } = useLeadRecords('activities', leadId, tasksApi.getActivities);
  if (isLoadingError) return <LoadError />;
  return (
    <ActivityTimeline
      activities={records}
      isLoading={isLoading}
      onCreate={(activity) => run(() => tasksApi.createActivity({ ...activity, leadId }), t('leads.activitePasEteAjoutee'))}
      onComplete={(id, result) => run(() => tasksApi.completeActivity(id, result), t('leads.activitePasEteTerminee'))}
      onDelete={(id) => run(() => tasksApi.deleteActivity(id), t('leads.activitePasEteSupprimee'))}
    />
  );
}

export function LeadComments({ leadId }: { leadId: string }) {
  const { user } = useAuth();
  const { records, isLoading, isLoadingError, run } = useLeadRecords('comments', leadId, tasksApi.getComments);
  if (isLoadingError) return <LoadError />;
  return (
    <CommentSection
      comments={records}
      currentUserId={user?.id}
      isLoading={isLoading}
      onCreateComment={(content, parentCommentId) =>
        run(() => tasksApi.createComment({ leadId, content, ...(parentCommentId && { parentCommentId }) }), t('leads.commentairePasEteAjoute'))}
      onUpdateComment={(id, content) => run(() => tasksApi.updateComment(id, { content }), t('leads.commentairePasEteModifie'))}
      onDeleteComment={(id) => run(() => tasksApi.deleteComment(id), t('leads.commentairePasEteSupprime'))}
    />
  );
}

export function LeadAttachments({ leadId }: { leadId: string }) {
  const { records, isLoading, isLoadingError, run } = useLeadRecords('attachments', leadId, tasksApi.getAttachments);
  if (isLoadingError) return <LoadError />;
  return (
    <AttachmentSection
      attachments={records}
      isLoading={isLoading}
      onUploadAttachment={(file) =>
        run(
          () => tasksApi.uploadAttachment({ file, leadId }),
          t('leads.pasEteAjouteFormatsAcceptes', { name: file.name })
        )}
      onDownloadAttachment={({ id, originalFileName }) =>
        run(async () => {
          const url = URL.createObjectURL(await tasksApi.downloadAttachment(id));
          const link = document.createElement('a');
          link.href = url;
          link.download = originalFileName;
          link.click();
          URL.revokeObjectURL(url);
        }, t('leads.pasEteTelecharge', { originalFileName }))}
      onDeleteAttachment={(id) => run(() => tasksApi.deleteAttachment(id), t('leads.pieceJointePasEteSupprimee'))}
    />
  );
}

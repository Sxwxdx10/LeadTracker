'use client';

import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLeadRecords } from '@/hooks/useLeadRecords';
import { tasksApi } from '@/lib/tasksApi';
import { ActivityTimeline } from './ActivityTimeline';
import { AttachmentSection } from './AttachmentSection';
import { CommentSection } from './CommentSection';

function LoadError() {
  return <p role="alert" className="py-8 text-center text-sm text-red-600">Le chargement a échoué. Rechargez la page pour réessayer.</p>;
}

export function LeadActivities({ leadId }: { leadId: string }) {
  const { records, isLoading, isLoadingError, run } = useLeadRecords('activities', leadId, tasksApi.getActivities);
  if (isLoadingError) return <LoadError />;
  return (
    <ActivityTimeline
      activities={records}
      isLoading={isLoading}
      onCreate={(activity) => run(() => tasksApi.createActivity({ ...activity, leadId }), "L'activité n'a pas été ajoutée.")}
      onComplete={(id, result) => run(() => tasksApi.completeActivity(id, result), "L'activité n'a pas été terminée.")}
      onDelete={(id) => run(() => tasksApi.deleteActivity(id), "L'activité n'a pas été supprimée.")}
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
        run(() => tasksApi.createComment({ leadId, content, ...(parentCommentId && { parentCommentId }) }), "Le commentaire n'a pas été ajouté.")}
      onUpdateComment={(id, content) => run(() => tasksApi.updateComment(id, { content }), "Le commentaire n'a pas été modifié.")}
      onDeleteComment={(id) => run(() => tasksApi.deleteComment(id), "Le commentaire n'a pas été supprimé.")}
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
          `« ${file.name} » n'a pas été ajouté. Formats acceptés : PDF, image, texte, CSV, Word, Excel ou PowerPoint, 10 Mo au maximum.`
        )}
      onDownloadAttachment={({ id, originalFileName }) =>
        run(async () => {
          const url = URL.createObjectURL(await tasksApi.downloadAttachment(id));
          const link = document.createElement('a');
          link.href = url;
          link.download = originalFileName;
          link.click();
          URL.revokeObjectURL(url);
        }, `« ${originalFileName} » n'a pas été téléchargé.`)}
      onDeleteAttachment={(id) => run(() => tasksApi.deleteAttachment(id), "La pièce jointe n'a pas été supprimée.")}
    />
  );
}

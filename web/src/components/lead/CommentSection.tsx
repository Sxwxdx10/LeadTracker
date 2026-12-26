'use client';

import React, { useState } from 'react';
import { ArrowUturnLeftIcon, ChatBubbleLeftIcon, PaperAirplaneIcon, PencilIcon, TrashIcon, UserIcon, ClockIcon } from '@heroicons/react/24/outline';
import { Comment } from '@/types/task';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/utils';
import { t } from '@/lib/i18nScreens';

interface CommentActions {
  currentUserId?: string | undefined;
  onCreateComment: (content: string, parentCommentId?: string) => Promise<boolean>;
  onUpdateComment: (id: string, content: string) => Promise<boolean>;
  onDeleteComment: (id: string) => Promise<boolean>;
}

interface CommentSectionProps extends CommentActions {
  comments: Comment[];
  isLoading?: boolean;
}

interface CommentFormProps {
  label: string;
  submitLabel: string;
  initialContent?: string;
  onSubmit: (content: string) => Promise<boolean>;
  onCancel?: () => void;
}

// The text stays in the form until it is saved
function CommentForm({ label, submitLabel, initialContent = '', onSubmit, onCancel }: CommentFormProps) {
  const [content, setContent] = useState(initialContent);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    setSaving(true);
    const saved = await onSubmit(content.trim());
    setSaving(false);
    if (saved) {
      setContent('');
      onCancel?.();
    }
  };

  return (
    <div className="space-y-3">
      <Textarea
        aria-label={label}
        placeholder={label}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={3}
        maxLength={5000}
        className="resize-none"
      />
      <div className="flex justify-end space-x-2">
        {onCancel && <Button size="sm" variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>}
        <Button size="sm" onClick={handleSubmit} disabled={!content.trim() || saving} className="flex items-center gap-2">
          <PaperAirplaneIcon className="h-4 w-4" />
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

function CommentItem({ comment, ...actions }: { comment: Comment } & CommentActions) {
  const { currentUserId, onCreateComment, onUpdateComment, onDeleteComment } = actions;
  const [mode, setMode] = useState<'read' | 'edit' | 'reply'>('read');
  const isAuthor = comment.userId === currentUserId;
  const close = () => setMode('read');

  const handleDelete = () => {
    if (window.confirm(t('leads.etesVouloirSupprimerCommentaire'))) {
      void onDeleteComment(comment.id);
    }
  };

  return (
    <li>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gray-100">
            <UserIcon className="h-4 w-4 text-gray-600" />
          </div>
          <div className="min-w-0">
            <span className="font-medium text-gray-900">{comment.userName || t('leads.utilisateurInconnu')}</span>
            <span className="ml-2 inline-flex items-center text-xs text-gray-500">
              <ClockIcon className="mr-1 h-3 w-3" />
              {formatDateTime(comment.createdAt)}
            </span>
          </div>
        </div>
        <div className="flex items-center">
          <Button size="sm" variant="ghost" aria-label={t('leads.repondre')} title={t('leads.repondre')} onClick={() => setMode('reply')}>
            <ArrowUturnLeftIcon className="h-4 w-4 text-gray-600" />
          </Button>
          {isAuthor && (
            <Button size="sm" variant="ghost" aria-label={t('leads.modifierCommentaire')} title={t('common.edit')} onClick={() => setMode('edit')}>
              <PencilIcon className="h-4 w-4 text-gray-600" />
            </Button>
          )}
          {/* The API keeps a comment that has replies */}
          {isAuthor && comment.replies.length === 0 && (
            <Button size="sm" variant="ghost" aria-label={t('leads.supprimerCommentaire')} title={t('common.delete')} onClick={handleDelete}>
              <TrashIcon className="h-4 w-4 text-red-600" />
            </Button>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-2 sm:ml-11">
        {mode === 'edit' ? (
          <CommentForm
            label={t('leads.modifierCommentaire')}
            submitLabel={t('common.sauvegarder')}
            initialContent={comment.content}
            onSubmit={(content) => onUpdateComment(comment.id, content)}
            onCancel={close}
          />
        ) : (
          <div className="whitespace-pre-wrap break-words text-gray-700">{comment.content}</div>
        )}
        {comment.editedAt && <div className="text-xs text-gray-500">{t('leads.modifie2', { editedAt: formatDateTime(comment.editedAt) })}</div>}
        {mode === 'reply' && (
          <CommentForm label={t('leads.reponse')} submitLabel={t('leads.repondre')} onSubmit={(content) => onCreateComment(content, comment.id)} onCancel={close} />
        )}
      </div>

      {comment.replies.length > 0 && (
        <ul aria-label={t('leads.reponses')} className="mt-4 space-y-4 border-l-2 border-gray-100 pl-4 sm:ml-4">
          {comment.replies.map((reply) => <CommentItem key={reply.id} comment={reply} {...actions} />)}
        </ul>
      )}
    </li>
  );
}

const countAll = (comments: Comment[]): number => comments.reduce((total, comment) => total + 1 + countAll(comment.replies), 0);

export function CommentSection({ comments, isLoading, ...actions }: CommentSectionProps) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        {/* Comment form skeleton */}
        <div className="border border-gray-200 rounded-lg p-4 animate-pulse">
          <div className="h-20 bg-gray-200 rounded mb-3"></div>
          <div className="h-8 bg-gray-200 rounded w-24"></div>
        </div>
        
        {/* Comments skeleton */}
        {[...Array(2)].map((_, i) => (
          <div key={i} className="border border-gray-200 rounded-lg p-4 animate-pulse">
            <div className="flex items-center space-x-3 mb-3">
              <div className="w-8 h-8 bg-gray-200 rounded-full"></div>
              <div className="h-4 bg-gray-200 rounded w-32"></div>
              <div className="h-3 bg-gray-200 rounded w-20"></div>
            </div>
            <div className="h-16 bg-gray-200 rounded"></div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center space-x-2">
        <ChatBubbleLeftIcon className="h-5 w-5 text-gray-400" />
        <h3 className="text-lg font-medium text-gray-900">
          {t('leads.notesCommentaires2', { comments: countAll(comments) })}
        </h3>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-4">
        <CommentForm label={t('leads.ajouterCommentaireOuNote')} submitLabel={t('common.add')} onSubmit={(content) => actions.onCreateComment(content)} />
      </div>

      {comments.length === 0 ? (
        <div className="py-8 text-center">
          <ChatBubbleLeftIcon className="mx-auto h-12 w-12 text-gray-400" />
          <h3 className="mt-2 text-sm font-semibold text-gray-900">{t('leads.aucunCommentaire')}</h3>
          <p className="mt-1 text-sm text-gray-500">{t('leads.ajoutezPremierCommentaireLead')}</p>
        </div>
      ) : (
        <ul className="space-y-6">
          {comments.map((comment) => <CommentItem key={comment.id} comment={comment} {...actions} />)}
        </ul>
      )}
    </div>
  );
}

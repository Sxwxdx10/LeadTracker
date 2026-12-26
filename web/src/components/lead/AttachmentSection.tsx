'use client';

import React, { useState, useRef } from 'react';
import { PaperClipIcon, DocumentIcon, TrashIcon, ArrowDownTrayIcon, CloudArrowUpIcon, UserIcon, ClockIcon } from '@heroicons/react/24/outline';
import { Attachment } from '@/types/task';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/utils';
import { getLocale, plural, t } from '@/lib/i18nScreens';

interface AttachmentSectionProps {
  attachments: Attachment[];
  isLoading?: boolean;
  onUploadAttachment: (file: File) => Promise<boolean>;
  onDownloadAttachment: (attachment: Attachment) => Promise<boolean>;
  onDeleteAttachment: (id: string) => Promise<boolean>;
}

// The types the API accepts
const ACCEPTED_FILES = '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.webm,.m4a,.ogg,.mp3,.wav';

// Function to format file size
const formatFileSize = (bytes: number) => {
  const units = ['leads.tailleOctets', 'leads.tailleKo', 'leads.tailleMo', 'leads.tailleGo'] as const;
  const unit = bytes === 0 ? 0 : Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const size = parseFloat((bytes / 1024 ** unit).toFixed(2));
  return t(units[unit]!, { size: size.toLocaleString(getLocale()), s: plural(size) });
};

// Function to get file icon based on mime type
const getFileIcon = (mimeType: string) => {
  if (mimeType.startsWith('image/')) {
    return '🖼️';
  } else if (mimeType.includes('pdf')) {
    return '📄';
  } else if (mimeType.includes('word') || mimeType.includes('document')) {
    return '📝';
  } else if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) {
    return '📊';
  } else if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) {
    return '📈';
  } else if (mimeType.includes('zip') || mimeType.includes('rar')) {
    return '🗜️';
  } else {
    return '📎';
  }
};

// Function to get file type color
const getFileTypeColor = (mimeType: string) => {
  if (mimeType.startsWith('image/')) {
    return 'bg-green-100 text-green-700';
  } else if (mimeType.includes('pdf')) {
    return 'bg-red-100 text-red-700';
  } else if (mimeType.includes('word') || mimeType.includes('document')) {
    return 'bg-brand-100 text-brand-700';
  } else if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) {
    return 'bg-green-100 text-green-700';
  } else if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) {
    return 'bg-orange-100 text-orange-700';
  } else if (mimeType.includes('zip') || mimeType.includes('rar')) {
    return 'bg-purple-100 text-purple-700';
  } else {
    return 'bg-gray-100 text-gray-700';
  }
};

export function AttachmentSection({ 
  attachments, 
  isLoading, 
  onUploadAttachment, 
  onDownloadAttachment,
  onDeleteAttachment 
}: AttachmentSectionProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (files: FileList | null) => {
    setIsUploading(true);
    for (const file of Array.from(files ?? [])) {
      await onUploadAttachment(file);
    }
    setIsUploading(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    void handleFileSelect(e.dataTransfer.files);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFileSelect(e.target.files);
    e.target.value = ''; // So the same file can be chosen again
  };

  const handleDeleteAttachment = (attachment: Attachment) => {
    if (window.confirm(t('leads.etesVouloirSupprimerFichier', { originalFileName: attachment.originalFileName }))) {
      void onDeleteAttachment(attachment.id);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        {/* Upload area skeleton */}
        <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 animate-pulse">
          <div className="text-center">
            <div className="h-12 w-12 bg-gray-200 rounded mx-auto mb-4"></div>
            <div className="h-4 bg-gray-200 rounded w-48 mx-auto mb-2"></div>
            <div className="h-3 bg-gray-200 rounded w-32 mx-auto"></div>
          </div>
        </div>
        
        {/* Attachments skeleton */}
        {[...Array(2)].map((_, i) => (
          <div key={i} className="border border-gray-200 rounded-lg p-4 animate-pulse">
            <div className="flex items-center space-x-3">
              <div className="h-10 w-10 bg-gray-200 rounded"></div>
              <div className="flex-1">
                <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                <div className="h-3 bg-gray-200 rounded w-1/2"></div>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center space-x-2">
        <PaperClipIcon className="h-5 w-5 text-gray-400" />
        <h3 className="text-lg font-medium text-gray-900">
          {t('leads.piecesJointes2', { count: attachments.length })}
        </h3>
      </div>

      {/* Upload Area */}
      <div
        className={`border-2 border-dashed rounded-lg p-8 transition-colors ${
          isDragging
            ? 'border-brand-500 bg-brand-50'
            : 'border-gray-300 hover:border-gray-400'
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="text-center">
          <CloudArrowUpIcon className="mx-auto h-12 w-12 text-gray-400" />
          <div className="mt-4">
            <p className="text-sm font-medium text-gray-900">
              {t('leads.glissezDeposezFichiersIci')}
            </p>
            <p className="text-sm text-gray-500">
              {t('leads.pdfImagesTexteCsvWord')}
            </p>
          </div>
          <div className="mt-4">
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="gap-2"
            >
              <DocumentIcon className="h-4 w-4" />
              {isUploading ? t('common.envoiCours') : t('leads.selectionnerFichiers')}
            </Button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleFileInputChange}
            accept={ACCEPTED_FILES}
            aria-label={t('leads.ajouterPiecesJointes')}
          />
        </div>
      </div>

      {/* Attachments List */}
      {attachments.length === 0 ? (
        <div className="text-center py-8">
          <PaperClipIcon className="mx-auto h-12 w-12 text-gray-400" />
          <h3 className="mt-2 text-sm font-semibold text-gray-900">
            {t('leads.aucunePieceJointe')}
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            {t('leads.ajoutezDocumentsImagesOuAutres')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="border border-gray-200 rounded-lg p-4 bg-white hover:shadow-sm transition-shadow"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3 flex-1 min-w-0">
                  <div className="flex-shrink-0">
                    <div className="text-2xl">
                      {getFileIcon(attachment.contentType)}
                    </div>
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {attachment.originalFileName}
                      </p>
                      <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${getFileTypeColor(attachment.contentType)}`}>
                        {attachment.contentType.split('/')[1]?.toUpperCase() || 'FILE'}
                      </span>
                    </div>
                    
                    <div className="mt-1 flex items-center space-x-4 text-xs text-gray-500">
                      <span>{formatFileSize(attachment.fileSize)}</span>
                      <div className="flex items-center">
                        <UserIcon className="h-3 w-3 mr-1" />
                        {attachment.uploadedByUserName || t('leads.utilisateurInconnu')}
                      </div>
                      <div className="flex items-center">
                        <ClockIcon className="h-3 w-3 mr-1" />
                        {formatDateTime(attachment.createdAt)}
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center space-x-2 ml-4">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('leads.telecharger', { originalFileName: attachment.originalFileName })}
                    onClick={() => void onDownloadAttachment(attachment)}
                    className="text-gray-600 hover:text-gray-700 hover:bg-gray-50"
                  >
                    <ArrowDownTrayIcon className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('leads.supprimer', { originalFileName: attachment.originalFileName })}
                    onClick={() => handleDeleteAttachment(attachment)}
                    className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

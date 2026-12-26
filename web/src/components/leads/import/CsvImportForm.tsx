'use client';

import React, { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useDropzone } from 'react-dropzone';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/useToast';
import { leadImportApi } from '@/lib/leadImportApi';
import type { ImportPreview } from '@/lib/leadImportApi';
import { DocumentArrowUpIcon } from '@heroicons/react/24/outline';
import { t } from '@/lib/i18nScreens';
import { firstPreviewChoices, importErrorText, ImportReview } from './ImportReview';

interface CsvImportFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function CsvImportForm({ onSuccess, onCancel }: CsvImportFormProps) {
  const router = useRouter();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loading, setLoading] = useState(false);

  // Handle file drop
  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const csvFile = acceptedFiles[0];
    if (!csvFile) return;

    setFile(csvFile);
    setLoading(true);

    try {
      // The server finds the columns and the separator of the file
      setPreview(await leadImportApi.previewCsv(csvFile, firstPreviewChoices()));
    } catch (error) {
      console.error('Error previewing CSV:', error);
      toast.error(t('common.error'), importErrorText(error, t('leads.erreurLorsPrevisualisationCsv')));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'text/csv': ['.csv'] },
    maxFiles: 1,
    disabled: loading || preview !== null,
  });

  if (file && preview) {
    return (
      <ImportReview
        firstPreview={preview}
        loadPreview={(choices) => leadImportApi.previewCsv(file, choices)}
        runImport={(choices) => leadImportApi.importCsv(file, choices)}
        restart={{ label: t('leads.changerFichier'), onClick: () => { setFile(null); setPreview(null); } }}
        onImported={() => { onSuccess(); router.refresh(); }}
        onCancel={onCancel}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div
        {...getRootProps()}
        className={`
          border-2 border-dashed rounded-lg p-12 text-center cursor-pointer
          transition-colors duration-200
          ${isDragActive ? 'border-brand-500 bg-brand-50' : 'border-gray-300 hover:border-gray-400'}
          ${loading ? 'opacity-50 cursor-not-allowed' : ''}
        `}
      >
        <input {...getInputProps()} />
        <DocumentArrowUpIcon className="w-16 h-16 mx-auto text-gray-400 mb-4" />
        {isDragActive ? (
          <p className="text-lg font-medium text-brand-600">
            {t('leads.deposezFichierCsvIci')}
          </p>
        ) : (
          <>
            <p className="text-lg font-medium text-gray-900 mb-2">
              {t('leads.glissezDeposezFichierCsvIci')}
            </p>
            <p className="text-sm text-gray-500 mb-4">
              {t('leads.ouCliquezSelectionnerFichier')}
            </p>
            <Button type="button" variant="outline" size="sm">
              {t('leads.selectionnerFichier')}
            </Button>
          </>
        )}
      </div>

      <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
        <h4 className="font-medium text-brand-900 mb-2">
          {t('leads.formatAttendu')}
        </h4>
        <ul className="text-sm text-brand-800 space-y-1">
          <li>{t('leads.fichierFormatCsvFrancaisOu')}</li>
          <li>{t('leads.premiereLigneTetesColonnes')}</li>
          <li>{t('leads.colonnesRecommandeesEmailPrenomNom')}</li>
          <li>{t('leads.doublonsEmailExistantSerontAutomatiquement')}</li>
        </ul>
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  );
}

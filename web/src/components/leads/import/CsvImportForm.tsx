'use client';

import React, { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useDropzone } from 'react-dropzone';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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

/** An Excel or CSV file, or rows copied from a spreadsheet. */
export function CsvImportForm({ onSuccess, onCancel }: CsvImportFormProps) {
  const id = useId();
  const router = useRouter();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [pasted, setPasted] = useState('');

  const readList = async (list: File) => {
    setFile(list);
    setLoading(true);

    try {
      // The server finds the columns and the separator of the file
      setPreview(await leadImportApi.previewCsv(list, firstPreviewChoices()));
    } catch (error) {
      console.error('Error previewing CSV:', error);
      toast.error(t('common.error'), importErrorText(error, t('leads.erreurLorsPrevisualisationCsv')));
    } finally {
      setLoading(false);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: ([dropped]) => {
      if (dropped) void readList(dropped);
    },
    onDropRejected: () => toast.error(t('common.error'), t('leads.fichierNonLisible')),
    accept: {
      'text/csv': ['.csv', '.txt', '.tsv'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'application/vnd.ms-excel': ['.xls'],
    },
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
          border-2 border-dashed rounded-lg p-8 text-center cursor-pointer
          transition-colors duration-200
          ${isDragActive ? 'border-brand-500 bg-brand-50' : 'border-gray-300 hover:border-gray-400'}
          ${loading ? 'opacity-50 cursor-not-allowed' : ''}
        `}
      >
        <input {...getInputProps()} />
        <DocumentArrowUpIcon className="w-12 h-12 mx-auto text-gray-400 mb-3" />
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

      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (pasted.trim()) void readList(new File([pasted], t('leads.listeCollee'), { type: 'text/plain' }));
        }}
      >
        <Label htmlFor={`${id}-pasted`}>{t('leads.ouCollezListe')}</Label>
        <Textarea
          id={`${id}-pasted`}
          rows={4}
          value={pasted}
          disabled={loading}
          onChange={(event) => setPasted(event.target.value)}
          aria-describedby={`${id}-pasted-help`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p id={`${id}-pasted-help`} className="text-sm text-gray-600">{t('leads.ouCollezListeAide')}</p>
          <Button type="submit" size="sm" disabled={!pasted.trim() || loading}>{t('leads.lireListe')}</Button>
        </div>
      </form>

      <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
        <h4 className="font-medium text-brand-900 mb-2">
          {t('leads.formatAttendu')}
        </h4>
        <ul className="text-sm text-brand-800 space-y-1">
          <li>{t('leads.fichierFormatCsvFrancaisOu')}</li>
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

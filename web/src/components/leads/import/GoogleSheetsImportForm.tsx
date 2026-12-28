'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { MoreFields } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/useToast';
import { leadImportApi } from '@/lib/leadImportApi';
import type { ImportPreview } from '@/lib/leadImportApi';
import { isValidGoogleSheetsUrl } from '@/lib/googleSheetsService';
import { t } from '@/lib/i18nScreens';
import { firstPreviewChoices, importErrorText, ImportReview } from './ImportReview';

interface GoogleSheetsImportFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function GoogleSheetsImportForm({ onSuccess, onCancel }: GoogleSheetsImportFormProps) {
  const router = useRouter();
  const toast = useToast();
  const [sheetUrl, setSheetUrl] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [urlError, setUrlError] = useState('');

  // Handle URL validation
  const validateUrl = (url: string): boolean => {
    if (!url.trim()) {
      setUrlError(t('leads.urlRequise'));
      return false;
    }
    if (!isValidGoogleSheetsUrl(url)) {
      setUrlError(t('leads.urlGoogleSheetsInvalide'));
      return false;
    }
    setUrlError('');
    return true;
  };

  // Handle preview
  const handlePreview = async () => {
    if (!validateUrl(sheetUrl)) return;

    setLoading(true);
    try {
      // The server finds the columns of the sheet
      setPreview(await leadImportApi.previewGoogleSheets(sheetUrl, { sheetUrl, ...firstPreviewChoices() }));
    } catch (error) {
      console.error('Error previewing Google Sheets:', error);
      toast.error(t('common.error'), importErrorText(error, t('leads.erreurLorsPrevisualisationFeuille')));
    } finally {
      setLoading(false);
    }
  };

  if (preview) {
    return (
      <ImportReview
        firstPreview={preview}
        loadPreview={(choices) => leadImportApi.previewGoogleSheets(sheetUrl, { sheetUrl, ...choices })}
        runImport={(choices) => leadImportApi.importGoogleSheets(sheetUrl, { sheetUrl, ...choices })}
        restart={{ label: t('leads.changerFeuille'), onClick: () => { setSheetUrl(''); setPreview(null); } }}
        onImported={() => { onSuccess(); router.refresh(); }}
        onCancel={onCancel}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <Label htmlFor="sheetUrl">
            {t('leads.urlFeuilleGoogleSheets')} <span className="text-red-500">*</span>
          </Label>
          <Input
            id="sheetUrl"
            type="url"
            value={sheetUrl}
            disabled={loading}
            onChange={(e) => {
              setSheetUrl(e.target.value);
              if (urlError) setUrlError('');
            }}
            placeholder={t('leads.httpsDocsGoogleComSpreadsheets')}
            className={urlError ? 'border-red-500' : ''}
          />
          {urlError && (
            <p className="text-red-500 text-sm mt-1">{urlError}</p>
          )}
          <p className="text-sm text-gray-500 mt-2">
            {t('leads.feuilleDoitEtrePubliqueOu')}
          </p>
        </div>
      </div>

      <MoreFields label={t('leads.commentObtenirUrl')}>
        <ol className="list-inside list-decimal space-y-1 text-sm text-gray-700">
          <li>{t('leads.ouvrezFeuilleGoogleSheets')}</li>
          <li>{t('leads.cliquezPartagerHautDroite')}</li>
          <li>{t('leads.choisissezToutePersonneDisposantLien')}</li>
          <li>{t('leads.copiezLienCollezCiDessus')}</li>
        </ol>
        <ul className="space-y-1 text-sm text-gray-700">
          <li>{t('leads.premiereLigneTetesColonnes')}</li>
          <li>{t('leads.colonnesRecommandeesEmailPrenomNom')}</li>
          <li>{t('leads.doublonsEmailExistantSerontAutomatiquement')}</li>
        </ul>
      </MoreFields>

      <div className="flex justify-end gap-3 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          onClick={handlePreview}
          loading={loading}
          disabled={!sheetUrl.trim()}
        >
          {t('leads.previsualiser')}
        </Button>
      </div>
    </div>
  );
}

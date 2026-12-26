'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/useToast';
import { leadImportApi } from '@/lib/leadImportApi';
import { describeImport, leadsToImport } from './importResult';
import type { ImportPreview, SheetMapping } from '@/lib/leadImportApi';
import { isValidGoogleSheetsUrl } from '@/lib/googleSheetsService';
import { CheckCircleIcon, ExclamationTriangleIcon, ArrowPathIcon, TableCellsIcon } from '@heroicons/react/24/outline';
import { getLocale, plural, t } from '@/lib/i18nScreens';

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
  const [step, setStep] = useState<'input' | 'preview' | 'importing'>('input');
  const [urlError, setUrlError] = useState('');

  // Le serveur trouve lui-même les colonnes de la feuille
  const sheetMapping: SheetMapping = { sheetUrl, columnMapping: {}, skipFirstRow: true, skipDuplicates: true };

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
      const previewData = await leadImportApi.previewGoogleSheets(sheetUrl, sheetMapping);
      setPreview(previewData);
      setStep('preview');
    } catch (error: any) {
      console.error('Error previewing Google Sheets:', error);
      toast.error(
        t('common.error'),
        error?.response?.data?.title ||
          error?.response?.data?.message ||
          error?.message ||
          t('leads.erreurLorsPrevisualisationFeuille')
      );
    } finally {
      setLoading(false);
    }
  };

  // Handle import
  const handleImport = async () => {
    if (!preview) return;

    setLoading(true);
    setStep('importing');

    try {
      const result = await leadImportApi.importGoogleSheets(sheetUrl, sheetMapping);

      const { type, title, description } = describeImport(result);
      toast.custom(type, title, description);

      onSuccess();
      router.refresh();
    } catch (error: any) {
      console.error('Error importing Google Sheets:', error);
      toast.error(
        t('common.error'),
        error?.response?.data?.title ||
          error?.response?.data?.message ||
          error?.message ||
          t('leads.erreurLorsImport')
      );
      setStep('preview');
    } finally {
      setLoading(false);
    }
  };

  // Reset form
  const handleReset = () => {
    setSheetUrl('');
    setPreview(null);
    setStep('input');
    setUrlError('');
  };

  if (step === 'input') {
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

        <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
          <h4 className="font-medium text-brand-900 mb-2 flex items-center gap-2">
            <TableCellsIcon className="w-5 h-5" />
            {t('leads.commentObtenirUrl')}
          </h4>
          <ol className="text-sm text-brand-800 space-y-2 list-decimal list-inside">
            <li>{t('leads.ouvrezFeuilleGoogleSheets')}</li>
            <li>{t('leads.cliquezPartagerHautDroite')}</li>
            <li>{t('leads.choisissezToutePersonneDisposantLien')}</li>
            <li>{t('leads.copiezLienCollezCiDessus')}</li>
          </ol>
        </div>

        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
          <h4 className="font-medium text-gray-900 mb-2">
            {t('leads.formatAttendu2')}
          </h4>
          <ul className="text-sm text-gray-700 space-y-1">
            <li>{t('leads.premiereLigneTetesColonnes')}</li>
            <li>{t('leads.colonnesRecommandeesEmailPrenomNom')}</li>
            <li>{t('leads.cellulesVidesIgnorees')}</li>
            <li>{t('leads.doublonsEmailExistantSerontAutomatiquement')}</li>
          </ul>
        </div>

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

  if (step === 'preview' && preview) {
    return (
      <div className="space-y-6">
        {/* Preview Stats */}
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
            <div className="text-2xl font-bold text-gray-900">
              {preview.totalRows}
            </div>
            <div className="text-sm text-gray-600">{t('leads.lignesTotales')}</div>
          </div>
          <div className="bg-green-50 rounded-lg p-4 border border-green-200">
            <div className="text-2xl font-bold text-green-600">
              {preview.validRows}
            </div>
            <div className="text-sm text-green-700">{t('leads.lignesValides')}</div>
          </div>
          <div className="bg-red-50 rounded-lg p-4 border border-red-200">
            <div className="text-2xl font-bold text-red-600">
              {preview.totalRows - preview.validRows}
            </div>
            <div className="text-sm text-red-700">{t('leads.lignesErreurs')}</div>
          </div>
        </div>

        {/* Errors & Warnings */}
        {(preview.errors.length > 0 || preview.warnings.length > 0) && (
          <div className="space-y-2">
            {preview.errors.map((error, idx) => (
              <div
                key={`error-${idx}`}
                className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg p-3"
              >
                <ExclamationTriangleIcon className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-red-800">{error}</p>
              </div>
            ))}
            {preview.warnings.map((warning, idx) => (
              <div
                key={`warning-${idx}`}
                className="flex items-start gap-2 bg-yellow-50 border border-yellow-200 rounded-lg p-3"
              >
                <ExclamationTriangleIcon className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
                <p className="text-sm text-yellow-800">{warning}</p>
              </div>
            ))}
          </div>
        )}

        {/* Preview Table */}
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <div className="bg-gray-50 px-4 py-2 border-b border-gray-200">
            <h4 className="font-medium text-gray-900">
              {t('leads.apercuPremieresLignes', { count: preview.previewRows.length })}
            </h4>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    #
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    {t('common.prenom2')}
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    {t('common.nom')}
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    {t('common.email2')}
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    {t('leads.societe')}
                  </th>
                  <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">
                    {t('common.valeur')}
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                    {t('common.statut')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {preview.previewRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={row.isValid ? 'bg-white' : 'bg-red-50'}
                  >
                    <td className="px-4 py-2 text-gray-900">{row.rowNumber}</td>
                    <td className="px-4 py-2 text-gray-900">{row.firstName}</td>
                    <td className="px-4 py-2 text-gray-900">{row.lastName}</td>
                    <td className="px-4 py-2 text-gray-900">{row.email}</td>
                    <td className="px-4 py-2 text-gray-900">{row.company}</td>
                    <td className="px-4 py-2 text-right text-gray-900 whitespace-nowrap">
                      {row.estimatedValue?.toLocaleString(getLocale())}
                    </td>
                    <td className="px-4 py-2">
                      {row.isValid ? (
                        <CheckCircleIcon className="w-5 h-5 text-green-500" />
                      ) : (
                        <span className="text-xs text-red-600">
                          {row.validationErrors[0]}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-between gap-3 pt-4 border-t">
          <Button type="button" variant="outline" onClick={handleReset}>
            <ArrowPathIcon className="w-4 h-4 mr-2" />
            {t('leads.changerFeuille')}
          </Button>
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              onClick={handleImport}
              disabled={leadsToImport(preview) === 0}
            >
              {t('leads.importerLead', { preview: leadsToImport(preview), s: plural(leadsToImport(preview)) })}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (step === 'importing') {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-brand-600 mb-4" />
        <p className="text-lg font-medium text-gray-900">{t('leads.importCours')}</p>
        <p className="text-sm text-gray-500">{t('leads.veuillezPatienter')}</p>
      </div>
    );
  }

  return null;
}


'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useDropzone } from 'react-dropzone';
import { Button } from '@/components/ui/button';
import { CaptureReview } from '@/components/leads/capture/CaptureReview';
import { useToast } from '@/hooks/useToast';
import { toStorableImage } from '@/lib/captureFile';
import { extractLeadFromImage, type ScreenshotReading } from '@/lib/ocrService';
import { CameraIcon, ExclamationTriangleIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { t } from '@/lib/i18nScreens';

interface ScreenshotImportFormProps {
  onSuccess: () => void;
  onSaving?: (saving: boolean) => void;
  onCancel: () => void;
}

export function ScreenshotImportForm({ onSuccess, onSaving, onCancel }: ScreenshotImportFormProps) {
  const router = useRouter();
  const showToast = useToast();
  const [preview, setPreview] = useState<string>('');
  /** Null when the image can be read but not stored */
  const [image, setImage] = useState<File | null>(null);
  /** 'failed' when the image could not be read: the user fills the fields next to it */
  const [reading, setReading] = useState<ScreenshotReading | 'failed' | null>(null);
  const [loading, setLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // Reset form
  const handleReset = useCallback(() => {
    setPreview('');
    setReading(null);
  }, []);

  const handleSaved = () => {
    onSuccess();
    router.refresh();
  };

  // Process image file (shared logic for drop and paste)
  const processImageFile = useCallback(async (imageFile: File) => {
    setPreview(URL.createObjectURL(imageFile));
    setLoading(true);
    setOcrProgress(0);
    setImage(await toStorableImage(imageFile));

    try {
      setReading(await extractLeadFromImage(imageFile, (progress) => setOcrProgress(Math.round(progress * 100))));
    } catch (error) {
      console.error('Error reading the image:', error);
      setReading('failed');
    } finally {
      setLoading(false);
    }
  }, []);

  // Handle file drop
  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    const imageFile = acceptedFiles[0];
    if (!imageFile) return;
    await processImageFile(imageFile);
  }, [processImageFile]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp'] },
    maxFiles: 1,
    disabled: loading || !!reading,
  });

  // Handle paste from clipboard (Ctrl+V / Cmd+V)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      // Only handle paste when in upload step and not loading
      if (reading || loading) return;

      // Don't interfere if user is typing in an input/textarea
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }

      const items = e.clipboardData?.items;
      if (!items) return;

      // Look for image in clipboard
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item) continue;
        
        if (item.type.indexOf('image') !== -1) {
          e.preventDefault();
          
          const blob = item.getAsFile();
          if (!blob) return;

          // Convert blob to File
          const file = new File([blob], `pasted-image-${Date.now()}.png`, {
            type: blob.type || 'image/png',
          });

          showToast.success(t('leads.imageCollee'), t('leads.imageEteColleeDepuisPresse'));
          await processImageFile(file);
          break;
        }
      }
    };

    // Add paste event listener
    window.addEventListener('paste', handlePaste);

    return () => {
      window.removeEventListener('paste', handlePaste);
    };
  }, [reading, loading, processImageFile, showToast]);

  if (!reading) {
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
          <PhotoIcon className="w-16 h-16 mx-auto text-gray-400 mb-4" />
          {isDragActive ? (
            <p className="text-lg font-medium text-brand-600">
              {t('leads.deposezImageIci')}
            </p>
          ) : (
            <>
              <p className="text-lg font-medium text-gray-900 mb-2">
                {t('leads.glissezDeposezImageIci')}
              </p>
              <p className="text-sm text-gray-500 mb-4">
                {t('leads.ouCliquezSelectionnerImage')}
              </p>
              <p className="text-xs text-gray-400 mb-3">
                {t('leads.pouvezAussiCollerImageCtrl')}
              </p>
              <Button type="button" variant="outline" size="sm">
                {t('leads.selectionnerImage')}
              </Button>
            </>
          )}
        </div>

        {loading && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-700">{t('leads.extractionCours')}</span>
              <span className="text-gray-900 font-medium">{ocrProgress}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
              <div
                className="bg-brand-600 h-2 transition-all duration-300"
                style={{ width: `${ocrProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
          <h4 className="font-medium text-brand-900 mb-2 flex items-center gap-2">
            <CameraIcon className="w-5 h-5" />
            {t('leads.commentCaMarche')}
          </h4>
          <ol className="text-sm text-brand-800 space-y-2 list-decimal list-inside">
            <li>{t('leads.prenezCaptureEcranOuPhoto')}</li>
            <li>{t('leads.telechargezImageCiDessus')}</li>
            <li>{t('leads.ocrExtraitAutomatiquementInformations')}</li>
            <li>{t('leads.verifiezCorrigezDonneesSiNecessaire')}</li>
            <li>{t('leads.creezLeadClic')}</li>
          </ol>
        </div>

        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <h4 className="font-medium text-yellow-900 mb-2">
            {t('leads.recommandations')}
          </h4>
          <ul className="text-sm text-yellow-800 space-y-1">
            <li>{t('leads.utilisezImagesClairesBienEclairees')}</li>
            <li>{t('leads.texteDoitEtreLisibleBien')}</li>
            <li>{t('leads.formatsSupportesPngJpgJpeg')}</li>
            <li>{t('leads.tailleMaximaleRecommandee5Mb')}</li>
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

  const { lead, text, confidence } = reading === 'failed' ? { lead: {}, text: '', confidence: 0 } : reading;
  const warning =
    reading === 'failed'
      ? t('leads.imageNonLue')
      : Object.keys(lead).length === 0
      ? t('leads.aucuneCoordonneeTrouvee')
      : confidence < 0.6
      ? t('leads.confianceFaibleVeuillezVerifierAttentivement')
      : null;

  return (
    <CaptureReview
      extracted={lead}
      sourceText={text}
      image={image}
      source={t('leads.screenshotOcr')}
      restart={{ label: t('leads.autreImage'), onClick: handleReset }}
      onSaved={handleSaved}
      onSaving={onSaving}
      onCancel={onCancel}
    >
      <img
        src={preview}
        alt={t('leads.preview')}
        className="max-h-80 w-full rounded-lg border border-gray-200 bg-gray-50 object-contain lg:max-h-[60vh]"
      />
      {text && <p className="text-sm text-gray-600">{t('leads.confianceGlobale', { percent: Math.round(confidence * 100) })}</p>}
      {warning && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
          <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-yellow-500" aria-hidden="true" />
          <p>{warning}</p>
        </div>
      )}
    </CaptureReview>
  );
}

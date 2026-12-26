'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useDropzone } from 'react-dropzone';
import { Button } from '@/components/ui/button';
import { CaptureReview } from '@/components/leads/capture/CaptureReview';
import { useToast } from '@/hooks/useToast';
import { extractLeadFromImage } from '@/lib/ocrService';
import type { ExtractedLead } from '@/lib/leadImportApi';
import { CameraIcon, ExclamationTriangleIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { t } from '@/lib/i18nScreens';

interface ScreenshotImportFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function ScreenshotImportForm({ onSuccess, onCancel }: ScreenshotImportFormProps) {
  const router = useRouter();
  const showToast = useToast();
  const [, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>('');
  const [extractedData, setExtractedData] = useState<ExtractedLead | null>(null);
  const [loading, setLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const containerRef = useRef<HTMLDivElement>(null);

  // Reset form
  const handleReset = useCallback(() => {
    setFile(null);
    setPreview('');
    setExtractedData(null);
    setStep('upload');
    setOcrProgress(0);
  }, []);

  const handleSaved = () => {
    onSuccess();
    router.refresh();
  };

  // Process image file (shared logic for drop and paste)
  const processImageFile = useCallback(async (imageFile: File) => {
    if (!imageFile) return;

    setFile(imageFile);
    setPreview(URL.createObjectURL(imageFile));
    setLoading(true);
    setOcrProgress(0);

    try {
      // Extract text using OCR
      const extracted = await extractLeadFromImage(imageFile, (progress) => {
        setOcrProgress(Math.round(progress * 100));
      });

      setExtractedData(extracted);
      setStep('review');
    } catch (error: any) {
      console.error('Error extracting text:', error);
      showToast.error(t('common.error'), error?.message || t('leads.erreurLorsExtractionTexte'));
      handleReset();
    } finally {
      setLoading(false);
      setOcrProgress(0);
    }
  }, [showToast, handleReset]);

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
    disabled: loading || step !== 'upload',
  });

  // Handle paste from clipboard (Ctrl+V / Cmd+V)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      // Only handle paste when in upload step and not loading
      if (step !== 'upload' || loading) return;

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

          await processImageFile(file);
          showToast.success(t('leads.imageCollee'), t('leads.imageEteColleeDepuisPresse'));
          break;
        }
      }
    };

    // Add paste event listener
    window.addEventListener('paste', handlePaste);

    return () => {
      window.removeEventListener('paste', handlePaste);
    };
  }, [step, loading, processImageFile, showToast]);

  if (step === 'upload') {
    return (
      <div ref={containerRef} className="space-y-6">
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

  if (!extractedData) return null;

  const confidenceColor =
    extractedData.confidence > 0.7
      ? 'text-green-600'
      : extractedData.confidence > 0.4
      ? 'text-yellow-600'
      : 'text-red-600';

  return (
    <CaptureReview
      extracted={extractedData}
      fieldConfidence={extractedData.fieldConfidence}
      sourceText={extractedData.rawText}
      source={t('leads.screenshotOcr')}
      restart={{ label: t('leads.autreImage'), onClick: handleReset }}
      onSaved={handleSaved}
      onCancel={onCancel}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          {preview && (
            <img
              src={preview}
              alt={t('leads.preview')}
              className="w-full h-48 object-contain bg-gray-50"
            />
          )}
        </div>
        <div className="space-y-2">
          <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
            <div className="text-sm text-gray-600 mb-1">{t('leads.confianceGlobale')}</div>
            <div className={`text-3xl font-bold ${confidenceColor}`}>
              {Math.round(extractedData.confidence * 100)}%
            </div>
          </div>
          {extractedData.confidence < 0.5 && (
            <div className="flex items-start gap-2 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
              <ExclamationTriangleIcon className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-yellow-800">
                {t('leads.confianceFaibleVeuillezVerifierAttentivement')}
              </p>
            </div>
          )}
        </div>
      </div>
    </CaptureReview>
  );
}

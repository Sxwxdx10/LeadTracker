'use client';

import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { UserPlusIcon, DocumentTextIcon, TableCellsIcon, CameraIcon, EnvelopeIcon, MicrophoneIcon } from '@heroicons/react/24/outline';
import { ManualCreateForm } from './ManualCreateForm';
import { CsvImportForm } from './CsvImportForm';
import { GoogleSheetsImportForm } from './GoogleSheetsImportForm';
import { ScreenshotImportForm } from './ScreenshotImportForm';
import { EmailCaptureForm } from './EmailCaptureForm';
import { VoiceCaptureForm } from './VoiceCaptureForm';
import { t } from '@/lib/i18nScreens';

/** The ways to add leads, one per tab */
export type LeadSource = 'manual' | 'csv' | 'sheets' | 'screenshot' | 'email' | 'voice';

interface CreateLeadModalProps {
  isOpen: boolean;
  firstTab?: LeadSource;
  onClose: () => void;
  onSuccess?: () => void;
}

export function CreateLeadModal({ isOpen, firstTab = 'manual', onClose, onSuccess }: CreateLeadModalProps) {
  const [activeTab, setActiveTab] = useState<string>(firstTab);
  const queryClient = useQueryClient();
  // A capture closes the window once saved: leaving it before that would close the next one instead
  const [saving, setSaving] = useState(false);

  // What was typed is not lost to a click beside the window
  const [hasTyped, setHasTyped] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(firstTab);
    setHasTyped(false);
  }, [isOpen, firstTab]);

  const handleSuccess = () => {
    // Manual create and imports call the API directly, so the leads page cache
    // would otherwise keep showing the pre-create list and stats.
    void queryClient.invalidateQueries({ queryKey: ['leads'], refetchType: 'active' });
    void queryClient.invalidateQueries({ queryKey: ['kanban'], refetchType: 'active' });
    onSuccess?.();
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={() => { if (!saving) onClose(); }} closeOnOutsideClick={!hasTyped}>
      <DialogContent className="w-[min(48rem,92vw)] max-w-none max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{t('leads.creerLeads')}</DialogTitle>
        </DialogHeader>

        <Tabs
          defaultValue="manual"
          value={activeTab}
          onValueChange={(tab) => { if (!saving) setActiveTab(tab); }}
          className="flex-1 flex flex-col overflow-hidden"
        >
          <TabsList className="mx-4 mb-4 h-auto shrink-0 flex-wrap justify-start sm:mx-6">
            <TabsTrigger
              value="manual"
              icon={<UserPlusIcon className="w-4 h-4" />}
            >
              {t('leads.manuel')}
            </TabsTrigger>
            <TabsTrigger
              value="csv"
              icon={<DocumentTextIcon className="w-4 h-4" />}
            >
              {t('leads.excelOuCsv')}
            </TabsTrigger>
            <TabsTrigger
              value="sheets"
              icon={<TableCellsIcon className="w-4 h-4" />}
            >
              {t('leads.googleSheets')}
            </TabsTrigger>
            <TabsTrigger
              value="screenshot"
              icon={<CameraIcon className="w-4 h-4" />}
            >
              {t('leads.screenshot')}
            </TabsTrigger>
            <TabsTrigger
              value="email"
              icon={<EnvelopeIcon className="w-4 h-4" />}
            >
              {t('leads.courriel')}
            </TabsTrigger>
            <TabsTrigger
              value="voice"
              icon={<MicrophoneIcon className="w-4 h-4" />}
            >
              {t('leads.noteVocale')}
            </TabsTrigger>
          </TabsList>

          <div className="flex-1 overflow-y-auto px-4 pb-6 sm:px-6" onInput={() => setHasTyped(true)}>
            <TabsContent value="manual" className="mt-0">
              <ManualCreateForm onSuccess={handleSuccess} onCancel={onClose} />
            </TabsContent>

            <TabsContent value="csv" className="mt-0">
              <CsvImportForm onSuccess={handleSuccess} onCancel={onClose} />
            </TabsContent>

            <TabsContent value="sheets" className="mt-0">
              <GoogleSheetsImportForm onSuccess={handleSuccess} onCancel={onClose} />
            </TabsContent>

            <TabsContent value="screenshot" className="mt-0">
              <ScreenshotImportForm onSuccess={handleSuccess} onSaving={setSaving} onCancel={onClose} />
            </TabsContent>

            <TabsContent value="email" className="mt-0">
              <EmailCaptureForm onSuccess={handleSuccess} onSaving={setSaving} onCancel={onClose} />
            </TabsContent>

            <TabsContent value="voice" className="mt-0">
              <VoiceCaptureForm onSuccess={handleSuccess} onSaving={setSaving} onCancel={onClose} />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}


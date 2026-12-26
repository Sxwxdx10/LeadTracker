'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { CaptureReview } from '@/components/leads/capture/CaptureReview';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { emailToNotes, parseEmail, type ReadEmail } from '@/lib/emailText';
import { t } from '@/lib/i18nScreens';

interface EmailCaptureFormProps {
  onSuccess: () => void;
  onSaving?: (saving: boolean) => void;
  onCancel: () => void;
}

export function EmailCaptureForm({ onSuccess, onSaving, onCancel }: EmailCaptureFormProps) {
  const id = React.useId();
  const router = useRouter();
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [email, setEmail] = useState<ReadEmail | null>(null);

  if (!email) {
    return (
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim()) setEmail(parseEmail(text, user?.email));
        }}
      >
        <div>
          <Label htmlFor={`${id}-email`}>{t('leads.collezCourriel')}</Label>
          <Textarea
            id={`${id}-email`}
            rows={12}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-describedby={`${id}-help`}
          />
          <p id={`${id}-help`} className="mt-2 text-sm text-gray-600">{t('leads.collezCourrielAide')}</p>
        </div>
        <div className="flex justify-end gap-3 border-t pt-4">
          <Button type="button" variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={!text.trim()}>{t('leads.lireCourriel')}</Button>
        </div>
      </form>
    );
  }

  return (
    <CaptureReview
      extracted={email.lead}
      notes={emailToNotes(email, { from: t('leads.courrielDe'), subject: t('leads.courrielObjet') })}
      source={t('leads.courriel')}
      restart={{ label: t('leads.autreCourriel'), onClick: () => setEmail(null) }}
      onSaved={() => { onSuccess(); router.refresh(); }}
      onSaving={onSaving}
      onCancel={onCancel}
    >
      <dl className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
        {[
          [t('leads.expediteur'), email.from],
          [t('leads.objet'), email.subject],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="font-medium text-gray-900">{label}</dt>
            <dd className="break-words text-gray-700">{value || t('leads.nonTrouveDansCourriel')}</dd>
          </div>
        ))}
      </dl>
      {Object.keys(email.lead).length === 0 && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
          <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-yellow-500" aria-hidden="true" />
          <p>{t('leads.aucuneCoordonneeCourriel')}</p>
        </div>
      )}
      <p className="text-sm text-gray-600">{t('leads.aucunCourrielEnvoye')}</p>
    </CaptureReview>
  );
}

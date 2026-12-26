'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { AxiosError } from 'axios';
import { ExclamationTriangleIcon, MicrophoneIcon, StopIcon } from '@heroicons/react/24/outline';
import { CaptureReview } from '@/components/leads/capture/CaptureReview';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useRecorder } from '@/hooks/useRecorder';
import { leadsApi } from '@/lib/api';
import { toStorableRecording } from '@/lib/captureFile';
import { t } from '@/lib/i18nScreens';
import { parseVoiceNote } from '@/lib/voiceNote';

const MAX_MINUTES = 5;

interface VoiceCaptureFormProps {
  onSuccess: () => void;
  onSaving?: (saving: boolean) => void;
  onCancel: () => void;
}

/** What happens to the recording. The user can always listen to it, whatever happens to its text. */
type Step =
  | { name: 'reading' }
  | { name: 'failed'; reason: string; retry: boolean }
  | { name: 'review'; text: string };

const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
      <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-yellow-500" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

export function VoiceCaptureForm({ onSuccess, onSaving, onCancel }: VoiceCaptureFormProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [recording, setRecording] = useState<{ file: File; url: string } | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [refused, setRefused] = useState(false);
  /** True while a new recording is checked: another one must not start */
  const [checking, setChecking] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  /** The note being read. Stopping it also stops a paid request nobody waits for. */
  const reading = useRef<AbortController | null>(null);

  const url = recording?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const stopReading = () => {
    reading.current?.abort();
    reading.current = null;
  };
  useEffect(() => stopReading, []);

  const read = async (file: File) => {
    stopReading();
    const current = new AbortController();
    reading.current = current;
    setStep({ name: 'reading' });
    let next: Step;
    try {
      const text = (await leadsApi.transcribe(file, current.signal)).trim();
      next = text ? { name: 'review', text } : { name: 'failed', reason: t('leads.aucuneParole'), retry: false };
    } catch (error) {
      if (current.signal.aborted) return;
      console.error('Error turning the voice note into text:', error);
      const tooMany = (error as AxiosError)?.response?.status === 429;
      next = { name: 'failed', reason: tooMany ? t('leads.transcriptionLimite') : t('leads.transcriptionEchouee'), retry: true };
    }
    if (!current.signal.aborted) setStep(next);
  };

  const receive = async (received: File) => {
    setChecking(true);
    const file = await toStorableRecording(received);
    setChecking(false);
    setRefused(!file);
    if (!file) return;
    setRecording({ file, url: URL.createObjectURL(file) });
    await read(file);
  };

  const recorder = useRecorder(MAX_MINUTES * 60, (file) => void receive(file));

  const restart = () => {
    stopReading();
    setRecording(null);
    setStep(null);
  };

  const player = recording && (
    <figure className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-4">
      <figcaption className="text-sm font-medium text-gray-900">{t('leads.votreNoteVocale')}</figcaption>
      <audio controls src={recording.url} aria-label={t('leads.votreNoteVocale')} className="w-full" />
    </figure>
  );

  if (recording && step?.name === 'review') {
    const { lead, nextStep } = parseVoiceNote(step.text, new Date(), `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim());
    return (
      <CaptureReview
        extracted={lead}
        notes={step.text}
        notesLabel={t('leads.transcriptionGardee')}
        nextStep={nextStep}
        file={recording.file}
        fileKind="recording"
        source={t('leads.noteVocale')}
        restart={{ label: t('leads.autreNoteVocale'), onClick: restart }}
        onSaved={() => { onSuccess(); router.refresh(); }}
        onSaving={onSaving}
        onCancel={onCancel}
      >
        {player}
        {step.text && !lead.firstName && !lead.lastName && !lead.company && <Warning>{t('leads.aucuneCoordonneeNote')}</Warning>}
        {step.text && <p className="text-sm text-gray-600">{nextStep ? t('leads.prochaineEtapeEntendue') : t('leads.prochaineEtapeNonEntendue')}</p>}
      </CaptureReview>
    );
  }

  if (recording && step) {
    return (
      <div className="space-y-6">
        {player}
        {step.name === 'reading' ? <p role="status" className="text-sm text-gray-700">{t('leads.transcriptionEnCours')}</p> : <Warning>{step.name === 'failed' && step.reason}</Warning>}
        <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
          <Button type="button" variant="outline" onClick={restart}>{t('leads.autreNoteVocale')}</Button>
          <div className="flex flex-wrap gap-3">
            {step.name === 'failed' && step.retry && (
              <Button type="button" variant="outline" onClick={() => void read(recording.file)}>{t('leads.reessayerTranscription')}</Button>
            )}
            <Button type="button" onClick={() => { stopReading(); setStep({ name: 'review', text: '' }); }}>{t('leads.remplirALaMain')}</Button>
          </div>
        </div>
      </div>
    );
  }

  const busy = recorder.starting || checking;
  const problem = recorder.problem === 'refused' ? t('leads.microphoneRefuse')
    : recorder.problem === 'missing' ? t('leads.microphoneAbsent')
    : recorder.problem === 'empty' ? t('leads.enregistrementVide')
    : refused ? t('leads.audioNonAccepte')
    : null;

  return (
    <div className="space-y-6">
      <p className="text-sm text-gray-700">{t('leads.noteVocaleAide')}</p>
      <div className="flex flex-col items-center gap-4 rounded-lg border border-gray-200 bg-gray-50 p-8 text-center">
        {recorder.recording ? (
          <>
            <p role="status" className="flex items-center gap-2 font-medium text-red-700">
              <span className="h-3 w-3 animate-pulse rounded-full bg-red-600" aria-hidden="true" />
              {t('leads.enregistrementEnCours')}
            </p>
            <p role="timer" className="text-3xl font-semibold tabular-nums text-gray-900">{duration(recorder.seconds)}</p>
            <Button type="button" onClick={recorder.stop}>
              <StopIcon className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('leads.arreterEnregistrement')}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" disabled={busy} onClick={() => { setRefused(false); void recorder.start(); }}>
              <MicrophoneIcon className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('leads.enregistrerNoteVocale')}
            </Button>
            <p className="text-sm text-gray-600">{t('leads.dureeMaximale', { max: MAX_MINUTES })}</p>
            <input
              ref={fileInput}
              type="file"
              accept="audio/*,.webm,.m4a,.ogg,.opus,.mp3,.wav"
              aria-label={t('leads.choisirFichierAudio')}
              className="sr-only"
              tabIndex={-1}
              disabled={busy}
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                event.target.value = '';
                if (chosen) void receive(chosen);
              }}
            />
            <Button type="button" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>{t('leads.choisirFichierAudio')}</Button>
            <p className="text-xs text-gray-600">{t('leads.formatsAudio')}</p>
          </>
        )}
      </div>
      {problem && !recorder.recording && <Warning>{problem}</Warning>}
      <p className="text-sm text-gray-600">{t('leads.noteVocaleConfidentialite')}</p>
      <div className="flex justify-end border-t pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>
      </div>
    </div>
  );
}

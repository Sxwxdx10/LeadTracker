'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useStages } from '@/hooks/useLeads';
import { useToast } from '@/hooks/useToast';
import { leadsApi } from '@/lib/api';
import { isRefusal } from '@/lib/requestErrors';
import { nextWorkingDay, toDueDate } from '@/lib/dueDate';
import { t } from '@/lib/i18nScreens';
import { normalizePhoneNumber, normalizeWebsite } from '@/lib/leadText';
import { validateCapturedLead } from '@/lib/ocrService';
import { tasksApi } from '@/lib/tasksApi';
import type { CapturedField, CapturedLead } from '@/types/lead';
import type { TaskType } from '@/types/task';
import { SELECT_CLASS, TASK_TYPES, useAssignees } from './nextStepChoices';

const FIELDS: { name: CapturedField; type: string; maxLength: number; readonly label: string }[] = [
  { name: 'firstName', type: 'text', maxLength: 100, get label() { return t('common.prenom2'); } },
  { name: 'lastName', type: 'text', maxLength: 100, get label() { return t('common.nom'); } },
  { name: 'company', type: 'text', maxLength: 200, get label() { return t('leads.societe'); } },
  { name: 'jobTitle', type: 'text', maxLength: 100, get label() { return t('common.poste'); } },
  { name: 'email', type: 'email', maxLength: 255, get label() { return t('common.email2'); } },
  { name: 'phoneNumber', type: 'tel', maxLength: 30, get label() { return t('common.telephone'); } },
  { name: 'website', type: 'text', maxLength: 255, get label() { return t('common.siteWeb'); } },
];

/** The limit of the API */
const NOTES_MAX_LENGTH = 10000;

/** The filled fields, as they are saved */
function fieldsToSave(lead: CapturedLead): CapturedLead {
  const fields: CapturedLead = {};
  for (const { name } of FIELDS) {
    const value = lead[name]?.trim();
    if (value) fields[name] = value;
  }
  if (fields.phoneNumber) fields.phoneNumber = normalizePhoneNumber(fields.phoneNumber) ?? fields.phoneNumber;
  if (fields.website) fields.website = normalizeWebsite(fields.website);
  return fields;
}

/** What is said about the file kept with the lead */
const FILE_TEXTS = {
  image: {
    get keep() { return t('leads.garderImage'); },
    get kept() { return t('leads.garderImageAide'); },
    get notKept() { return t('leads.imageNonEnregistree'); },
    get cannotKeep() { return t('leads.imageImpossibleAGarder'); },
    get sending() { return t('leads.enregistrementImage'); },
    get missing() { return t('leads.imageManquante'); },
    get missingHelp() { return t('leads.imageNonGardee'); },
  },
  recording: {
    get keep() { return t('leads.garderNoteVocale'); },
    get kept() { return t('leads.garderNoteVocaleAide'); },
    get notKept() { return t('leads.noteVocaleNonEnregistree'); },
    get cannotKeep() { return t('leads.noteVocaleImpossibleAGarder'); },
    get sending() { return t('leads.enregistrementNoteVocale'); },
    get missing() { return t('leads.noteVocaleManquante'); },
    get missingHelp() { return t('leads.noteVocaleNonGardee'); },
  },
};

/** Long enough for 10 MB on a slow phone, short enough not to block the user for good */
const FILE_TIMEOUT_MS = 120_000;

async function saveFile(leadId: string, file: File): Promise<boolean> {
  try {
    await tasksApi.uploadAttachment({ leadId, file }, FILE_TIMEOUT_MS);
    return true;
  } catch (error) {
    console.error('Error saving the captured file:', error);
    return false;
  }
}

interface CaptureReviewProps {
  /** What was read from the source. The user can change all of it. */
  extracted: CapturedLead;
  /** The text or the transcript the fields come from */
  sourceText?: string | undefined;
  /** The text kept in the notes of the lead, such as the message of an email. The user can change it. */
  notes?: string | undefined;
  notesLabel?: string;
  /** What the source says to do next. The user can change it. */
  nextStep?: { title: string; type: TaskType; dueDate?: string; dueTime?: string } | undefined;
  /** The image or the recording, kept in the attachments of the lead unless the user says no. Null when the API can't store it. */
  file?: File | null | undefined;
  fileKind?: keyof typeof FILE_TEXTS;
  /** Where the lead comes from, as saved on the lead */
  source: string;
  /** The source itself, such as the image, shown beside the fields, or above them on a phone */
  children?: React.ReactNode;
  /** Goes back to the choice of a source */
  restart: { label: string; onClick: () => void };
  onSaved: () => void;
  /** The window must stay open while this is true */
  onSaving?: ((saving: boolean) => void) | undefined;
  onCancel: () => void;
}

/**
 * The last step of every capture: the fields, the source they come from, and the next step.
 * Nothing is saved before the user confirms; then the lead and its task are saved together.
 */
export function CaptureReview({ extracted, sourceText, notes: firstNotes, notesLabel, nextStep, file, fileKind = 'image', source, children, restart, onSaved, onSaving, onCancel }: CaptureReviewProps) {
  const id = useId();
  const toast = useToast();
  const { currentUserId, choices } = useAssignees();
  const { data: stages, refetch: refetchStages } = useStages();
  const [saving, setSavingState] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const setSaving = (value: boolean) => {
    setSavingState(value);
    onSaving?.(value);
  };
  const [lead, setLead] = useState<CapturedLead>(extracted);
  const [type, setType] = useState<TaskType>(nextStep?.type ?? (extracted.phoneNumber ? 'Call' : extracted.email ? 'Email' : 'Follow-up'));
  const [typedTitle, setTypedTitle] = useState<string | null>(nextStep?.title ?? null);
  const [dueDate, setDueDate] = useState(() => nextStep?.dueDate ?? nextWorkingDay());
  const [dueTime, setDueTime] = useState(nextStep?.dueTime ?? '');
  /** The saved lead whose recording could not be sent: this window has the only copy */
  const [unsentLeadId, setUnsentLeadId] = useState<string | null>(null);
  const [keepFile, setKeepFile] = useState(true);
  const [notes, setNotes] = useState(firstNotes ?? '');
  const [chosenUserId, setChosenUserId] = useState('');

  const leadName = [lead.firstName, lead.lastName].map((name) => name?.trim()).filter(Boolean).join(' ') || lead.company?.trim() || '';
  const title = typedTitle ?? (leadName && t('leads.relancerLead', { leadName }).slice(0, 200));
  const assignedUserId = chosenUserId || currentUserId;

  const fileTexts = FILE_TEXTS[fileKind];

  const fields = fieldsToSave(lead);
  // The button that opened the review is gone: a screen reader goes on from here
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.focus({ preventScroll: true }), []);

  const errors = [
    ...validateCapturedLead(lead),
    // The inputs limit what is typed, not what was read from the source
    ...FIELDS.filter(({ name, maxLength }) => (fields[name]?.length ?? 0) > maxLength)
      .map(({ label, maxLength }) => t('leads.champTropLong', { field: label, max: maxLength })),
    ...(notes.trim().length > NOTES_MAX_LENGTH ? [t('leads.messageTropLong', { length: notes.trim().length, max: NOTES_MAX_LENGTH })] : []),
    ...(leadName && !title.trim() ? [t('leads.titreProchaineEtapeRequis')] : []),
    ...(dueDate ? [] : [t('tasks.dateEcheanceRequise')]),
  ];

  const handleConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || errors.length > 0) return;

    const stage = stages?.find((s) => /nouveau|new/i.test(s.name)) ?? stages?.[0];
    if (!stage) {
      toast.error(t('leads.configurationRequise'), t('leads.aucuneEtapePipelineDisponibleCreer'));
      return;
    }

    setSaving(true);
    try {
      const { lead: saved } = await leadsApi.captureLead({
        lead: { ...fields, title: leadName.slice(0, 200), source, stageId: stage.id, ...(notes.trim() && { notes: notes.trim() }) },
        nextStep: { title: title.trim(), type, dueDate: toDueDate(dueDate, dueTime), ...(assignedUserId && { assignedUserId }) },
      });
      // The lead is saved from here on: losing its file must not make the user save it twice
      toast.success(t('common.success'), t('leads.leadEtProchaineEtapeEnregistres'));
      if (file && keepFile) {
        setSavingFile(true);
        if (!(await saveFile(saved.id, file))) {
          if (fileKind === 'recording') {
            setUnsentLeadId(saved.id);
            setSavingFile(false);
            setSaving(false);
            return;
          }
          toast.warning(fileTexts.missing, fileTexts.missingHelp);
        }
      }
      onSaving?.(false);
      onSaved();
    } catch (error: any) {
      console.error('Error saving the captured lead:', error);
      // Without a clear refusal, the lead may be saved: trying again at once could save it twice
      toast.error(t('common.error'), isRefusal(error) ? t('leads.captureNonEnregistree') : t('leads.captureIncertaine'));
      void refetchStages(); // A stage deleted in the meantime is refused every time
      setSaving(false);
    }
  };

  const sendAgain = async () => {
    if (!unsentLeadId || !file || saving) return;
    setSaving(true);
    const sent = await saveFile(unsentLeadId, file);
    setSaving(false);
    if (sent) onSaved();
  };

  if (unsentLeadId) {
    return (
      <div className="space-y-6">
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
          <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-yellow-500" aria-hidden="true" />
          <p>{fileTexts.missingHelp}</p>
        </div>
        {children}
        <div className="flex flex-wrap justify-end gap-3 border-t pt-4">
          <Button type="button" variant="outline" onClick={onSaved} disabled={saving}>{t('leads.continuerSansNoteVocale')}</Button>
          <Button type="button" onClick={() => void sendAgain()} loading={saving} disabled={saving}>{t('leads.renvoyerNoteVocale')}</Button>
        </div>
      </div>
    );
  }

  return (
    <form ref={form} tabIndex={-1} aria-label={t('leads.donneesExtraitesVerifiezCorrigezSi')} onSubmit={handleConfirm} noValidate className="outline-none grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-3 lg:sticky lg:top-0 lg:self-start">{children}</div>
      <div className="space-y-6">
      <fieldset disabled={saving} className="space-y-4">
        <legend className="font-medium text-gray-900">{t('leads.donneesExtraitesVerifiezCorrigezSi')}</legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <div key={field.name}>
              <Label htmlFor={`${id}-${field.name}`}>{field.label}</Label>
              <Input
                id={`${id}-${field.name}`}
                type={field.type}
                maxLength={field.maxLength}
                value={lead[field.name] ?? ''}
                onChange={(event) => setLead((current) => ({ ...current, [field.name]: event.target.value }))}
              />
            </div>
          ))}
        </div>
        {sourceText && (
          <div>
            <Label htmlFor={`${id}-source`}>{t('leads.texteBrutExtrait')}</Label>
            <Textarea id={`${id}-source`} value={sourceText} readOnly rows={4} className="bg-gray-50 font-mono text-xs" />
            <p className="mt-1 text-xs text-gray-600">{t('leads.texteNonEnregistre')}</p>
          </div>
        )}
        {firstNotes !== undefined && (
          <div>
            <Label htmlFor={`${id}-notes`}>{notesLabel ?? t('leads.messageGarde')}</Label>
            <Textarea id={`${id}-notes`} value={notes} rows={10} onChange={(event) => setNotes(event.target.value)} aria-describedby={`${id}-notes-help`} />
            <p id={`${id}-notes-help`} className="mt-1 text-xs text-gray-600">{t('leads.messageGardeAide')}</p>
          </div>
        )}
        {file && (
          <div className="flex items-start gap-2 text-sm">
            <input
              id={`${id}-file`}
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              checked={keepFile}
              onChange={(event) => setKeepFile(event.target.checked)}
              aria-describedby={`${id}-file-help`}
            />
            <div>
              <Label htmlFor={`${id}-file`}>{fileTexts.keep}</Label>
              <p id={`${id}-file-help`} className="text-gray-600">{keepFile ? fileTexts.kept : fileTexts.notKept}</p>
            </div>
          </div>
        )}
        {file === null && <p className="text-sm text-gray-600">{fileTexts.cannotKeep}</p>}
      </fieldset>

      <fieldset disabled={saving} className="space-y-4 rounded-lg border border-brand-200 bg-brand-50 p-4">
        <legend className="px-1 font-medium text-brand-900">{t('leads.prochaineEtape')}</legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor={`${id}-title`}>{t('common.titre')}</Label>
            <Input id={`${id}-title`} maxLength={200} value={title} onChange={(event) => setTypedTitle(event.target.value)} />
          </div>
          <div>
            <Label htmlFor={`${id}-type`}>{t('leads.typeProchaineEtape')}</Label>
            <select id={`${id}-type`} className={SELECT_CLASS} value={type} onChange={(event) => setType(event.target.value as TaskType)}>
              {TASK_TYPES.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor={`${id}-user`}>{t('tasks.assigner')}</Label>
            <select id={`${id}-user`} className={SELECT_CLASS} value={assignedUserId} onChange={(event) => setChosenUserId(event.target.value)}>
              {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.fullName}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor={`${id}-date`}>{t('tasks.dateEcheance')}</Label>
            <Input id={`${id}-date`} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </div>
          <div>
            <Label htmlFor={`${id}-time`}>{t('tasks.heureOptionnel')}</Label>
            <Input id={`${id}-time`} type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} />
          </div>
        </div>
      </fieldset>

      {errors.length > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500" aria-hidden="true" />
          <ul className="space-y-1">{errors.map((error) => <li key={error}>{error}</li>)}</ul>
        </div>
      )}

      {savingFile && <p role="status" className="text-sm text-gray-600">{fileTexts.sending}</p>}

      <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
        <Button type="button" variant="outline" onClick={restart.onClick} disabled={saving}>{restart.label}</Button>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>{t('common.cancel')}</Button>
          <Button type="submit" loading={saving} disabled={saving || errors.length > 0}>
            {!saving && <CheckCircleIcon className="mr-2 h-4 w-4" aria-hidden="true" />}
            {t('leads.confirmerEnregistrer')}
          </Button>
        </div>
      </div>
      </div>
    </form>
  );
}

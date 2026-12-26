'use client';

import React, { useEffect, useId, useState } from 'react';
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useStages } from '@/hooks/useLeads';
import { useToast } from '@/hooks/useToast';
import { leadsApi } from '@/lib/api';
import { isRefusal } from '@/lib/requestErrors';
import { nextWorkingDay, toDueDate } from '@/lib/dueDate';
import { t } from '@/lib/i18nScreens';
import { normalizePhoneNumber, normalizeWebsite, validateCapturedLead } from '@/lib/ocrService';
import { usersApi, type SimpleUser } from '@/lib/usersApi';
import type { TaskType } from '@/types/task';

export const CAPTURED_FIELDS = ['firstName', 'lastName', 'company', 'jobTitle', 'email', 'phoneNumber', 'website'] as const;
export type CapturedField = (typeof CAPTURED_FIELDS)[number];
export type CapturedLead = Partial<Record<CapturedField, string>>;

const FIELDS: { name: CapturedField; type: string; maxLength: number; readonly label: string }[] = [
  { name: 'firstName', type: 'text', maxLength: 100, get label() { return t('common.prenom2'); } },
  { name: 'lastName', type: 'text', maxLength: 100, get label() { return t('common.nom'); } },
  { name: 'company', type: 'text', maxLength: 200, get label() { return t('leads.societe'); } },
  { name: 'jobTitle', type: 'text', maxLength: 100, get label() { return t('common.poste'); } },
  { name: 'email', type: 'email', maxLength: 255, get label() { return t('common.email2'); } },
  { name: 'phoneNumber', type: 'tel', maxLength: 30, get label() { return t('common.telephone'); } },
  { name: 'website', type: 'text', maxLength: 255, get label() { return t('common.siteWeb'); } },
];

/** The filled fields, as they are saved */
function fieldsToSave(lead: CapturedLead): CapturedLead {
  const fields: CapturedLead = {};
  for (const field of CAPTURED_FIELDS) {
    const value = lead[field]?.trim();
    if (value) fields[field] = value;
  }
  if (fields.phoneNumber) fields.phoneNumber = normalizePhoneNumber(fields.phoneNumber) ?? fields.phoneNumber;
  if (fields.website) fields.website = normalizeWebsite(fields.website);
  return fields;
}

const TASK_TYPES: { value: TaskType; readonly label: string }[] = [
  { value: 'Call', get label() { return t('tasks.appelTelephonique'); } },
  { value: 'Email', get label() { return t('common.email2'); } },
  { value: 'Meeting', get label() { return t('common.reunion'); } },
  { value: 'Follow-up', get label() { return t('common.suivi'); } },
  { value: 'Note', get label() { return t('common.note'); } },
  { value: 'Document', get label() { return t('common.document'); } },
];

const SELECT_CLASS =
  'h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500';

interface CaptureReviewProps {
  /** What was read from the source. The user can change all of it. */
  extracted: CapturedLead;
  fieldConfidence?: Partial<Record<string, number>> | undefined;
  /** The text or the transcript the fields come from */
  sourceText?: string | undefined;
  /** Where the lead comes from, as saved on the lead */
  source: string;
  /** The source itself, such as the image, shown above the fields */
  children?: React.ReactNode;
  /** Goes back to the choice of a source */
  restart: { label: string; onClick: () => void };
  onSaved: () => void;
  onCancel: () => void;
}

/**
 * The last step of every capture: the fields, the source they come from, and the next step.
 * Nothing is saved before the user confirms; then the lead and its task are saved together.
 */
export function CaptureReview({ extracted, fieldConfidence, sourceText, source, children, restart, onSaved, onCancel }: CaptureReviewProps) {
  const id = useId();
  const toast = useToast();
  const { user } = useAuth();
  const { data: stages, refetch: refetchStages } = useStages();
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [saving, setSaving] = useState(false);
  const [lead, setLead] = useState<CapturedLead>(extracted);
  const [type, setType] = useState<TaskType>(extracted.phoneNumber ? 'Call' : extracted.email ? 'Email' : 'Follow-up');
  const [typedTitle, setTypedTitle] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState(nextWorkingDay);
  const [dueTime, setDueTime] = useState('');
  const [chosenUserId, setChosenUserId] = useState('');

  useEffect(() => {
    let left = false;
    usersApi.getSimpleUsers().then(
      (found) => { if (!left) setUsers(found); },
      (error) => console.error('Error fetching users:', error) // The next step can still go to the current user
    );
    return () => { left = true; };
  }, []);

  const leadName = [lead.firstName, lead.lastName].map((name) => name?.trim()).filter(Boolean).join(' ') || lead.company?.trim() || '';
  const title = typedTitle ?? (leadName && t('leads.relancerLead', { leadName }).slice(0, 200));
  const assignedUserId = chosenUserId || user?.id || '';
  const choices = users.some((choice) => choice.id === user?.id) || !user
    ? users
    : [{ id: user.id, fullName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email }, ...users];

  const fields = fieldsToSave(lead);
  const errors = [
    ...validateCapturedLead(lead),
    // The inputs limit what is typed, not what was read from the source
    ...FIELDS.filter(({ name, maxLength }) => (fields[name]?.length ?? 0) > maxLength)
      .map(({ label, maxLength }) => t('leads.champTropLong', { field: label, max: maxLength })),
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
      await leadsApi.captureLead({
        lead: { ...fields, title: leadName.slice(0, 200), source, stageId: stage.id },
        nextStep: { title: title.trim(), type, dueDate: toDueDate(dueDate, dueTime), ...(assignedUserId && { assignedUserId }) },
      });
      toast.success(t('common.success'), t('leads.leadEtProchaineEtapeEnregistres'));
      onSaved();
    } catch (error: any) {
      console.error('Error saving the captured lead:', error);
      // Without a clear refusal, the lead may be saved: trying again at once could save it twice
      toast.error(t('common.error'), isRefusal(error) ? t('leads.captureNonEnregistree') : t('leads.captureIncertaine'));
      void refetchStages(); // A stage deleted in the meantime is refused every time
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleConfirm} noValidate className="space-y-6">
      {children}

      <fieldset disabled={saving} className="space-y-4">
        <legend className="font-medium text-gray-900">{t('leads.donneesExtraitesVerifiezCorrigezSi')}</legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FIELDS.map((field) => {
            const confidence = fieldConfidence?.[field.name];
            return (
              <div key={field.name}>
                <Label htmlFor={`${id}-${field.name}`}>{field.label}</Label>
                <Input
                  id={`${id}-${field.name}`}
                  type={field.type}
                  maxLength={field.maxLength}
                  value={lead[field.name] ?? ''}
                  onChange={(event) => setLead((current) => ({ ...current, [field.name]: event.target.value }))}
                />
                {!!confidence && (
                  <p className="mt-1 text-xs text-gray-500">{t('leads.confiance', { percent: Math.round(confidence * 100) })}</p>
                )}
              </div>
            );
          })}
        </div>
        {sourceText && (
          <div>
            <Label htmlFor={`${id}-source`}>{t('leads.texteBrutExtrait')}</Label>
            <Textarea id={`${id}-source`} value={sourceText} readOnly rows={4} className="bg-gray-50 font-mono text-xs" />
          </div>
        )}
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
    </form>
  );
}

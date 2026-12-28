'use client';

import React, { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useStages } from '@/hooks/useLeads';
import { useToast } from '@/hooks/useToast';
import { leadsApi } from '@/lib/api';
import { nextWorkingDay, toDueDate } from '@/lib/dueDate';
import { t } from '@/lib/i18nScreens';
import { normalizePhoneNumber } from '@/lib/leadText';
import { validateCapturedLead } from '@/lib/ocrService';
import type { CreateLeadDto } from '@/types/lead';

interface ManualCreateFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

const EMPTY = {
  firstName: '', lastName: '', company: '', phoneNumber: '', email: '', notes: '',
  title: '', jobTitle: '', estimatedValue: '', probability: '', source: '',
};

type Field = keyof typeof EMPTY;

/** The API refuses longer texts */
const MAX_LENGTH: Partial<Record<Field, number>> = {
  firstName: 100, lastName: 100, company: 200, phoneNumber: 30, email: 255, notes: 10000, title: 200, jobTitle: 100, source: 50,
};

/** A lead typed by hand: a name or a company is enough. The rest can wait. */
export function ManualCreateForm({ onSuccess, onCancel }: ManualCreateFormProps) {
  const id = useId();
  const router = useRouter();
  const toast = useToast();
  const { data: stages } = useStages();
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [showDetails, setShowDetails] = useState(false);
  const [remindMe, setRemindMe] = useState(true);
  const [dueDate, setDueDate] = useState(nextWorkingDay);
  /** Nothing is red before the first try */
  const [wasTried, setWasTried] = useState(false);

  const probability = values.probability ? Number(values.probability) : undefined;
  const isProbabilityWrong = probability !== undefined && !(probability >= 0 && probability <= 100);
  const errors = [
    ...validateCapturedLead(values),
    ...(isProbabilityWrong ? [t('leads.probabiliteDoitEtreEntre0')] : []),
    ...(remindMe && !dueDate ? [t('tasks.dateEcheanceRequise')] : []),
  ];

  const input = (name: Field, label: string, props: React.ComponentProps<typeof Input> = {}, className = '') => (
    <div className={className}>
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        value={values[name]}
        maxLength={MAX_LENGTH[name]}
        onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
        {...props}
      />
    </div>
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setWasTried(true);
    if (errors.length > 0) {
      if (isProbabilityWrong) setShowDetails(true);
      return;
    }

    const stage = stages?.find((s) => /nouveau|new/i.test(s.name)) ?? stages?.[0];
    if (!stage) {
      toast.error(t('leads.configurationRequise'), t('leads.aucuneEtapePipelineDisponibleCreer'));
      return;
    }

    const { title, estimatedValue, probability: _, phoneNumber, ...texts } = values;
    const leadName = `${values.firstName.trim()} ${values.lastName.trim()}`.trim() || values.company.trim();
    const lead: CreateLeadDto = {
      ...Object.fromEntries(Object.entries(texts).map(([name, value]) => [name, value.trim()]).filter(([, value]) => value)),
      title: title.trim() || leadName.slice(0, 200),
      stageId: stage.id,
      ...(phoneNumber.trim() && { phoneNumber: normalizePhoneNumber(phoneNumber) ?? phoneNumber.trim() }),
      ...(estimatedValue && { estimatedValue: Number(estimatedValue) }),
      ...(probability !== undefined && { probability }),
    };

    setSaving(true);
    try {
      if (remindMe) {
        await leadsApi.captureLead({
          lead,
          nextStep: {
            title: t('leads.relancerLead', { leadName }).slice(0, 200),
            type: lead.phoneNumber ? 'Call' : lead.email ? 'Email' : 'Follow-up',
            dueDate: toDueDate(dueDate),
          },
        });
      } else {
        await leadsApi.createLead(lead);
      }
      toast.success(t('common.success'), remindMe ? t('leads.leadEtProchaineEtapeEnregistres') : t('leads.leadEteCreeSucces'));
      onSuccess();
      router.refresh();
    } catch (error: any) {
      console.error('Error creating lead:', error);
      toast.error(t('common.error'), error?.response?.data?.message || error?.message || t('leads.erreurLorsCreationLead'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <p className="text-sm text-gray-600">{t('leads.nomOuEntrepriseSuffit')}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {input('firstName', t('common.prenom2'), { placeholder: t('common.jean') })}
        {input('lastName', t('common.nom'), { placeholder: t('common.dupont') })}
        {input('phoneNumber', t('common.telephone'), { type: 'tel', placeholder: '514 555-1234' })}
        {input('email', t('common.email2'), { type: 'email', placeholder: t('leads.jeanDupontExampleCom') })}
        {input('company', t('leads.societe'), { placeholder: t('leads.acmeCorp') }, 'sm:col-span-2')}
        <div className="sm:col-span-2">
          <Label htmlFor="notes">{t('common.notes')}</Label>
          <Textarea
            id="notes"
            rows={2}
            value={values.notes}
            maxLength={MAX_LENGTH.notes}
            onChange={(event) => setValues((current) => ({ ...current, notes: event.target.value }))}
            placeholder={t('leads.exempleNotes')}
          />
        </div>
      </div>

      <div>
        <button
          type="button"
          aria-expanded={showDetails}
          aria-controls={`${id}-details`}
          onClick={() => setShowDetails(!showDetails)}
          className="flex items-center gap-1 rounded text-sm font-medium text-brand-700 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <ChevronDownIcon className={`h-4 w-4 transition-transform ${showDetails ? 'rotate-180' : ''}`} aria-hidden="true" />
          {t('leads.plusDetails')}
        </button>
        <div id={`${id}-details`} hidden={!showDetails} className="mt-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {input('title', t('common.titre'), { placeholder: t('leads.exNouveauClientPotentiel') }, 'sm:col-span-2')}
            {input('jobTitle', t('common.poste'), { placeholder: t('leads.directeurCommercial2') })}
            {input('source', t('common.source'), { placeholder: t('leads.exempleSource') })}
            {input('estimatedValue', t('leads.valeurEstimee'), { type: 'number', min: 0, step: '0.01', placeholder: '10000' })}
            {input('probability', t('common.probabilite'), { type: 'number', min: 0, max: 100, placeholder: '50' })}
          </div>
        </div>
      </div>

      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-gold-300 bg-gold-50 p-4">
        <legend className="px-1 font-medium text-gold-800">{t('leads.prochaineEtape')}</legend>
        <label className="flex items-center gap-2 text-sm text-gray-900">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            checked={remindMe}
            onChange={(event) => setRemindMe(event.target.checked)}
          />
          {t('leads.rappelerRelancer')}
        </label>
        {remindMe && (
          <div className="w-44">
            <Input type="date" aria-label={t('leads.dateRelance')} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </div>
        )}
      </fieldset>

      {wasTried && errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {errors.map((error) => <li key={error}>{error}</li>)}
        </ul>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" loading={saving}>{t('leads.creerLead')}</Button>
      </div>
    </form>
  );
}

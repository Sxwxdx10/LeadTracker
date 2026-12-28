'use client';

import React from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, MoreFields, NativeSelect } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { leadStatusLabels } from '@/hooks/useDynamicFilterOptions';
import { useStages, useUpdateLead } from '@/hooks/useLeads';
import { t } from '@/lib/i18nScreens';
import { normalizePhoneNumber } from '@/lib/leadText';
import { formatPhoneNumber } from '@/lib/utils';
import type { Lead, LeadStatusOption } from '@/types/lead';

const statuses: LeadStatusOption[] = ['Open', 'InProgress', 'Qualified', 'Unqualified', 'Won', 'Lost'];

function startValues(lead: Lead) {
  return {
    title: lead.title,
    stageId: lead.stageId,
    status: lead.status as string,
    firstName: lead.firstName || '',
    lastName: lead.lastName || '',
    company: lead.company || '',
    phoneNumber: formatPhoneNumber(lead.phoneNumber || ''),
    email: lead.email || '',
    jobTitle: lead.jobTitle || '',
    source: lead.source || '',
    notes: lead.notes || '',
    estimatedValue: lead.estimatedValue ?? null as number | null,
    probability: lead.probability ?? 0,
    // The API gives a moment, the field only takes a day
    expectedCloseDate: lead.expectedCloseDate?.slice(0, 10) ?? '',
  };
}

type Values = ReturnType<typeof startValues>;

interface EditLeadFormProps {
  lead: Lead;
  onSaved: () => void;
  onCancel: () => void;
}

export function EditLeadForm({ lead, onSaved, onCancel }: EditLeadFormProps) {
  const updateLead = useUpdateLead();
  const { data: stages } = useStages();
  const { register, handleSubmit, watch, formState: { errors, dirtyFields } } = useForm<Values>({ defaultValues: startValues(lead) });

  const save = async ({ estimatedValue, expectedCloseDate, status, ...values }: Values) => {
    try {
      await updateLead.mutateAsync({
        id: lead.id,
        data: {
          ...values,
          title: values.title.trim(),
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          company: values.company.trim(),
          email: values.email.trim(),
          phoneNumber: normalizePhoneNumber(values.phoneNumber) ?? values.phoneNumber.trim(),
          // The stage decides the status, unless the status is what was changed
          ...(dirtyFields.status && { status: status as Lead['status'] }),
          ...(typeof estimatedValue === 'number' && !Number.isNaN(estimatedValue) && { estimatedValue }),
          ...(expectedCloseDate && { expectedCloseDate }),
        },
      });
      onSaved();
    } catch {
      // useUpdateLead says what went wrong, and the form keeps what was typed
    }
  };

  const text = (name: 'title' | 'firstName' | 'lastName' | 'company' | 'phoneNumber' | 'email' | 'jobTitle' | 'source', label: string, props: React.ComponentProps<typeof Input> = {}, rules = {}, className = '') => (
    <Field id={name} label={label} error={errors[name]?.message} className={className}>
      <Input id={name} {...props} {...register(name, rules)} error={Boolean(errors[name])} />
    </Field>
  );

  return (
    <form onSubmit={handleSubmit(save)} noValidate className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {text('title', t('common.titre'), { maxLength: 200 }, { validate: (value: string) => Boolean(value.trim()) || t('common.titreRequis') })}
        <Field id="stageId" label={t('common.etape')}>
          <NativeSelect id="stageId" {...register('stageId')} key={stages ? 'loaded' : 'loading'}>
            {(stages ?? []).map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
          </NativeSelect>
        </Field>
        {text('firstName', t('common.prenom2'), { maxLength: 100 }, {
          // One of the three is enough
          validate: (_: string, values: Values) =>
            [values.firstName, values.lastName, values.company].some((name) => name.trim()) || t('leads.nomOuEntrepriseRequis'),
        })}
        {text('lastName', t('common.nom'), { maxLength: 100 })}
        {text('phoneNumber', t('common.telephone'), { type: 'tel', maxLength: 30, placeholder: '514 555-1234' }, {
          validate: (value: string) => !value.trim() || normalizePhoneNumber(value) !== null || t('common.formatTelephoneInvalideFormatAttendu'),
        })}
        {text('email', t('common.email2'), { type: 'email', maxLength: 255 }, {
          pattern: { value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i, message: t('leads.adresseEmailInvalide') },
        })}
        {text('company', t('common.entreprise'), { maxLength: 200 }, {}, 'sm:col-span-2')}
        <Field id="notes" label={t('common.notes')} className="sm:col-span-2">
          <Textarea id="notes" rows={3} maxLength={10000} {...register('notes')} />
        </Field>
      </div>

      <MoreFields label={t('leads.plusDetails')} forceOpen={Boolean(errors.estimatedValue)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="estimatedValue" label={t('leads.valeurEstimeeCad')} error={errors.estimatedValue?.message}>
            <Input
              id="estimatedValue"
              type="number"
              min="0"
              step="0.01"
              {...register('estimatedValue', { valueAsNumber: true, min: { value: 0, message: t('leads.valeurDoitEtrePositive') } })}
              error={Boolean(errors.estimatedValue)}
            />
          </Field>
          <Field id="expectedCloseDate" label={t('common.dateCloturePrevue')}>
            <Input id="expectedCloseDate" type="date" {...register('expectedCloseDate')} />
          </Field>
          <Field id="probability" label={`${t('common.probabilite2')} : ${watch('probability')} %`}>
            <input id="probability" type="range" min="0" max="100" step="5" {...register('probability', { valueAsNumber: true })} className="h-10 w-full accent-brand-700" />
          </Field>
          <Field id="status" label={t('common.statut')}>
            <NativeSelect id="status" {...register('status')}>
              {statuses.map((status) => <option key={status} value={status}>{leadStatusLabels[status]}</option>)}
            </NativeSelect>
          </Field>
          {text('jobTitle', t('common.poste'), { maxLength: 100 })}
          {text('source', t('common.source'), { maxLength: 50 })}
        </div>
      </MoreFields>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" loading={updateLead.isPending} disabled={updateLead.isPending}>{t('common.save')}</Button>
      </div>
    </form>
  );
}

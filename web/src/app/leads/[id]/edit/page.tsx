'use client';

import React, { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { ArrowLeftIcon, CheckIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLead, useUpdateLead, useStages } from '@/hooks/useLeads';
import { UpdateLeadDto, LeadStatusOption } from '@/types/lead';
import { Skeleton } from '@/components/ui/skeleton';
import { normalizePhoneNumber } from '@/lib/leadText';
import { t } from '@/lib/i18nScreens';

type EditLeadFormData = UpdateLeadDto;

const LEAD_STATUSES: { value: LeadStatusOption; label: string }[] = [
  { value: 'Open', get label() { return t('common.ouvert'); } },
  { value: 'InProgress', get label() { return t('common.cours'); } },
  { value: 'Qualified', get label() { return t('common.qualifie'); } },
  { value: 'Unqualified', get label() { return t('common.nonQualifie'); } },
  { value: 'Won', get label() { return t('common.gagne'); } },
  { value: 'Lost', get label() { return t('common.perdu'); } },
];

export default function EditLeadPage() {
  const params = useParams();
  const router = useRouter();
  const leadId = params?.id as string;
  
  const { data: lead, isLoading, error } = useLead(leadId);
  const updateLeadMutation = useUpdateLead();
  const { data: stages } = useStages();

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    reset,
  } = useForm<EditLeadFormData>({
    defaultValues: {
      probability: 50,
    },
  });

  // Reset form when lead data is loaded
  useEffect(() => {
    if (lead) {
      reset({
        title: lead.title,
        firstName: lead.firstName,
        lastName: lead.lastName,
        email: lead.email,
        phoneNumber: lead.phoneNumber || '',
        company: lead.company || '',
        jobTitle: lead.jobTitle || '',
        estimatedValue: lead.estimatedValue,
        probability: lead.probability || 50,
        expectedCloseDate: lead.expectedCloseDate || '',
        notes: lead.notes || '',
        source: lead.source || '',
        status: lead.status,
        stageId: lead.stageId,
      } as EditLeadFormData);
    }
  }, [lead, reset]);

  const onSubmit = async (data: EditLeadFormData) => {
    try {
      // Convertir les chaînes vides en undefined et s'assurer que les champs requis sont présents
      const cleanData: UpdateLeadDto = {
        title: data.title!,
        firstName: data.firstName?.trim() ?? '',
        lastName: data.lastName?.trim() ?? '',
        email: data.email?.trim() ?? '',
        status: data.status!,
        stageId: data.stageId!,
        ...(data.phoneNumber?.trim() && { phoneNumber: normalizePhoneNumber(data.phoneNumber) ?? data.phoneNumber.trim() }),
        ...(data.company?.trim() && { company: data.company.trim() }),
        ...(data.jobTitle?.trim() && { jobTitle: data.jobTitle.trim() }),
        ...(data.notes?.trim() && { notes: data.notes.trim() }),
        ...(data.source?.trim() && { source: data.source.trim() }),
        ...(data.estimatedValue !== undefined && { estimatedValue: data.estimatedValue }),
        ...(data.probability !== undefined && { probability: data.probability }),
        ...(data.expectedCloseDate && { expectedCloseDate: data.expectedCloseDate }),
      };

      await updateLeadMutation.mutateAsync({ id: leadId, data: cleanData });
      router.push(`/leads/${leadId}`);
    } catch (error) {
      console.error('Erreur lors de la mise à jour du lead:', error);
    }
  };

  const handleBack = () => {
    router.back();
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        {/* Header Skeleton */}
        <div className="bg-white shadow-sm border-b border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center space-x-4">
                <Skeleton className="h-8 w-20" />
                <div className="h-6 w-px bg-gray-300" />
                <div>
                  <Skeleton className="h-8 w-48 mb-1" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="space-y-8">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center py-12">
            <div className="text-red-600 mb-2">{t('leads.erreurLorsChargementLead')}</div>
            <div className="text-gray-500 text-sm mb-4">
              {error instanceof Error ? error.message : t('leads.leadIntrouvable')}
            </div>
            <Button onClick={handleBack} variant="outline">
              {t('common.back')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 py-3 sm:h-16 sm:flex-row sm:items-center sm:justify-between sm:py-0">
            <div className="flex min-w-0 items-center gap-3 sm:space-x-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBack}
                className="flex items-center gap-2"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                {t('common.back')}
              </Button>
              
              <div className="hidden h-6 w-px bg-gray-300 sm:block" />
              
              <div className="min-w-0">
                <h1 className="truncate text-xl font-bold text-gray-900 sm:text-2xl">{t('leads.modifierLead')}</h1>
                <p className="text-sm text-gray-600">
                  {lead.firstName} {lead.lastName}
                  {lead.company && ` • ${lead.company}`}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
          {/* Informations de base */}
          <div className="bg-white shadow-sm rounded-lg p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-6">
              {t('leads.informationsBase')}
            </h3>
            
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="title" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('leads.titreLead')}
                </label>
                <Input
                  id="title"
                  type="text"
                  {...register('title', { required: t('common.titreRequis') })}
                  placeholder={t('leads.exNouveauClientPotentiel')}
                />
                {errors.title && (
                  <p className="mt-1 text-sm text-red-600">{errors.title.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="stageId" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('leads.etape')}
                </label>
                <select
                  id="stageId"
                  {...register('stageId', { required: t('leads.etapeRequise') })}
                  className="flex h-10 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                >
                  <option value="">{t('leads.selectionnerEtape')}</option>
                  {stages?.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.name}
                    </option>
                  ))}
                </select>
                {errors.stageId && (
                  <p className="mt-1 text-sm text-red-600">{errors.stageId.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="firstName" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.prenom')}
                </label>
                <Input
                  id="firstName"
                  type="text"
                  {...register('firstName', {
                    // One of the three is enough
                    validate: (_, lead) => [lead.firstName, lead.lastName, lead.company].some((name) => name?.trim()) || t('leads.nomOuEntrepriseRequis')
                  })}
                  placeholder={t('common.jean')}
                />
                {errors.firstName && (
                  <p className="mt-1 text-sm text-red-600">{errors.firstName.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="lastName" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('leads.nomFamille')}
                </label>
                <Input
                  id="lastName"
                  type="text"
                  {...register('lastName')}
                  placeholder={t('common.dupont')}
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.email')}
                </label>
                <Input
                  id="email"
                  type="email"
                  {...register('email', { 
                    pattern: {
                      value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                      message: t('leads.adresseEmailInvalide')
                    }
                  })}
                  placeholder={t('leads.jeanDupontExempleCom')}
                />
                {errors.email && (
                  <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="phoneNumber" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.telephone')}
                </label>
                <Input
                  id="phoneNumber"
                  type="tel"
                  {...register('phoneNumber', {
                    validate: (value) => !value?.trim() || normalizePhoneNumber(value) !== null || t('common.formatTelephoneInvalideFormatAttendu')
                  })}
                  placeholder="514 555-1234"
                />
                {errors.phoneNumber && (
                  <p className="mt-1 text-sm text-red-600">{errors.phoneNumber.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="status" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('leads.statut')}
                </label>
                <select
                  id="status"
                  {...register('status', { required: t('leads.statutRequis') })}
                  className="flex h-10 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm ring-offset-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                >
                  <option value="">{t('leads.selectionnerStatut')}</option>
                  {LEAD_STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
                {errors.status && (
                  <p className="mt-1 text-sm text-red-600">{errors.status.message}</p>
                )}
              </div>
            </div>
          </div>

          {/* Informations entreprise */}
          <div className="bg-white shadow-sm rounded-lg p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-6">
              {t('leads.informationsEntreprise')}
            </h3>
            
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="company" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.entreprise')}
                </label>
                <Input
                  id="company"
                  type="text"
                  {...register('company')}
                  placeholder={t('leads.nomEntreprise')}
                />
              </div>

              <div>
                <label htmlFor="jobTitle" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.poste')}
                </label>
                <Input
                  id="jobTitle"
                  type="text"
                  {...register('jobTitle')}
                  placeholder={t('leads.directeurCommercial')}
                />
              </div>

              <div>
                <label htmlFor="source" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.source')}
                </label>
                <Input
                  id="source"
                  type="text"
                  {...register('source')}
                  placeholder={t('leads.siteWebReferenceEtc')}
                />
              </div>
            </div>
          </div>

          {/* Informations commerciales */}
          <div className="bg-white shadow-sm rounded-lg p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-6">
              {t('leads.informationsCommerciales')}
            </h3>
            
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="estimatedValue" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('leads.valeurEstimeeCad')}
                </label>
                <Input
                  id="estimatedValue"
                  type="number"
                  step="0.01"
                  min="0"
                  {...register('estimatedValue', { 
                    valueAsNumber: true,
                    min: { value: 0, message: t('leads.valeurDoitEtrePositive') }
                  })}
                  placeholder="50000"
                />
                {errors.estimatedValue && (
                  <p className="mt-1 text-sm text-red-600">{errors.estimatedValue.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="probability" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.probabilite')}
                </label>
                <div className="space-y-2">
                  <Input
                    id="probability"
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    {...register('probability', { valueAsNumber: true })}
                    className="w-full"
                  />
                  <div className="text-sm text-gray-600 text-center">
                    {watch('probability')}%
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="expectedCloseDate" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('common.dateCloturePrevue')}
                </label>
                <Input
                  id="expectedCloseDate"
                  type="date"
                  {...register('expectedCloseDate')}
                />
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="bg-white shadow-sm rounded-lg p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-6">
              {t('common.notes')}
            </h3>
            
            <div>
              <label htmlFor="notes" className="block text-sm font-medium text-gray-700 mb-2">
                {t('leads.notesCommentaires')}
              </label>
              <textarea
                id="notes"
                rows={4}
                {...register('notes')}
                className="flex w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-gray-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                placeholder={t('leads.informationsSupplementairesLead')}
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end space-x-4 pt-6">
            <Button
              type="button"
              variant="outline"
              onClick={handleBack}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={updateLeadMutation.isPending}
              className="flex items-center gap-2"
            >
              {updateLeadMutation.isPending ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              ) : (
                <CheckIcon className="h-4 w-4" />
              )}
              {t('leads.sauvegarderModifications')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

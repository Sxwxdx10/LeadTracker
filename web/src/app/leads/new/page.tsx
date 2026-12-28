'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { ArrowLeftIcon, PlusIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCreateLead, useStages } from '@/hooks/useLeads';
import { CreateLeadDto } from '@/types/lead';
import { normalizePhoneNumber } from '@/lib/leadText';
import { t } from '@/lib/i18nScreens';

type CreateLeadFormData = CreateLeadDto;

export default function NewLeadPage() {
  const router = useRouter();
  const createLeadMutation = useCreateLead();
  const { data: stages } = useStages();

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
  } = useForm<CreateLeadFormData>({
    defaultValues: {
      probability: 50,
    },
  });

  const onSubmit = async (data: CreateLeadFormData) => {
    try {
      // Convertir les chaînes vides en undefined
      const cleanData: CreateLeadDto = {
        title: data.title,
        stageId: data.stageId,
        ...(data.firstName?.trim() && { firstName: data.firstName.trim() }),
        ...(data.lastName?.trim() && { lastName: data.lastName.trim() }),
        ...(data.email?.trim() && { email: data.email.trim() }),
        ...(data.phoneNumber?.trim() && { phoneNumber: normalizePhoneNumber(data.phoneNumber) ?? data.phoneNumber.trim() }),
        ...(data.company?.trim() && { company: data.company.trim() }),
        ...(data.jobTitle?.trim() && { jobTitle: data.jobTitle.trim() }),
        ...(data.notes?.trim() && { notes: data.notes.trim() }),
        ...(data.source?.trim() && { source: data.source.trim() }),
        ...(data.estimatedValue && { estimatedValue: data.estimatedValue }),
        ...(data.expectedCloseDate && { expectedCloseDate: data.expectedCloseDate }),
      };

      const result = await createLeadMutation.mutateAsync(cleanData);
      router.push(`/leads/${result.id}`);
    } catch (error) {
      console.error('Erreur lors de la création du lead:', error);
    }
  };

  const handleBack = () => {
    router.back();
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleBack}
                className="flex items-center gap-2"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                {t('common.back')}
              </Button>
              
              <div className="h-6 w-px bg-gray-300" />
              
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{t('leads.nouveauLead')}</h1>
                <p className="text-sm text-gray-600">
                  {t('leads.creerNouveauProspect')}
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
              disabled={createLeadMutation.isPending}
              className="flex items-center gap-2"
            >
              {createLeadMutation.isPending ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              ) : (
                <PlusIcon className="h-4 w-4" />
              )}
              {t('leads.creerLead')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

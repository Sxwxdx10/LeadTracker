'use client';

import React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeftIcon, PencilIcon, TrashIcon, EnvelopeIcon, PhoneIcon, BuildingOfficeIcon, CurrencyDollarIcon, CalendarIcon, UserIcon, ClockIcon, DocumentTextIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Skeleton, SkeletonCard } from '@/components/ui/skeleton';
import { useLead, useStages, useUpdateLead } from '@/hooks/useLeads';
import { leadStatusLabels } from '@/hooks/useDynamicFilterOptions';
import { LeadStatus } from '@/types/lead';
import { useToast } from '@/hooks/useToast';
import { useTasksByLead } from '@/hooks/useTasks';
import { DeleteLeadDialog } from '@/components/leads/DeleteLeadDialog';
import { TaskList } from '@/components/lead/TaskList';
import { LeadActivities, LeadAttachments, LeadComments } from '@/components/lead/LeadRecords';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import { t } from '@/lib/i18nScreens';


// Fonction utilitaire pour obtenir la variante du badge selon le statut
const getStatusBadgeVariant = (status: LeadStatus) => {
  switch (status) {
    case 'Open':
      return 'info';
    case 'InProgress':
      return 'warning';
    case 'Qualified':
      return 'success';
    case 'Won':
      return 'success';
    case 'Lost':
      return 'destructive';
    case 'Cancelled':
      return 'secondary';
    default:
      return 'default';
  }
};

export default function LeadDetailPage() {
  const params = useParams();
  const router = useRouter();
  const toast = useToast();
  const leadId = params?.id as string;
  
  const { data: lead, isLoading, error } = useLead(leadId);
  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);
  const updateLeadMutation = useUpdateLead();
  const { data: stages } = useStages();
  const handleStageChange = async (stageId: string) => {
    if (!lead) return;
    await updateLeadMutation.mutateAsync({
      id: leadId,
      data: { title: lead.title, stageId },
    });
  };
  
  // Hooks for tasks - using our custom hook
  const { tasks, loading: tasksLoading, refreshTasks } = useTasksByLead(leadId);

  const handleEdit = () => {
    router.push(`/leads/${leadId}/edit`);
  };

  const handleBack = () => {
    router.back();
  };

  // Handlers for tasks - Real implementation
  const handleCreateTask = async (taskData: any) => {
    try {
      console.log('Creating task:', taskData);
      
      // Import tasksApi
      const { tasksApi } = await import('@/lib/tasksApi');
      
      // Create task via API
      await tasksApi.createTask(taskData);
      
      // Refresh tasks list
      await refreshTasks();
      
      toast.success(t('common.tacheCreee'), t('common.tacheEteCreeeSucces', { title: taskData.title }));
    } catch (error: any) {
      console.error('Error creating task:', error);
      toast.error(t('common.error'), error.message || t('leads.impossibleCreerTache'));
    }
  };

  const handleUpdateTask = async (id: string, updates: any) => {
    try {
      console.log('Updating task:', id, updates);
      
      // If updates is empty, just refresh (called after complete)
      if (Object.keys(updates).length === 0) {
        await refreshTasks();
        return;
      }
      
      const { tasksApi } = await import('@/lib/tasksApi');
      
      await tasksApi.updateTask(id, updates);
      await refreshTasks();
      
      toast.success(t('common.tacheModifiee'), t('leads.tacheEteModifieeSucces'));
    } catch (error: any) {
      console.error('Error updating task:', error);
      toast.error(t('common.error'), error.message || t('leads.impossibleModifierTache'));
    }
  };

  const handleDeleteTask = async (id: string) => {
    try {
      if (!window.confirm(t('leads.etesVouloirSupprimerTache'))) {
        return;
      }
      
      console.log('Deleting task:', id);
      
      const { tasksApi } = await import('@/lib/tasksApi');
      
      await tasksApi.deleteTask(id);
      await refreshTasks();
      
      toast.success(t('common.tacheSupprimee'), t('leads.tacheEteSupprimeeSucces'));
    } catch (error: any) {
      console.error('Error deleting task:', error);
      toast.error(t('common.error'), error.message || t('leads.impossibleSupprimerTache'));
    }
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
              <div className="flex items-center space-x-4">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-8 w-28" />
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Sidebar Skeleton */}
            <div className="lg:col-span-1">
              <SkeletonCard />
            </div>

            {/* Main Content Skeleton */}
            <div className="lg:col-span-2">
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <SkeletonCard />
              </div>
            </div>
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
          <div className="flex flex-col gap-3 py-3 sm:h-16 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:py-0">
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
                <h1 className="truncate text-xl font-bold text-gray-900 sm:text-2xl">{lead.title}</h1>
                <p className="truncate text-sm text-gray-600">
                  {lead.firstName} {lead.lastName}
                  {lead.company && ` • ${lead.company}`}
                </p>
              </div>
            </div>
            
            <div className="flex flex-wrap items-center gap-2 sm:space-x-4 sm:gap-0">
              <Badge variant={getStatusBadgeVariant(lead.status)}>
                {leadStatusLabels[lead.status] ?? lead.status}
              </Badge>
              <select
                aria-label={t('leads.etapeLead')}
                className="rounded-md border border-gray-300 px-2 py-1 text-sm"
                value={lead.stageId}
                onChange={(event) => void handleStageChange(event.target.value)}
              >
                {(stages || []).map((stage) => (
                  <option key={stage.id} value={stage.id}>{stage.name}</option>
                ))}
              </select>
              
              <Button
                variant="outline"
                size="sm"
                onClick={handleEdit}
                className="flex items-center gap-2"
              >
                <PencilIcon className="h-4 w-4" />
                {t('common.edit')}
              </Button>
              
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsDeleteOpen(true)}
                className="flex items-center gap-2 text-red-600 hover:text-red-700 hover:bg-red-50"
              >
                <TrashIcon className="h-4 w-4" />
                {t('common.delete')}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Sidebar - Informations principales */}
          <div className="lg:col-span-1">
            <div className="bg-white shadow-sm rounded-lg p-6 space-y-6">
              <div>
                <h3 className="text-lg font-medium text-gray-900 mb-4">
                  {t('common.informationsContact')}
                </h3>
                
                <div className="space-y-4">
                  {lead.email && (
                    <div className="flex items-center text-sm">
                      <EnvelopeIcon className="h-5 w-5 text-gray-400 mr-3 flex-shrink-0" />
                      <div>
                        <div className="font-medium text-gray-900">{lead.email}</div>
                      </div>
                    </div>
                  )}
                  
                  {lead.phoneNumber && (
                    <div className="flex items-center text-sm">
                      <PhoneIcon className="h-5 w-5 text-gray-400 mr-3 flex-shrink-0" />
                      <div>
                        <a className="font-medium text-brand-700 underline" href={`tel:${lead.phoneNumber}`}>{lead.phoneNumber}</a>
                      </div>
                    </div>
                  )}
                  
                  {lead.company && (
                    <div className="flex items-center text-sm">
                      <BuildingOfficeIcon className="h-5 w-5 text-gray-400 mr-3 flex-shrink-0" />
                      <div>
                        <div className="font-medium text-gray-900">{lead.company}</div>
                        {lead.jobTitle && (
                          <div className="text-gray-500">{lead.jobTitle}</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-gray-200 pt-6">
                <h3 className="text-lg font-medium text-gray-900 mb-4">
                  {t('leads.detailsCommerciaux')}
                </h3>
                
                <div className="space-y-4">
                  {lead.estimatedValue && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center text-sm text-gray-600">
                        <CurrencyDollarIcon className="h-5 w-5 text-gray-400 mr-2" />
                        {t('common.valeurEstimee')}
                      </div>
                      <div className="font-medium text-gray-900">
                        {formatCurrency(lead.estimatedValue)}
                      </div>
                    </div>
                  )}
                  
                  {lead.probability !== undefined && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center text-sm text-gray-600">
                        <CheckCircleIcon className="h-5 w-5 text-gray-400 mr-2" />
                        {t('common.probabilite2')}
                      </div>
                      <div className="flex items-center">
                        <div className="w-16 bg-gray-200 rounded-full h-2 mr-2">
                          <div
                            className="bg-brand-600 h-2 rounded-full transition-all"
                            style={{ width: `${lead.probability}%` }}
                          ></div>
                        </div>
                        <span className="text-sm font-medium text-gray-700">
                          {lead.probability}%
                        </span>
                      </div>
                    </div>
                  )}
                  
                  {lead.expectedCloseDate && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center text-sm text-gray-600">
                        <CalendarIcon className="h-5 w-5 text-gray-400 mr-2" />
                        {t('common.datePrevue')}
                      </div>
                      <div className="font-medium text-gray-900">
                        {formatDate(lead.expectedCloseDate)}
                      </div>
                    </div>
                  )}
                  
                  {lead.source && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center text-sm text-gray-600">
                        <UserIcon className="h-5 w-5 text-gray-400 mr-2" />
                        {t('common.source')}
                      </div>
                      <div className="font-medium text-gray-900">
                        {lead.source}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-gray-200 pt-6">
                <h3 className="text-lg font-medium text-gray-900 mb-4">
                  {t('leads.informationsSysteme')}
                </h3>
                
                <div className="space-y-3 text-sm text-gray-600">
                  <div className="flex items-center">
                    <ClockIcon className="h-4 w-4 mr-2" />
                    {t('leads.cree', { createdAt: formatDateTime(lead.createdAt) })}
                  </div>
                  <div className="flex items-center">
                    <ClockIcon className="h-4 w-4 mr-2" />
                    {t('leads.modifie', { updatedAt: formatDateTime(lead.updatedAt) })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Contenu principal */}
          <div className="lg:col-span-2">
            <Tabs defaultValue="details" className="w-full">
              <TabsList className="flex w-full justify-start overflow-x-auto sm:grid sm:grid-cols-5">
                <TabsTrigger value="details">{t('common.details')}</TabsTrigger>
                <TabsTrigger value="tasks">{t('common.taches')}</TabsTrigger>
                <TabsTrigger value="activities">{t('leads.activites')}</TabsTrigger>
                <TabsTrigger value="comments">{t('leads.commentaires')}</TabsTrigger>
                <TabsTrigger value="attachments">{t('leads.piecesJointes')}</TabsTrigger>
              </TabsList>

              <TabsContent value="details" className="space-y-6">
                <div className="bg-white shadow-sm rounded-lg p-6">
                  <h3 className="text-lg font-medium text-gray-900 mb-4">
                    {t('leads.detailsLead')}
                  </h3>
                  
                  {lead.notes ? (
                    <div className="prose max-w-none">
                      <p className="text-gray-700 whitespace-pre-wrap">{lead.notes}</p>
                    </div>
                  ) : (
                    <div className="text-center py-8">
                      <DocumentTextIcon className="mx-auto h-12 w-12 text-gray-400" />
                      <h3 className="mt-2 text-sm font-semibold text-gray-900">{t('leads.aucuneNote')}</h3>
                      <p className="mt-1 text-sm text-gray-500">
                        {t('leads.ajoutezNotesLead')}
                      </p>
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="activities">
                <div className="bg-white shadow-sm rounded-lg p-6">
                  <LeadActivities leadId={leadId} />
                </div>
              </TabsContent>

              <TabsContent value="tasks" className="space-y-6">
                <div className="bg-white shadow-sm rounded-lg p-6">
                  <TaskList 
                    tasks={Array.isArray(tasks) ? tasks : []} 
                    leadId={leadId}
                    isLoading={tasksLoading}
                    onCreateTask={handleCreateTask}
                    onUpdateTask={handleUpdateTask}
                    onDeleteTask={handleDeleteTask}
                  />
                </div>
              </TabsContent>

              <TabsContent value="comments" className="space-y-6">
                <div className="bg-white shadow-sm rounded-lg p-6">
                  <LeadComments leadId={leadId} />
                </div>
              </TabsContent>

              <TabsContent value="attachments">
                <div className="bg-white shadow-sm rounded-lg p-6">
                  <LeadAttachments leadId={leadId} />
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
      {isDeleteOpen && (
        <DeleteLeadDialog lead={lead} onClose={() => setIsDeleteOpen(false)} onDeleted={() => router.push('/leads')} />
      )}
    </div>
  );
}

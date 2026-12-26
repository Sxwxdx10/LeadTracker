'use client';

import React from 'react';
import { KanbanBoard } from '@/components/kanban/KanbanBoard';
import { useAuth } from '@/contexts/AuthContext';
import { useSignalR } from '@/hooks/useSignalR';
import { useLeads, useStages } from '@/hooks/useLeads';
import Loading from '@/components/ui/loading';
import { t } from '@/lib/i18nScreens';

export default function KanbanPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const { data: leadsData, isLoading: leadsLoading } = useLeads({
    pageSize: 1000,
    sortBy: 'createdAt',
    sortDirection: 'desc',
  });
  const { data: stagesData, isLoading: stagesLoading } = useStages();

  // Initialize SignalR connection
  useSignalR();

  if (isLoading || (isAuthenticated && (leadsLoading || stagesLoading))) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loading />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">
            {t('kanban.accesNonAutorise')}
          </h1>
          <p className="text-gray-600">
            {t('kanban.devezEtreConnecteAccederTableau')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <KanbanBoard
          leads={leadsData?.data ?? []}
          stages={stagesData ?? []}
        />
      </div>
    </div>
  );
}

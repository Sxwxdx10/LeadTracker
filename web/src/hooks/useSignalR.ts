import { useEffect, useRef, useState } from 'react';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { tokenUtils } from '@/lib/auth';
import { kanbanKeys } from './useKanban';
import { leadKeys, stageKeys } from './useLeads';
import { KanbanLead, KanbanColumn, KanbanMetrics } from '@/types/kanban';
import { toast } from '@/lib/toast';
import { leadStatusLabels } from '@/hooks/useDynamicFilterOptions';
import { t } from '@/lib/i18nScreens';
import { API_BASE_URL } from '@/lib/apiUrl';

/** Each call opens its own connection and shows its own notifications: one per page is enough. */
export const useSignalR = () => {
  const connectionRef = useRef<HubConnection | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const queryClient = useQueryClient();
  const { organization, isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated || !organization?.id) {
      return;
    }

    let stopped = false;
    let reload: ReturnType<typeof setTimeout> | undefined;

    // An import or a moved selection makes many changes at once: they are loaded together
    const reloadSoon = () => {
      if (stopped || reload) return;
      reload = setTimeout(() => {
        reload = undefined;
        [leadKeys.all, stageKeys.all, kanbanKeys.all].forEach((queryKey) => {
          void queryClient.invalidateQueries({ queryKey });
        });
      }, 300);
    };

    const startConnection = async () => {
      try {
        const connection = new HubConnectionBuilder()
          .withUrl(`${API_BASE_URL}/kanbanhub`, {
            accessTokenFactory: () => {
              return tokenUtils.getAccessToken() || '';
            },
          })
          .withAutomaticReconnect()
          .configureLogging({
            log: (level, message) => {
              // Leaving the page while it connects stops it on purpose, which SignalR logs as an error
              if (stopped || level < LogLevel.Information) return;
              const line = `[SignalR] ${message}`;
              if (level >= LogLevel.Error) console.error(line);
              else if (level === LogLevel.Warning) console.warn(line);
              else console.info(line);
            },
          })
          .build();
        // Known before it is started, so that leaving the page meanwhile stops it too
        connectionRef.current = connection;

        connection.onreconnecting(() => { if (!stopped) setIsConnected(false); });
        connection.onreconnected(() => {
          if (stopped) return;
          setIsConnected(true);
          reloadSoon(); // What changed meanwhile was not announced here
        });
        connection.onclose(() => { if (!stopped) setIsConnected(false); });

        // Event handlers
        connection.on('BoardChanged', reloadSoon);

        connection.on('LeadMoved', (lead: KanbanLead) => {
          console.log('Lead moved:', lead);
          toast.success(t('kanban.leadDeplaceVers', { title: lead.title, status: leadStatusLabels[lead.status] ?? lead.status }));
          
          // Update the cache optimistically
          queryClient.setQueryData(kanbanKeys.board(), (oldData: any) => {
            if (!oldData) return oldData;
            
            const updatedLeads = oldData.leads.map((l: KanbanLead) => 
              l.id === lead.id ? lead : l
            );
            
            return {
              ...oldData,
              leads: updatedLeads,
            };
          });
          
          // Invalidate metrics to recalculate
          queryClient.invalidateQueries({ queryKey: kanbanKeys.metrics() });
        });

        connection.on('LeadUpdated', (lead: KanbanLead) => {
          console.log('Lead updated:', lead);
          toast.success(t('kanban.leadMisJour', { title: lead.title }));
          
          // Update the cache optimistically
          queryClient.setQueryData(kanbanKeys.board(), (oldData: any) => {
            if (!oldData) return oldData;
            
            const updatedLeads = oldData.leads.map((l: KanbanLead) => 
              l.id === lead.id ? lead : l
            );
            
            return {
              ...oldData,
              leads: updatedLeads,
            };
          });
          
          // Invalidate metrics to recalculate
          queryClient.invalidateQueries({ queryKey: kanbanKeys.metrics() });
        });

        connection.on('StageCreated', (stage: KanbanColumn) => {
          console.log('Stage created:', stage);
          toast.success(t('kanban.etapeCreee', { name: stage.name }));
          
          // Invalidate stages and board data
          queryClient.invalidateQueries({ queryKey: kanbanKeys.stages() });
          queryClient.invalidateQueries({ queryKey: kanbanKeys.board() });
        });

        connection.on('StageUpdated', (stage: KanbanColumn) => {
          console.log('Stage updated:', stage);
          toast.success(t('kanban.etapeMiseJour', { name: stage.name }));
          
          // Invalidate stages and board data
          queryClient.invalidateQueries({ queryKey: kanbanKeys.stages() });
          queryClient.invalidateQueries({ queryKey: kanbanKeys.board() });
        });

        connection.on('StageDeleted', (stageId: string) => {
          console.log('Stage deleted:', stageId);
          toast.success(t('kanban.etapeSupprimee'));
          
          // Invalidate stages and board data
          queryClient.invalidateQueries({ queryKey: kanbanKeys.stages() });
          queryClient.invalidateQueries({ queryKey: kanbanKeys.board() });
        });

        connection.on('StagesReordered', (stages: KanbanColumn[]) => {
          console.log('Stages reordered:', stages);
          
          // Update stages in cache
          queryClient.setQueryData(kanbanKeys.stages(), stages);
          queryClient.invalidateQueries({ queryKey: kanbanKeys.board() });
        });

        connection.on('MetricsUpdated', (metrics: KanbanMetrics) => {
          console.log('Metrics updated:', metrics);
          
          // Update metrics in cache
          queryClient.setQueryData(kanbanKeys.metrics(), metrics);
        });

        // Start connection
        await connection.start();
        if (stopped) return;
        setIsConnected(true);
        console.log('SignalR Connected');

        // Join tenant room
        await connection.invoke('JoinKanbanRoom', organization.id);
      } catch (error) {
        if (stopped) return;
        console.error('SignalR connection failed:', error);
        toast.error(t('kanban.erreurConnexionTempsReel'));
      }
    };

    startConnection();

    return () => {
      stopped = true;
      clearTimeout(reload);
      setIsConnected(false);
      if (connectionRef.current) {
        connectionRef.current.stop();
        console.log('SignalR Disconnected');
      }
    };
  }, [isAuthenticated, organization?.id, queryClient]);

  return {
    connection: connectionRef.current,
    isConnected,
  };
};

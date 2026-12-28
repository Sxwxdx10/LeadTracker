'use client';

import React, { useState, useEffect, useRef } from 'react';
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, DragOverEvent, PointerSensor, useSensor, useSensors, closestCorners, pointerWithin, type CollisionDetection } from '@dnd-kit/core';
import { useMoveLead, transformLeadToKanbanLead, createVirtualColumns, transformStatsToKanbanMetrics } from '@/hooks/useKanban';
import { getBoardStageId } from '@/utils/kanbanFilterUtils';
import { useSignalR } from '@/hooks/useSignalR';
import { useLeadStats } from '@/hooks/useLeads';
import { Lead, Stage } from '@/types/lead';
import { KanbanColumnComponent } from './KanbanColumn';
import { KanbanCard } from './KanbanCard';
import { KanbanMetrics } from './KanbanMetrics';
import { KanbanCustomization } from './KanbanCustomization';
import { Button } from '@/components/ui/button';
import { AdjustmentsHorizontalIcon, ChartBarIcon, ArrowUturnLeftIcon, ArrowUturnRightIcon, Squares2X2Icon } from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';
import { useKanbanStore } from '@/stores/kanbanStore';
import { useUndoRedo } from '@/hooks/useUndoRedo';
import { AnimatePresence, motion } from 'framer-motion';
import { plural, t } from '@/lib/i18nScreens';

interface KanbanBoardProps {
  className?: string;
  leads?: Lead[];
  stages?: Stage[];
}


export function KanbanBoard({ className = '', leads, stages }: KanbanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeIds, setActiveIds] = useState<string[]>([]); // Multiple selected cards
  const [overId, setOverId] = useState<string | null>(null);
  const lastOverIdRef = useRef<string | null>(null);
  const [showCustomization, setShowCustomization] = useState(false);
  const [hasAutoCalculatedLimit, setHasAutoCalculatedLimit] = useState(false);

  // Debug: Log when leads or stages change
  useEffect(() => {
    if (leads && leads.length > 0) {
      console.log('🔄 KanbanBoard: Leads updated', {
        count: leads.length,
        statuses: leads.reduce((acc: Record<string, number>, lead) => {
          acc[lead.status] = (acc[lead.status] || 0) + 1;
          return acc;
        }, {}),
        stages: leads.reduce((acc: Record<string, number>, lead) => {
          acc[lead.stageId] = (acc[lead.stageId] || 0) + 1;
          return acc;
        }, {})
      });
    }
  }, [leads]);

  // Undo/Redo and selection management
  const { canUndo, canRedo, undo, redo, addAction, getUndoDescription, getRedoDescription } = useUndoRedo();
  const { selectedLeads, toggleLeadSelection, clearSelections, setMultiSelectMode, isMultiSelectMode, customization, setCustomization } = useKanbanStore();
  
  // Get lead stats from API for metrics (all leads, not just paginated)
  const { data: leadStats } = useLeadStats();
  
  // Get customization settings with defaults
  const showMetrics = customization.showMetrics ?? false;
  const cardSize = customization.cardSize ?? 'medium';
  const columnWidth = customization.columnWidth ?? 320;
  const colorScheme = customization.colorScheme ?? 'default';
  const cardLayout = customization.cardLayout ?? 'detailed';
  
  // Function to round up to next ten
  const roundUpToNextTen = (n: number): number => {
    if (n <= 0) return 10;
    return Math.ceil(n / 10) * 10;
  };
  
  // Utiliser les données passées en props au lieu de l'API
  const board = leads && stages ? (() => {
    const averageOf = (total: number) => (leads.length > 0 ? total / leads.length : 0);
    const count = (status: string) => leads.filter((lead) => lead.status === status).length;
    const valueOf = (counted: Lead[]) => counted.reduce((sum, lead) => sum + (lead.estimatedValue || 0), 0);

    return {
      columns: createVirtualColumns(leads, stages),
      leads: leads.map((lead) => ({ ...transformLeadToKanbanLead(lead), stageId: getBoardStageId(lead, stages) })),
      // The API counts every lead, not just the ones shown here, which only serve until it has answered
      metrics: transformStatsToKanbanMetrics(leadStats ?? {
        totalLeads: leads.length,
        openLeads: count('Open'),
        qualifiedLeads: count('Qualified'),
        inProgressLeads: count('InProgress'),
        wonLeads: count('Won'),
        lostLeads: count('Lost'),
        totalValue: valueOf(leads),
        wonValue: valueOf(leads.filter((lead) => lead.status === 'Won')),
        potentialValue: leads.reduce((sum, lead) => sum + ((lead.estimatedValue || 0) * (lead.probability || 0)) / 100, 0),
        averageDealSize: averageOf(valueOf(leads)),
        conversionRate: averageOf(count('Won')) * 100,
      }),
    };
  })() : null;
  const isLoading = false; // Pas de loading car les données sont déjà chargées
  const error = null; // Pas d'erreur car les données sont déjà chargées
  
  const moveLeadMutation = useMoveLead();
  const { isConnected } = useSignalR();
  
  // Calculate and set maxLeadsPerColumn automatically on first load
  // Only calculate if we haven't already done so and if the value is still the default (50)
  useEffect(() => {
    if (board && board.columns.length > 0 && !hasAutoCalculatedLimit) {
      // Check if maxLeadsPerColumn is still at default value (50) or undefined
      const currentMax = customization.maxLeadsPerColumn ?? 50;
      const isDefaultValue = currentMax === 50;
      
      if (isDefaultValue) {
        // Use leadCount directly from columns (already calculated in createVirtualColumns)
        const leadsPerColumn = board.columns.map(column => column.leadCount || 0);
        
        // Find the maximum
        const maxCount = Math.max(...leadsPerColumn, 0);
        
        // Round up to next ten and set as default
        if (maxCount > 0) {
          const autoMax = roundUpToNextTen(maxCount);
          setCustomization({ maxLeadsPerColumn: autoMax });
          setHasAutoCalculatedLimit(true);
        } else {
          setHasAutoCalculatedLimit(true);
        }
      } else {
        // User has already customized the value, mark as calculated
        setHasAutoCalculatedLimit(true);
      }
    }
  }, [board, customization.maxLeadsPerColumn, hasAutoCalculatedLimit, setCustomization]);
  
  // Get maxLeadsPerColumn from customization or use default
  const maxLeadsPerColumn = customization.maxLeadsPerColumn ?? 50;

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 10,
      },
    })
  );

  // Prefer the column under the pointer so a drop lands in the destination
  // even when closest-corners still reports the source card.
  const collisionDetection: CollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    return closestCorners(args);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const draggedId = event.active.id as string;
    
    // If we're in multi-select mode and have selected leads, drag all selected
    if (isMultiSelectMode && selectedLeads.length > 0 && selectedLeads.includes(draggedId)) {
      setActiveIds(selectedLeads);
      setActiveId(null); // Don't set single active ID when multi-dragging
    } else {
      setActiveId(draggedId);
      setActiveIds([]);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event;
    const newOverId = over?.id as string | null;
    lastOverIdRef.current = newOverId;
    setOverId(newOverId);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const activeLeadId = active.id as string;
    // Pointer drops can report the dragged card as `over`, or clear `over`
    // entirely, even after drag-over already identified the destination.
    const droppedOverId = (over?.id as string | undefined) ?? lastOverIdRef.current;
    const resolvedOverId = droppedOverId === activeLeadId
      ? lastOverIdRef.current
      : droppedOverId;
    
    if (!resolvedOverId || resolvedOverId === activeLeadId || !board) {
      setActiveId(null);
      setActiveIds([]);
      setOverId(null);
      lastOverIdRef.current = null;
      return;
    }

    const overId = resolvedOverId;

    // Determine target stage
    const isOverColumn = board.columns.some(col => col.id === overId);
    const isOverLead = board.leads.some(lead => lead.id === overId);

    let targetStageId: string | null = null;

    if (isOverColumn) {
      targetStageId = overId;
    } else if (isOverLead) {
      const targetLead = board.leads.find(lead => lead.id === overId);
      if (targetLead) {
        targetStageId = targetLead.stageId;
      }
    } else {
      const targetColumn = board.columns.find(col => {
        return overId.includes(col.id) || col.id.includes(overId) ||
               over?.data.current?.column?.id === col.id;
      });
      if (targetColumn) {
        targetStageId = targetColumn.id;
      }
    }

    if (!targetStageId) {
      setActiveId(null);
      setActiveIds([]);
      setOverId(null);
      lastOverIdRef.current = null;
      return;
    }

    // Handle multi-drag (multiple selected cards)
    const leadsToMove = activeIds.length > 0 
      ? activeIds.filter(id => board.leads.find(l => l.id === id))
      : [active.id as string];

    const moves: Array<{ leadId: string; fromStageId: string; toStageId: string }> = [];

    for (const leadId of leadsToMove) {
      const lead = board.leads.find(l => l.id === leadId);
      if (lead && lead.stageId !== targetStageId) {
        moves.push({
          leadId,
          fromStageId: lead.stageId,
          toStageId: targetStageId
        });
      }
    }

    if (moves.length === 0) {
      setActiveId(null);
      setActiveIds([]);
      setOverId(null);
      lastOverIdRef.current = null;
      return;
    }

    // Store previous state for undo
    const previousStates = moves.map(move => ({
      leadId: move.leadId,
      stageId: move.fromStageId
    }));

    // Create undo/redo action
    const actionDescription = moves.length === 1 
      ? t('kanban.deplacer1LeadVers', { targetStageId: board.columns.find(c => c.id === targetStageId)?.name || targetStageId })
      : t('kanban.deplacerLeadsVers', { count: moves.length, targetStageId: board.columns.find(c => c.id === targetStageId)?.name || targetStageId });

    addAction({
      type: 'bulk_move',
      description: actionDescription,
      timestamp: Date.now(),
      data: { moves, previousStates },
      undo: async () => {
        // Restore previous states
        for (const state of previousStates) {
          moveLeadMutation.mutate({
            leadId: state.leadId,
            toStageId: state.stageId,
            newPosition: 0
          });
        }
      },
      redo: async () => {
        // Re-apply moves
        for (const move of moves) {
          moveLeadMutation.mutate({
            leadId: move.leadId,
            toStageId: move.toStageId,
            newPosition: 0
          });
        }
      }
    });

    // Execute moves with animations
    for (const move of moves) {
      moveLeadMutation.mutate({
        leadId: move.leadId,
        toStageId: move.toStageId,
        newPosition: 0
      }, {
        onError: (error) => {
          toast.error(t('kanban.erreurLorsDeplacementLead', { leadId: move.leadId }));
          console.error('Move lead error:', error);
        },
      });
    }

    // Clear selections after successful move
    if (activeIds.length > 0) {
      clearSelections();
    }

    setActiveId(null);
    setActiveIds([]);
    setOverId(null);
    lastOverIdRef.current = null;
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setActiveIds([]);
    setOverId(null);
    lastOverIdRef.current = null;
  };

  // Keyboard shortcuts for undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Z or Cmd+Z for undo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (canUndo) {
          undo();
          toast.success(getUndoDescription() || t('kanban.actionAnnulee'));
        }
      }
      // Ctrl+Shift+Z or Cmd+Shift+Z for redo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        if (canRedo) {
          redo();
          toast.success(getRedoDescription() || t('kanban.actionRefaite'));
        }
      }
      // Escape to clear selections
      if (e.key === 'Escape') {
        clearSelections();
        setMultiSelectMode(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canUndo, canRedo, undo, redo, getUndoDescription, getRedoDescription, clearSelections, setMultiSelectMode]);

  if (isLoading) {
    return (
      <div className={`flex items-center justify-center h-96 ${className}`}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-500 mx-auto mb-4"></div>
          <p className="text-gray-600">{t('kanban.chargementTableauKanban')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`flex items-center justify-center h-96 ${className}`}>
        <div className="text-center">
          <div className="text-red-500 mb-4">
            <ChartBarIcon className="h-12 w-12 mx-auto" />
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            {t('common.erreurChargement')}
          </h3>
          <p className="text-gray-600 mb-4">
            {t('kanban.impossibleChargerTableauKanban')}
          </p>
          <Button onClick={() => window.location.reload()}>
            {t('app.reessayer')}
          </Button>
        </div>
      </div>
    );
  }

  if (!board) {
    return (
      <div className={`flex items-center justify-center h-96 ${className}`}>
        <div className="text-center">
          <ChartBarIcon className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            {t('kanban.aucuneDonnee')}
          </h3>
          <p className="text-gray-600">
            {t('kanban.aucunLeadTrouveTableauKanban')}
          </p>
        </div>
      </div>
    );
  }

  const activeLead = activeId ? board.leads.find(lead => lead.id === activeId) : null;
  const activeLeads = activeIds.length > 0 
    ? board.leads.filter(lead => activeIds.includes(lead.id))
    : activeLead ? [activeLead] : [];

  return (
    <div className={`flex flex-col w-full ${className}`} data-testid="kanban-board">
      {/* Header */}
      <div className="flex-shrink-0 flex flex-col gap-3 mb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:space-x-4 sm:gap-0">
          <h1 className="text-2xl font-bold text-gray-900">
            {t('kanban.pipelineVente')}
          </h1>
          {isConnected ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
              <span className="w-2 h-2 bg-green-400 rounded-full mr-1.5"></span>
              {t('kanban.tempsReel')}
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
              <span className="w-2 h-2 bg-yellow-400 rounded-full mr-1.5"></span>
              {t('kanban.horsLigne')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Undo/Redo buttons */}
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (await undo()) {
                toast.success(getUndoDescription() || t('kanban.actionAnnulee'));
              }
            }}
            disabled={!canUndo}
            title={getUndoDescription() || t('kanban.annulerCtrlZ')}
          >
            <ArrowUturnLeftIcon className="h-4 w-4" />
          </Button>
          
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (await redo()) {
                toast.success(getRedoDescription() || t('kanban.actionRefaite'));
              }
            }}
            disabled={!canRedo}
            title={getRedoDescription() || t('kanban.refaireCtrlShiftZ')}
          >
            <ArrowUturnRightIcon className="h-4 w-4" />
          </Button>

          {/* Multi-select toggle */}
          <Button
            variant={isMultiSelectMode ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setMultiSelectMode(!isMultiSelectMode);
              if (!isMultiSelectMode) {
                clearSelections();
              }
            }}
            title={t('kanban.modeSelectionMultiple')}
          >
            <Squares2X2Icon className="h-4 w-4 mr-2" />
            {t('kanban.selectionMultiple')}
          </Button>

          <div className="w-px h-6 bg-gray-300 mx-1" />

          <Button
            variant={showMetrics ? "default" : "outline"}
            size="sm"
            onClick={() => setCustomization({ showMetrics: !showMetrics })}
          >
            <ChartBarIcon className="h-4 w-4 mr-2" />
            {t('kanban.metriques')}
          </Button>
          
          <Button
            variant={showCustomization ? "default" : "outline"}
            size="sm"
            onClick={() => setShowCustomization(!showCustomization)}
          >
            <AdjustmentsHorizontalIcon className="h-4 w-4 mr-2" />
            {t('kanban.personnaliser')}
          </Button>
        </div>
      </div>

      {/* Metrics */}
      {showMetrics && (
        <div className="flex-shrink-0 mb-6">
          <KanbanMetrics metrics={board.metrics} />
        </div>
      )}

      {/* Customization */}
      {showCustomization && (
        <div className="flex-shrink-0 mb-6">
          <KanbanCustomization />
        </div>
      )}

      {/* Kanban Board */}
      <div className="w-full overflow-x-auto">
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div 
            className="flex space-x-6 pb-4 items-stretch"
            style={{ 
              gap: '1.5rem',
              ...(colorScheme === 'minimal' && { 
                '--kanban-bg': '#f9fafb',
                '--kanban-border': '#e5e7eb'
              } as React.CSSProperties)
            }}
          >
            {board.columns
              .sort((a, b) => a.order - b.order)
              .map((column) => {
                let columnLeads = board.leads
                  .filter(lead => lead.stageId === column.id)
                  .map(lead => ({
                    ...lead,
                    isSelected: selectedLeads.includes(lead.id)
                  }));
                
                // Apply max leads per column limit
                if (columnLeads.length > maxLeadsPerColumn) {
                  columnLeads = columnLeads.slice(0, maxLeadsPerColumn);
                }
              
                return (
                  <KanbanColumnComponent
                    key={column.id}
                    column={column}
                    leads={columnLeads}
                    isOver={overId === column.id}
                    onLeadSelect={toggleLeadSelection}
                    showSelectCheckboxes={isMultiSelectMode}
                    cardSize={cardSize}
                    cardLayout={cardLayout}
                    colorScheme={colorScheme}
                    columnWidth={columnWidth}
                    maxLeadsPerColumn={maxLeadsPerColumn}
                  />
                );
              })}
          </div>

          <DragOverlay>
            <AnimatePresence>
              {activeLeads.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 0.95, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-2"
                >
                  {activeLeads.length === 1 && activeLeads[0] ? (() => {
                    const activeLead = activeLeads[0];
                    const activeColumn = board.columns.find(c => c.id === activeLead.stageId);
                    return (
                      <div className="transform rotate-3 shadow-2xl">
                        <KanbanCard 
                          lead={activeLead} 
                          isDragging 
                          {...(activeColumn?.color && { columnColor: activeColumn.color })}
                        />
                      </div>
                    );
                  })() : (
                    <div className="relative">
                      <div className="bg-brand-500 text-white px-3 py-1 rounded-t-lg text-sm font-semibold mb-2 shadow-lg">
                        {t('kanban.leadSelectionne', { count: activeLeads.length, s: plural(activeLeads.length), s2: plural(activeLeads.length) })}
                      </div>
                      <div className="flex flex-col gap-2 max-h-[400px] overflow-auto bg-white rounded-lg shadow-2xl p-2 transform rotate-2">
                        {activeLeads.slice(0, 5).map((lead, index) => {
                          const leadColumn = board.columns.find(c => c.id === lead.stageId);
                          return (
                            <motion.div
                              key={lead.id}
                              initial={{ opacity: 0, x: -20 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: index * 0.05 }}
                            >
                              <KanbanCard 
                                lead={lead} 
                                isDragging 
                                cardSize="small"
                                cardLayout="compact"
                                {...(leadColumn?.color && { columnColor: leadColumn.color })}
                              />
                            </motion.div>
                          );
                        })}
                        {activeLeads.length > 5 && (
                          <div className="text-center text-sm text-gray-500 py-2">
                            {t('kanban.autre', { count: activeLeads.length - 5, s: plural(activeLeads.length - 5) })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  );
}

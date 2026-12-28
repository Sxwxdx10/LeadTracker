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
import { Menu } from '@/components/ui/menu';
import { cn } from '@/lib/utils';
import { ArrowUturnLeftIcon, ArrowUturnRightIcon, XMarkIcon } from '@heroicons/react/24/outline';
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

  // Undo/Redo and selection management
  const { canUndo, canRedo, undo, redo, addAction, getUndoDescription, getRedoDescription } = useUndoRedo();
  const { selectedLeads, toggleLeadSelection, clearSelections, setMultiSelectMode, isMultiSelectMode, customization, setCustomization } = useKanbanStore();
  
  // Get lead stats from API for metrics (all leads, not just paginated)
  const { data: leadStats } = useLeadStats();
  
  // Get customization settings with defaults
  const showMetrics = customization.showMetrics ?? false;
  const cardSize = customization.cardSize ?? 'medium';
  // The default width: the columns share the page
  const columnWidth = customization.columnWidth === 320 ? undefined : customization.columnWidth;
  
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
  
  const moveLeadMutation = useMoveLead();
  const { isConnected } = useSignalR();
  // Connecting takes a moment: it is not the same as being offline
  const [hasWaited, setHasWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setHasWaited(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  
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

  const handleUndo = async () => {
    const description = getUndoDescription();
    if (await undo()) toast.success(description || t('kanban.actionAnnulee'));
  };

  const handleRedo = async () => {
    const description = getRedoDescription();
    if (await redo()) toast.success(description || t('kanban.actionRefaite'));
  };

  const stopSelecting = () => {
    clearSelections();
    setMultiSelectMode(false);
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

  if (!board) {
    return null;
  }

  const activeLead = activeId ? board.leads.find(lead => lead.id === activeId) : null;
  const activeLeads = activeIds.length > 0 
    ? board.leads.filter(lead => activeIds.includes(lead.id))
    : activeLead ? [activeLead] : [];

  return (
    <div className={`flex flex-col w-full ${className}`} data-testid="kanban-board">
      <div className="mb-2 flex h-9 items-center justify-between gap-2">
        <p className={cn('flex items-center gap-2 px-1 text-xs text-gray-600', !isConnected && !hasWaited && 'invisible')}>
          <span className={cn('h-2 w-2 rounded-full', isConnected ? 'bg-brand-500' : 'bg-gray-400')} aria-hidden="true" />
          <span>{isConnected ? t('kanban.tempsReel') : t('kanban.horsLigne')}</span>
        </p>
        <div className="flex items-center gap-1">
          {canUndo && (
            <Button variant="ghost" size="sm" onClick={() => void handleUndo()} title={t('kanban.annulerCtrlZ')} aria-label={t('kanban.annulerCtrlZ')}>
              <ArrowUturnLeftIcon className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {canRedo && (
            <Button variant="ghost" size="sm" onClick={() => void handleRedo()} title={t('kanban.refaireCtrlShiftZ')} aria-label={t('kanban.refaireCtrlShiftZ')}>
              <ArrowUturnRightIcon className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {isMultiSelectMode && (
            <Button variant="outline" size="sm" onClick={stopSelecting}>
              {t('kanban.leadSelectionne', { count: selectedLeads.length, s: plural(selectedLeads.length), s2: plural(selectedLeads.length) })}
              <XMarkIcon className="ml-2 h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          <Menu
            label={t('kanban.affichage')}
            items={[
              {
                label: t('kanban.selectionMultiple'),
                checked: isMultiSelectMode,
                onSelect: () => (isMultiSelectMode ? stopSelecting() : setMultiSelectMode(true)),
              },
              { label: t('kanban.metriques'), checked: showMetrics, onSelect: () => setCustomization({ showMetrics: !showMetrics }) },
              { label: t('kanban.personnaliser'), checked: showCustomization, onSelect: () => setShowCustomization(!showCustomization) },
            ]}
          />
        </div>
      </div>

      {/* Metrics */}
      {showMetrics && (
        <div className="flex-shrink-0 mb-4">
          <KanbanMetrics metrics={board.metrics} />
        </div>
      )}

      {/* Customization */}
      {showCustomization && (
        <div className="flex-shrink-0 mb-4">
          <KanbanCustomization />
        </div>
      )}

      {/* Kanban Board */}
      <div className="w-full overflow-x-auto">
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          // Only at the very edge: on a phone, the board would otherwise run to its last stage
          autoScroll={{ threshold: { x: 0.05, y: 0.15 }, acceleration: 5 }}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="flex items-stretch gap-3 pb-4">
            {board.columns
              .sort((a, b) => a.order - b.order)
              .map((column) => {
                const columnLeads = board.leads
                  .filter(lead => lead.stageId === column.id)
                  .map(lead => ({
                    ...lead,
                    isSelected: selectedLeads.includes(lead.id)
                  }));
              
                return (
                  <KanbanColumnComponent
                    key={column.id}
                    column={column}
                    leads={columnLeads}
                    isOver={overId === column.id}
                    onLeadSelect={toggleLeadSelection}
                    showSelectCheckboxes={isMultiSelectMode}
                    cardSize={cardSize}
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
                  {activeLeads.length === 1 && activeLeads[0] ? (
                    <KanbanCard lead={activeLeads[0]} isDragging cardSize={cardSize} />
                  ) : (
                    <div className="relative">
                      <div className="bg-brand-700 text-white px-3 py-1 rounded-t-lg text-sm font-semibold mb-2 shadow-lg">
                        {t('kanban.leadSelectionne', { count: activeLeads.length, s: plural(activeLeads.length), s2: plural(activeLeads.length) })}
                      </div>
                      <div className="flex flex-col gap-2 max-h-[400px] overflow-auto bg-white rounded-lg shadow-2xl p-2 transform rotate-2">
                        {activeLeads.slice(0, 5).map((lead) => <KanbanCard key={lead.id} lead={lead} isDragging cardSize="small" />)}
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

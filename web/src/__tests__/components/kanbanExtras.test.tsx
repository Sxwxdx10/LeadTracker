import { DndContext } from '@dnd-kit/core'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@/__tests__/utils/test-utils'
import { SwimLane } from '@/components/kanban/SwimLane'
import {
  AssigneeSwimLaneHeader,
  PrioritySwimLaneHeader,
  SwimLaneHeader,
} from '@/components/kanban/SwimLaneHeader'
import { KanbanFilters } from '@/components/kanban/KanbanFilters'
import { KanbanCustomization } from '@/components/kanban/KanbanCustomization'
import { KanbanMetrics } from '@/components/kanban/KanbanMetrics'
import { KanbanColumn, KanbanLead, KanbanMetrics as KanbanMetricsType } from '@/types/kanban'
import { SwimLaneData, SwimLaneGroup, SwimLaneMetrics } from '@/types/swimlanes'
import { useKanbanStore } from '@/stores/kanbanStore'

const group: SwimLaneGroup = {
  id: 'lane-1',
  name: 'Ada Lovelace',
  label: 'Owner',
  color: '#3B82F6',
  icon: '👤',
  count: 2,
  totalValue: 15000,
  potentialValue: 8000,
  averageProbability: 55,
  isCollapsed: false,
}

const metrics: SwimLaneMetrics = {
  totalCount: 2,
  totalValue: 15000,
  potentialValue: 8000,
  averageProbability: 55,
}

const lane: SwimLaneData = {
  group,
  leads: ['lead-1'],
  metrics,
}

const columns: KanbanColumn[] = [
  {
    id: 'col-1',
    name: 'Nouveau',
    color: '#3B82F6',
    order: 1,
    isActive: true,
    isWonStage: false,
    isLostStage: false,
    leadCount: 1,
    totalValue: 1000,
    potentialValue: 400,
    averageTimeInStageDays: 2,
  },
  {
    id: 'col-2',
    name: 'Gagné',
    color: '#22C55E',
    order: 2,
    isActive: true,
    isWonStage: true,
    isLostStage: false,
    leadCount: 0,
    totalValue: 0,
    potentialValue: 0,
    averageTimeInStageDays: 0,
  },
]

const kanbanLead: KanbanLead = {
  id: 'lead-1',
  title: 'Enterprise deal',
  contactName: 'Ada Lovelace',
  company: 'Acme',
  email: 'ada@example.com',
  estimatedValue: 10000,
  probability: 40,
  status: 'Open',
  stageId: 'col-1',
  assignedUserId: 'u1',
  assignedUserName: 'Ada Lovelace',
  taskCount: 1,
  completedTaskCount: 0,
  createdAt: '2024-01-01T00:00:00Z',
  stageEnteredAt: '2024-01-01T00:00:00Z',
  isOverdue: true,
}

const otherLead: KanbanLead = {
  ...kanbanLead,
  id: 'lead-2',
  title: 'Startup deal',
  assignedUserId: 'u2',
  assignedUserName: 'Grace Hopper',
  isOverdue: false,
  estimatedValue: 2000,
  probability: 80,
}

const pipelineMetrics: KanbanMetricsType = {
  totalLeads: 10,
  inProgressLeads: 0,
  openLeads: 4,
  qualifiedLeads: 3,
  wonLeads: 2,
  lostLeads: 1,
  totalValue: 50000,
  wonValue: 20000,
  potentialValue: 15000,
  overallConversionRate: 20,
  averageDealSize: 5000,
  averageSalesCycle: 14,
  leadCountByStage: { 'col-1': 4, 'col-2': 2 },
  valueByStage: { 'col-1': 20000, 'col-2': 15000 },
  conversionRatesByStage: { 'col-1': 25, 'col-2': 50 },
}

describe('SwimLaneHeader', () => {
  it('renders group name, metrics, and toggles collapse', async () => {
    const user = userEvent.setup()
    const onToggleCollapse = jest.fn()
    render(
      <SwimLaneHeader
        group={group}
        metrics={metrics}
        isCollapsed={false}
        onToggleCollapse={onToggleCollapse}
      />
    )
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('Owner')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('15 000,00 $')).toBeInTheDocument()
    expect(screen.getByText('8 000,00 $')).toBeInTheDocument()
    await user.click(screen.getByRole('button'))
    expect(onToggleCollapse).toHaveBeenCalled()
  })

  it('renders a fallback avatar when no icon or color is set', () => {
    render(
      <SwimLaneHeader
        group={{
          id: group.id,
          name: group.name,
          label: 'Ada Lovelace',
          count: group.count,
          totalValue: group.totalValue,
          potentialValue: group.potentialValue,
          averageProbability: group.averageProbability,
          isCollapsed: group.isCollapsed,
        }}
        metrics={{ ...metrics, totalValue: 0, potentialValue: 0, averageProbability: 0 }}
        isCollapsed
        onToggleCollapse={jest.fn()}
      />
    )
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByText('Owner')).not.toBeInTheDocument()
  })

  it('renders specialized assignee and priority headers', () => {
    const { rerender } = render(
      <AssigneeSwimLaneHeader
        group={group}
        metrics={metrics}
        isCollapsed={false}
        onToggleCollapse={jest.fn()}
      />
    )
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    rerender(
      <PrioritySwimLaneHeader
        group={{ ...group, name: 'High priority', label: 'High priority' }}
        metrics={metrics}
        isCollapsed={false}
        onToggleCollapse={jest.fn()}
      />
    )
    expect(screen.getByText('High priority')).toBeInTheDocument()
  })
})

describe('SwimLane', () => {
  it('renders columns, empty state, and populated cards', () => {
    render(
      <DndContext>
        <SwimLane
          lane={lane}
          columns={columns}
          getLeadsForColumn={(columnId) => (columnId === 'col-1' ? [kanbanLead] : [])}
        />
      </DndContext>
    )
    expect(screen.getAllByText('Ada Lovelace').length).toBeGreaterThan(0)
    expect(screen.getByText('Nouveau')).toBeInTheDocument()
    expect(screen.getByText('Gagné')).toBeInTheDocument()
    expect(screen.getByText('Enterprise deal')).toBeInTheDocument()
    expect(screen.getByText('Aucun lead')).toBeInTheDocument()
  })

  it('collapses the lane content', async () => {
    const user = userEvent.setup()
    render(
      <DndContext>
        <SwimLane
          lane={lane}
          columns={columns}
          getLeadsForColumn={(columnId) => (columnId === 'col-1' ? [kanbanLead] : [])}
        />
      </DndContext>
    )
    expect(screen.getByText('Enterprise deal')).toBeInTheDocument()
    const headerButton = screen.getByRole('heading', { name: 'Ada Lovelace' }).closest('button')
    if (!headerButton) {
      throw new Error('Expected swim lane header button')
    }
    await user.click(headerButton)
    await waitFor(() => {
      expect(screen.queryByText('Enterprise deal')).not.toBeInTheDocument()
    })
  })
})

describe('KanbanFilters', () => {
  it('filters by search, assignee, and overdue, then clears', async () => {
    const user = userEvent.setup()
    const onFilterChange = jest.fn()
    render(<KanbanFilters leads={[kanbanLead, otherLead]} onFilterChange={onFilterChange} />)
    expect(screen.getByText('Filtres')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Rechercher un lead...')).toBeInTheDocument()
    expect(onFilterChange).toHaveBeenCalledWith([kanbanLead, otherLead])

    await user.type(screen.getByPlaceholderText('Rechercher un lead...'), 'Startup')
    expect(onFilterChange).toHaveBeenLastCalledWith([otherLead])

    await user.clear(screen.getByPlaceholderText('Rechercher un lead...'))
    await user.selectOptions(screen.getByLabelText('Assigné à'), 'u1')
    expect(onFilterChange).toHaveBeenLastCalledWith([kanbanLead])

    await user.selectOptions(screen.getByLabelText('Assigné à'), '')
    await user.click(screen.getByLabelText('En retard uniquement'))
    expect(onFilterChange).toHaveBeenLastCalledWith([kanbanLead])
    expect(screen.getByText('1 / 2')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Effacer' }))
    expect(onFilterChange).toHaveBeenLastCalledWith([kanbanLead, otherLead])
  })

  it('expands advanced value and probability filters', async () => {
    const user = userEvent.setup()
    const onFilterChange = jest.fn()
    render(<KanbanFilters leads={[kanbanLead, otherLead]} onFilterChange={onFilterChange} />)
    await user.click(screen.getByRole('button', { name: 'Étendre' }))
    expect(screen.getByText('Valeur estimée')).toBeInTheDocument()
    expect(screen.getByText('Probabilité (%)')).toBeInTheDocument()
    const minInputs = screen.getAllByPlaceholderText('Min')
    const minInput = minInputs[0]
    if (!minInput) {
      throw new Error('Expected a minimum value input')
    }
    await user.type(minInput, '5000')
    expect(onFilterChange).toHaveBeenLastCalledWith([kanbanLead])
    await user.click(screen.getByRole('button', { name: 'Réduire' }))
    expect(screen.queryByText('Valeur estimée')).not.toBeInTheDocument()
  })
})

describe('KanbanCustomization', () => {
  beforeEach(() => {
    useKanbanStore.setState({
      customization: {
        showMetrics: true,
        showTaskCount: true,
        showOverdue: true,
        showAssignedUser: true,
        cardSize: 'medium',
        colorScheme: 'default',
        columnWidth: 320,
        maxLeadsPerColumn: 50,
      },
    })
  })

  it('changes card size and notifies the parent', async () => {
    const user = userEvent.setup()
    const onCustomizationChange = jest.fn()
    render(<KanbanCustomization onCustomizationChange={onCustomizationChange} />)
    expect(screen.getByText('Personnalisation')).toBeInTheDocument()
    await user.selectOptions(screen.getByDisplayValue('Moyenne'), 'large')
    expect(onCustomizationChange).toHaveBeenCalledWith(expect.objectContaining({ cardSize: 'large' }))
  })

  it('expands display options, toggles metrics, and resets', async () => {
    const user = userEvent.setup()
    const onCustomizationChange = jest.fn()
    render(<KanbanCustomization onCustomizationChange={onCustomizationChange} />)
    await user.click(screen.getByRole('button', { name: 'Étendre' }))
    expect(screen.getByText('Éléments à afficher')).toBeInTheDocument()
    expect(screen.getByText('Aperçu des modifications')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Métriques'))
    expect(onCustomizationChange).toHaveBeenCalledWith(expect.objectContaining({ showMetrics: false }))
    expect(screen.getByText('• Métriques: Masquées')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Réinitialiser' }))
    expect(onCustomizationChange).toHaveBeenCalledWith(expect.objectContaining({ showMetrics: true, cardSize: 'medium' }))
  })
})

describe('KanbanMetrics', () => {
  it('renders pipeline metric cards and chart titles', () => {
    render(<KanbanMetrics metrics={pipelineMetrics} />)
    expect(screen.getByText('Métriques du Pipeline')).toBeInTheDocument()
    expect(screen.getByText('Mise à jour en temps réel')).toBeInTheDocument()
    expect(screen.getByText('Total Leads')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText('Valeur Totale')).toBeInTheDocument()
    expect(screen.getByText('50 000,00 $')).toBeInTheDocument()
    expect(screen.getByText('Taux de Conversion')).toBeInTheDocument()
    expect(screen.getByText('20%')).toBeInTheDocument()
    expect(screen.getByText('Cycle de Vente')).toBeInTheDocument()
    expect(screen.getByText('14 jours')).toBeInTheDocument()
    expect(screen.getByText('Leads par Étape')).toBeInTheDocument()
    expect(screen.getByText('Répartition des Statuts')).toBeInTheDocument()
    expect(screen.getByText('Valeur par Étape')).toBeInTheDocument()
    expect(screen.getByText('Taux de Conversion par Étape')).toBeInTheDocument()
  })

  it('still renders status distribution when stage maps are empty', () => {
    render(
      <KanbanMetrics
        metrics={{
          ...pipelineMetrics,
          leadCountByStage: {},
          valueByStage: {},
          conversionRatesByStage: {},
        }}
      />
    )
    expect(screen.getByText('Répartition des Statuts')).toBeInTheDocument()
    expect(screen.queryByText('Leads par Étape')).not.toBeInTheDocument()
  })
})

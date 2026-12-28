import { act, render, screen, within } from '@/__tests__/utils/test-utils'
import { KanbanBoard } from '@/components/kanban/KanbanBoard'
import { Lead, Stage } from '@/types/lead'

jest.mock('@/lib/api', () => ({
  leadsApi: {
    getLeadStats: jest.fn().mockResolvedValue({
      totalLeads: 1,
      openLeads: 1,
      qualifiedLeads: 0,
      wonLeads: 0,
      inProgressLeads: 0,
      lostLeads: 0,
      totalValue: 1000,
      wonValue: 0,
      potentialValue: 400,
      averageDealSize: 1000,
      conversionRate: 0,
    }),
    getLeads: jest.fn().mockResolvedValue({ data: [], totalCount: 0 }),
  },
  stagesApi: {
    getStages: jest.fn().mockResolvedValue([]),
  },
}))

const lead: Lead = {
  id: 'lead-1',
  title: 'Enterprise deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  status: 'Open',
  stageId: 'stage-1',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  estimatedValue: 1000,
  probability: 40,
}

const stages: Stage[] = [
  { id: 'stage-1', name: 'Nouveau', order: 1, organizationId: 'org-1' },
  { id: 'won', name: 'Gagné', order: 2, organizationId: 'org-1', isWonStage: true },
]

describe('KanbanBoard', () => {
  it('renders leads in their stage columns', async () => {
    render(<KanbanBoard leads={[lead]} stages={stages} />)
    expect(await screen.findByText('Enterprise deal')).toBeInTheDocument()
    expect(screen.getByText('Nouveau')).toBeInTheDocument()
  })

  it('says whether the page receives live updates', () => {
    jest.useFakeTimers()
    try {
      const { rerender } = render(<KanbanBoard leads={[lead]} stages={stages} isConnected />)
      expect(screen.getByText('Temps réel')).toBeInTheDocument()

      rerender(<KanbanBoard leads={[lead]} stages={stages} />)
      act(() => { jest.advanceTimersByTime(5000) })
      expect(screen.queryByText('Temps réel')).not.toBeInTheDocument()
      expect(screen.getByText('Hors ligne')).toBeInTheDocument()
    } finally {
      jest.useRealTimers()
    }
  })

  it('says what is next with each open lead', () => {
    render(<KanbanBoard
      leads={[
        { ...lead, id: 'late', title: 'Late', nextTaskDueDate: '2024-01-01T15:00:00Z' },
        { ...lead, id: 'none', title: 'Nothing planned' },
        { ...lead, id: 'won', title: 'Sold', status: 'Won', stageId: 'won' },
      ]}
      stages={stages}
    />)
    const card = (title: string) => within(screen.getByRole('button', { name: new RegExp(title) }))
    expect(card('Late').getByTitle('Prochaine tâche')).toHaveClass('text-red-700')
    expect(card('Nothing planned').getByText('À planifier')).toBeInTheDocument()
    expect(card('Sold').queryByText('À planifier')).not.toBeInTheDocument()
  })

  it('shows a sale with its real status when no stage is for won leads', async () => {
    const { container } = render(<KanbanBoard leads={[{ ...lead, status: 'Won', stageId: 'unassigned' }]} stages={[{ id: 'unassigned', name: 'Non assigné', order: 1, organizationId: 'org-1' }]} />)
    expect(await screen.findByText('Enterprise deal')).toBeInTheDocument()
    expect(container.querySelector('svg.h-4.w-4.text-green-500')).toBeInTheDocument() // The mark of a won lead
  })
})

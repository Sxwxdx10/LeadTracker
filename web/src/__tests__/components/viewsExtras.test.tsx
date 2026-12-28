import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, requireItem, within } from '@/__tests__/utils/test-utils'
import { TimelineView } from '@/components/views/TimelineView'
import { ViewSelector, ViewSwitcher } from '@/components/views/ViewSelector'
import { CalendarView } from '@/components/views/CalendarView'
import { MondayTableView } from '@/components/views/MondayTableView'
import { Lead } from '@/types/lead'

const today = new Date()
const todayIso = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())).toISOString()

const lead: Lead = {
  id: 'lead-1',
  title: 'Enterprise deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phoneNumber: '555-0100',
  company: 'Acme',
  estimatedValue: 25000,
  probability: 70,
  expectedCloseDate: todayIso,
  notes: 'Call after demo',
  source: 'Website',
  status: 'Open',
  stageId: 's1',
  stageName: 'Nouveau',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
}

const leadWithoutDate: Lead = (() => {
  const { expectedCloseDate: _expectedCloseDate, ...leadWithoutCloseDate } = lead
  return {
    ...leadWithoutCloseDate,
    id: 'lead-2',
    title: 'No close date',
  }
})()

const secondLead: Lead = {
  ...lead,
  id: 'lead-3',
  title: 'Startup deal',
  company: 'Navy',
  status: 'Qualified',
  stageId: 's2',
  stageName: 'Qualifié',
  estimatedValue: 8000,
}

describe('TimelineView', () => {
  it('shows an empty state when no lead has a close date', () => {
    render(<TimelineView leads={[leadWithoutDate]} />)
    expect(screen.getByText('Aucun lead avec date de clôture')).toBeInTheDocument()
    expect(screen.getByText('Ajoutez des dates de clôture aux leads pour les voir ici')).toBeInTheDocument()
  })

  it('groups the leads by month with their total, and puts first the ones whose date has passed', async () => {
    const user = userEvent.setup()
    const onLeadClick = jest.fn()
    const at = (id: string, title: string, expectedCloseDate: string, status: Lead['status'] = 'Open') => ({ ...lead, id, title, expectedCloseDate, status })
    const late = at('a', 'Late deal', '2024-05-31T00:00:00Z')
    render(
      <TimelineView
        leads={[at('b', 'Second', '2099-03-31T00:00:00Z'), at('c', 'First', '2099-03-01T00:00:00Z'), at('d', 'Won deal', '2024-02-01T00:00:00Z', 'Won'), late]}
        onLeadClick={onLeadClick}
      />
    )
    const plain = (element: HTMLElement) => element.textContent?.replace(/\s/g, ' ')
    expect(screen.getAllByRole('heading').map(plain)).toEqual(['Date dépassée25 000 $', 'février 202425 000 $', 'mars 209950 000 $'])
    expect(within(screen.getByRole('region', { name: 'mars 2099' })).getAllByRole('button').map(plain)).toEqual([
      expect.stringContaining('1 mars'), expect.stringContaining('31 mars'),
    ])
    await user.click(screen.getByRole('button', { name: /Late deal/ }))
    expect(onLeadClick).toHaveBeenCalledWith(late)
  })
})

describe('ViewSelector', () => {
  it('renders named views and reports changes', async () => {
    const user = userEvent.setup()
    const onViewChange = jest.fn()
    render(<ViewSelector currentView="kanban" onViewChange={onViewChange} />)
    expect(screen.getByRole('button', { name: 'Basculer vers la vue Kanban' })).toBeInTheDocument()
    expect(screen.getByText('Tableau')).toBeInTheDocument()
    expect(screen.getByText('Échéances')).toBeInTheDocument()
    expect(screen.getByText('Calendrier')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Basculer vers la vue Tableau' }))
    expect(onViewChange).toHaveBeenCalledWith('table')
  })

  it('renders the icon-only switcher', async () => {
    const user = userEvent.setup()
    const onViewChange = jest.fn()
    render(<ViewSwitcher currentView="table" onViewChange={onViewChange} />)
    await user.click(screen.getByRole('button', { name: 'Basculer vers la vue Calendrier' }))
    expect(onViewChange).toHaveBeenCalledWith('calendar')
  })
})

describe('CalendarView', () => {
  it('shows the current month and a lead on its close date', async () => {
    const user = userEvent.setup()
    const onLeadClick = jest.fn()
    render(<CalendarView leads={[lead]} onLeadClick={onLeadClick} />)
    expect(screen.getByText('Mois')).toBeInTheDocument()
    expect(screen.getByText('Dim')).toBeInTheDocument()
    expect(screen.getByTitle('Enterprise deal')).toBeInTheDocument()
    await user.click(screen.getByTitle('Enterprise deal'))
    expect(onLeadClick).toHaveBeenCalledWith(lead)
  })

  it('switches to week and day views and navigates dates', async () => {
    const user = userEvent.setup()
    const onLeadClick = jest.fn()
    render(<CalendarView leads={[lead, secondLead]} onLeadClick={onLeadClick} />)
    await user.click(screen.getByRole('button', { name: 'Semaine' }))
    expect(screen.getAllByText('Enterprise deal').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Acme').length).toBeGreaterThan(0)
    await user.click(requireItem(screen.getAllByTitle('Enterprise deal'), 0))
    expect(onLeadClick).toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Jour' }))
    expect(screen.getAllByText('Entreprise:').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Courriel:').length).toBeGreaterThan(0)
    expect(screen.getAllByText('ada@example.com').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Call after demo').length).toBeGreaterThan(0)
    await user.click(requireItem(screen.getAllByText('Enterprise deal'), 0))
    expect(onLeadClick).toHaveBeenCalledWith(lead)

    await user.click(screen.getByRole('button', { name: 'Date précédente' }))
    await user.click(screen.getByRole('button', { name: 'Date suivante' }))
    await user.click(screen.getByRole('button', { name: "Aujourd'hui" }))
  })

  it('shows the exact value of a lead, and no figure for one that has none', async () => {
    const user = userEvent.setup()
    // The API answers null for a value or a probability that was never entered
    const unknown = { ...lead, id: 'lead-4', estimatedValue: null, probability: null } as unknown as Lead
    const { rerender } = render(<CalendarView leads={[{ ...lead, estimatedValue: 1234.56 }]} />)
    await user.click(screen.getByRole('button', { name: 'Jour' }))
    expect(screen.getByText('1 234,56 $')).toBeInTheDocument()

    rerender(<CalendarView leads={[unknown]} />)
    expect(screen.queryByText('Valeur estimée:')).not.toBeInTheDocument()
    expect(screen.queryByText('Probabilité:')).not.toBeInTheDocument()
  })

  it('shows an empty day state when no leads close that day', async () => {
    const user = userEvent.setup()
    render(<CalendarView leads={[leadWithoutDate]} />)
    await user.click(screen.getByRole('button', { name: 'Jour' }))
    expect(screen.getByText('Aucun lead pour ce jour')).toBeInTheDocument()
    expect(screen.getByText("Aucun lead n'a de date de clôture prévue pour cette date")).toBeInTheDocument()
  })
})

describe('MondayTableView', () => {
  it('shows an empty table message', () => {
    render(<MondayTableView leads={[]} />)
    expect(screen.getByText('Aucun lead trouvé')).toBeInTheDocument()
    expect(screen.getByText('0 lead')).toBeInTheDocument()
  })

  it('filters the stages by the words it shows', async () => {
    const user = userEvent.setup()
    render(<MondayTableView leads={[lead, secondLead]} />)

    await user.click(screen.getByRole('button', { name: 'Filtrer par Étape' }))
    await user.type(screen.getByPlaceholderText('Filtrer étape...'), 'nouv')

    expect(await screen.findByText('Enterprise deal')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Startup deal')).not.toBeInTheDocument())
  })

  it('moves a lead to another stage, and shows the whole name of the contact', async () => {
    const user = userEvent.setup()
    const onLeadUpdate = jest.fn().mockResolvedValue(undefined)
    const stages = [{ id: 's1', name: 'Nouveau', order: 1, organizationId: 'org-1' }, { id: 's2', name: 'Qualifié', order: 2, organizationId: 'org-1' }]
    render(<MondayTableView leads={[lead]} stages={stages} onLeadUpdate={onLeadUpdate} />)
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()

    await user.click(screen.getByText('Nouveau'))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Étape' }), 'Qualifié')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(onLeadUpdate).toHaveBeenCalledWith('lead-1', { stageId: 's2' })
  })

  it('renders leads, selects rows, groups, and handles actions', async () => {
    const user = userEvent.setup()
    const onLeadClick = jest.fn()
    const onLeadDelete = jest.fn().mockResolvedValue(undefined)
    render(
      <MondayTableView
        leads={[lead, secondLead]}
        onLeadClick={onLeadClick}
        onLeadDelete={onLeadDelete}
      />
    )
    expect(screen.getByText('Enterprise deal')).toBeInTheDocument()
    expect(screen.getByText('Startup deal')).toBeInTheDocument()
    expect(screen.getByText('2 leads')).toBeInTheDocument()

    await user.selectOptions(screen.getByDisplayValue('Pas de regroupement'), 'stageId')
    expect(screen.queryByText('Enterprise deal')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Nouveau/, expanded: false }))
    expect(screen.getByText('Enterprise deal')).toBeInTheDocument()

    await user.selectOptions(screen.getByDisplayValue('Grouper par Étape'), '')
    await user.click(requireItem(screen.getAllByRole('button', { name: 'Voir' }), 0))
    expect(onLeadClick).toHaveBeenCalled()
    await user.click(requireItem(screen.getAllByRole('button', { name: 'Supprimer' }), 0))
    expect(onLeadDelete).toHaveBeenCalled()
  })

  it('sorts locally and uses pagination when provided', async () => {
    const user = userEvent.setup()
    const onPageChange = jest.fn()
    const onSortChange = jest.fn()
    render(
      <MondayTableView
        leads={[secondLead, lead]}
        totalCount={40}
        currentPage={1}
        totalPages={2}
        onPageChange={onPageChange}
        onSortChange={onSortChange}
        pageSize={25}
      />
    )
    await user.click(screen.getByText('Lead'))
    expect(onSortChange).toHaveBeenCalledWith('title', 'asc')
    expect(screen.getByText(/40/)).toBeInTheDocument()
  })
})

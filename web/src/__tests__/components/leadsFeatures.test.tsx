import type { ReactNode } from 'react'
import { AxiosError, AxiosResponse } from 'axios'
import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen, waitFor, within, requireItem } from '@/__tests__/utils/test-utils'
import { AuthProvider } from '@/contexts/AuthContext'
import { ToastProvider } from '@/components/ui/toast'
import { LeadStats } from '@/components/leads/LeadStats'
import LeadsTable from '@/components/leads/LeadsTable'
import { LeadFiltersPanel } from '@/components/leads/LeadFiltersPanel'
import { ActiveFiltersDisplay } from '@/components/leads/ActiveFiltersDisplay'
import { AdvancedSearch } from '@/components/ui/AdvancedSearch'
import { CreateLeadModal } from '@/components/leads/import/CreateLeadModal'
import { FirstLeads } from '@/components/leads/import/FirstLeads'
import { ManualCreateForm } from '@/components/leads/import/ManualCreateForm'
import { CsvImportForm } from '@/components/leads/import/CsvImportForm'
import { GoogleSheetsImportForm } from '@/components/leads/import/GoogleSheetsImportForm'
import { ScreenshotImportForm } from '@/components/leads/import/ScreenshotImportForm'
import { FilterState } from '@/hooks/useFilterPanel'
import { Lead, LeadTaskToDelete } from '@/types/lead'
import { SavedFilter } from '@/hooks/useSavedFilters'
import { leadsApi } from '@/lib/api'
import type { Task } from '@/types/task'
import { leadImportApi } from '@/lib/leadImportApi'
import { tasksApi } from '@/lib/tasksApi'
import { extractLeadFromImage } from '@/lib/ocrService'

const mockUseLeadStats = jest.fn()
const mockDeleteLead = jest.fn()
const mockPush = jest.fn()
const mockGetTasksByLead = jest.fn()

const taskToDelete = (id: string, title: string): LeadTaskToDelete => ({
  id,
  title,
  status: 'Pending',
  dueDate: '2024-06-01T14:00:00Z',
  assignedUserName: 'Ada Lovelace',
})

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    prefetch: jest.fn(),
    back: jest.fn(),
    refresh: jest.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}))

jest.mock('@/hooks/useLeads', () => ({
  useLeadStats: () => mockUseLeadStats(),
  useStages: () => ({
    data: [{ id: 's1', name: 'New', order: 1, organizationId: 'org-1' }],
  }),
  useDeleteLead: () => ({
    mutateAsync: mockDeleteLead,
    isPending: false,
  }),
}))

jest.mock('@/lib/api', () => ({
  leadsApi: {
    createLead: jest.fn(),
    captureLead: jest.fn(),
    getLeads: jest.fn().mockResolvedValue({ data: [], totalCount: 0 }),
    getLeadStats: jest.fn(),
  },
  stagesApi: {
    getStages: jest.fn().mockResolvedValue([{ id: 's1', name: 'New', order: 1, organizationId: 'org-1' }]),
  },
}))

jest.mock('@/lib/tasksApi', () => ({
  tasksApi: { getTasksByLead: (leadId: string) => mockGetTasksByLead(leadId), uploadAttachment: jest.fn() },
}))

jest.mock('@/lib/usersApi', () => ({
  usersApi: { getSimpleUsers: jest.fn().mockResolvedValue([]) },
}))

jest.mock('@/lib/leadImportApi', () => ({
  leadImportApi: {
    previewCsv: jest.fn(),
    importCsv: jest.fn(),
    previewGoogleSheets: jest.fn(),
    importGoogleSheets: jest.fn(),
  },
}))

jest.mock('@/lib/ocrService', () => {
  const actual = jest.requireActual('@/lib/ocrService') as typeof import('@/lib/ocrService')
  return {
    ...actual,
    extractLeadFromImage: jest.fn(),
  }
})

const emptyFilters: FilterState = {
  searchTerm: '',
  stageIds: [],
  ownerIds: [],
  statuses: [],
  companies: [],
  dateRange: {},
  valueRange: {},
  probabilityRange: {},
}

const lead: Lead = {
  id: 'lead-1',
  title: 'Enterprise deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phoneNumber: '555-0100',
  company: 'Acme',
  jobTitle: 'CTO',
  estimatedValue: 25000,
  probability: 70,
  expectedCloseDate: '2024-06-01T00:00:00Z',
  status: 'Qualified',
  stageId: 's1',
  organizationId: 'org-1',
  createdAt: '2024-01-15T00:00:00Z',
  updatedAt: '2024-01-15T00:00:00Z',
}

const secondLead: Lead = {
  ...lead,
  id: 'lead-2',
  title: 'Startup deal',
  firstName: 'Grace',
  lastName: 'Hopper',
  email: 'grace@example.com',
  company: 'Navy',
  estimatedValue: 5000,
  probability: 20,
  status: 'Open',
  createdAt: '2024-02-01T00:00:00Z',
}

const previewPayload = {
  totalRows: 2,
  validRows: 1,
  duplicateRows: 0,
  previewRows: [
    {
      rowNumber: 1,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      company: 'Acme',
      estimatedValue: 1234.56,
      isValid: true,
      validationErrors: [],
      problems: [],
      isDuplicate: false,
    },
    {
      rowNumber: 2,
      firstName: '',
      lastName: '',
      email: 'bad',
      company: '',
      isValid: false,
      validationErrors: ['Email invalide'],
      problems: [{ code: 'emailInvalid' as const, column: 'Courriel', value: 'bad' }],
      isDuplicate: false,
    },
  ],
  errors: ['Ligne 2 invalide'],
  warnings: [],
  columns: [
    { name: 'Prénom', field: 'firstname' as const, sample: 'Ada' },
    { name: 'Courriel', field: 'email' as const, sample: 'ada@example.com' },
    { name: 'Montant', field: 'estimatedvalue' as const, sample: '1 234,56 $' },
  ],
  dayFirstIsAGuess: false,
  datesDisagree: false,
  pastDates: 0,
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
    </AuthProvider>
  )
}

function getFileInput(): HTMLInputElement {
  const input = document.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Expected a file input')
  }
  return input
}

describe('LeadStats', () => {
  beforeEach(() => {
    mockUseLeadStats.mockReset()
  })

  it('shows skeleton cards while stats are loading', () => {
    mockUseLeadStats.mockReturnValue({ data: undefined, isLoading: true, error: null })
    const { container } = render(<LeadStats />)
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
    expect(screen.queryByText('Total Leads')).not.toBeInTheDocument()
  })

  it('renders nothing when stats fail to load', () => {
    mockUseLeadStats.mockReturnValue({ data: undefined, isLoading: false, error: new Error('fail') })
    const { container } = render(<LeadStats />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders formatted lead statistics', () => {
    mockUseLeadStats.mockReturnValue({
      data: {
        totalLeads: 12,
        qualifiedLeads: 4,
        totalValue: 150000,
        conversionRate: 33.333,
      },
      isLoading: false,
      error: null,
    })
    render(<LeadStats />)
    expect(screen.getByText('Total Leads')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('Leads Qualifiés')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('Valeur Totale')).toBeInTheDocument()
    expect(screen.getByText('150 000 $')).toBeInTheDocument()
    expect(screen.getByText('Taux de Conversion')).toBeInTheDocument()
    expect(screen.getByText('33.3%')).toBeInTheDocument()
  })
})

describe('LeadsTable', () => {
  beforeEach(() => {
    mockPush.mockReset()
    mockDeleteLead.mockReset()
    mockGetTasksByLead.mockReset()
    mockDeleteLead.mockResolvedValue(undefined)
  })

  it('shows an empty state and navigates to create a lead', async () => {
    const user = userEvent.setup()
    render(
      <Providers>
        <LeadsTable leads={[]} totalCount={0} />
      </Providers>
    )
    expect(screen.getByText('Aucun lead trouvé')).toBeInTheDocument()
    expect(screen.getByText('Commencez par créer un nouveau lead.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Créer un lead' }))
    expect(mockPush).toHaveBeenCalledWith('/leads/new')
  })

  it('shows a search empty state when leads are missing but a total exists', () => {
    render(
      <Providers>
        <LeadsTable />
      </Providers>
    )
    expect(screen.getByText('Aucun lead trouvé')).toBeInTheDocument()
    expect(screen.getByText('Aucun résultat ne correspond à vos critères de recherche.')).toBeInTheDocument()
  })

  it('renders lead rows and navigates to view and edit', async () => {
    const user = userEvent.setup()
    render(
      <Providers>
        <LeadsTable leads={[lead]} totalCount={1} />
      </Providers>
    )
    expect(screen.getByText('Enterprise deal')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('555-0100')).toBeInTheDocument()
    expect(screen.getByText('Acme')).toBeInTheDocument()
    expect(screen.getByText('CTO')).toBeInTheDocument()
    expect(screen.getByText('25 000,00 $')).toBeInTheDocument()
    expect(screen.getByText('70%')).toBeInTheDocument()
    expect(screen.getByText('Qualifié')).toBeInTheDocument()
    expect(screen.getByText('1 lead')).toBeInTheDocument()

    const row = screen.getByText('Enterprise deal').closest('tr')
    if (!row) {
      throw new Error('Expected a table row')
    }
    const actionButtons = within(row).getAllByRole('button')
    await user.click(requireItem(actionButtons, 0))
    expect(mockPush).toHaveBeenCalledWith('/leads/lead-1')
    await user.click(requireItem(actionButtons, 1))
    expect(mockPush).toHaveBeenCalledWith('/leads/lead-1/edit')
  })

  it('sorts leads when a column header is clicked', async () => {
    const user = userEvent.setup()
    const onParamsChange = jest.fn()
    render(
      <Providers>
        <LeadsTable leads={[lead, secondLead]} totalCount={2} onParamsChange={onParamsChange} />
      </Providers>
    )
    await user.click(screen.getByRole('button', { name: 'Lead' }))
    expect(onParamsChange).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'title', sortDirection: 'asc' }))
    const titles = screen.getAllByText(/deal$/).map((node) => node.textContent)
    expect(titles[0]).toBe('Enterprise deal')
    await user.click(screen.getByRole('button', { name: 'Lead' }))
    expect(onParamsChange).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'title', sortDirection: 'desc' }))
  })

  const openDeleteDialog = async () => {
    const user = userEvent.setup()
    render(
      <Providers>
        <LeadsTable leads={[lead]} totalCount={1} />
      </Providers>
    )
    const row = screen.getByText('Enterprise deal').closest('tr')
    if (!row) {
      throw new Error('Expected a table row')
    }
    await user.click(requireItem(within(row).getAllByRole('button'), 2))
    return { user, dialog: within(await screen.findByRole('dialog')) }
  }

  it('deletes a lead without tasks after one confirmation and reports failures', async () => {
    mockGetTasksByLead.mockResolvedValue([])
    const { user, dialog } = await openDeleteDialog()
    const confirm = await dialog.findByRole('button', { name: 'Supprimer définitivement' })
    expect(mockDeleteLead).not.toHaveBeenCalled()

    mockDeleteLead.mockRejectedValueOnce(new Error('nope'))
    await user.click(confirm)
    expect(await dialog.findByText('Impossible de supprimer le lead. Veuillez réessayer.')).toBeInTheDocument()

    await user.click(confirm)
    expect(await screen.findByText('Lead supprimé')).toBeInTheDocument()
    expect(mockDeleteLead).toHaveBeenLastCalledWith({ id: 'lead-1' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows every task and asks twice before deleting a lead that has tasks', async () => {
    mockGetTasksByLead.mockResolvedValue([taskToDelete('task-1', 'Call Ada'), taskToDelete('task-2', 'Send quote')])
    const { user, dialog } = await openDeleteDialog()

    expect(await dialog.findByText(/supprimera aussi 2 tâches/)).toBeInTheDocument()
    expect(dialog.getByText('Call Ada')).toBeInTheDocument()
    expect(dialog.getByText('Send quote')).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Supprimer définitivement' })).not.toBeInTheDocument()

    await user.click(dialog.getByRole('button', { name: 'Continuer' }))
    expect(dialog.getByText(/Dernière confirmation/)).toBeInTheDocument()
    expect(mockDeleteLead).not.toHaveBeenCalled()

    await user.click(dialog.getByRole('button', { name: 'Supprimer définitivement' }))
    expect(mockDeleteLead).toHaveBeenCalledWith({
      id: 'lead-1',
      confirmation: { confirmedTaskIds: ['task-1', 'task-2'], confirmedTwice: true },
    })
  })

  it('starts over when a task was added since the list was shown', async () => {
    mockGetTasksByLead.mockResolvedValue([])
    const { user, dialog } = await openDeleteDialog()
    mockDeleteLead.mockRejectedValueOnce(
      new AxiosError('Conflict', '409', undefined, undefined, {
        status: 409,
        data: { tasks: [taskToDelete('task-3', 'Brand new')] },
      } as AxiosResponse)
    )

    await user.click(await dialog.findByRole('button', { name: 'Supprimer définitivement' }))

    expect(await dialog.findByText('Brand new')).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Continuer' })).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Supprimer définitivement' })).not.toBeInTheDocument()
  })

  it('does not offer to delete when the tasks cannot be checked, until they are', async () => {
    mockGetTasksByLead.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
    const { user, dialog } = await openDeleteDialog()

    expect(await dialog.findByRole('alert')).toHaveTextContent('Impossible de vérifier les tâches')
    expect(dialog.queryByRole('button', { name: 'Supprimer définitivement' })).not.toBeInTheDocument()

    await user.click(dialog.getByRole('button', { name: 'Réessayer' }))
    expect(await dialog.findByRole('button', { name: 'Supprimer définitivement' })).toBeInTheDocument()
  })

  it('does not delete when a confirmation is cancelled', async () => {
    mockGetTasksByLead.mockResolvedValue([taskToDelete('task-1', 'Call Ada')])
    const { user, dialog } = await openDeleteDialog()
    await user.click(await dialog.findByRole('button', { name: 'Continuer' }))

    await user.click(dialog.getByRole('button', { name: 'Annuler' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockDeleteLead).not.toHaveBeenCalled()
  })
})

describe('LeadFiltersPanel', () => {
  it('renders nothing when closed', () => {
    render(
      <LeadFiltersPanel
        isOpen={false}
        onClose={jest.fn()}
        filters={emptyFilters}
        onFiltersChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
      />
    )
    expect(screen.queryByText('Filtres avancés')).not.toBeInTheDocument()
  })

  it('applies, resets, and closes the open panel', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()
    const onApply = jest.fn()
    const onReset = jest.fn()
    const onFiltersChange = jest.fn()
    render(
      <LeadFiltersPanel
        isOpen
        onClose={onClose}
        filters={emptyFilters}
        onFiltersChange={onFiltersChange}
        onApply={onApply}
        onReset={onReset}
        leads={[lead]}
        stages={[{ id: 's1', name: 'New', order: 1, organizationId: 'org-1' }]}
      />
    )
    expect(screen.getAllByRole('heading', { name: 'Filtres avancés' }).length).toBeGreaterThan(0)
    expect(screen.getByText('Affinez votre recherche')).toBeInTheDocument()
    await user.click(screen.getByText('Qualifiés'))
    expect(onFiltersChange).toHaveBeenCalledWith(expect.objectContaining({ statuses: ['Qualified'] }))
    await user.click(screen.getByRole('button', { name: 'Appliquer' }))
    expect(onApply).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Réinitialiser' }))
    expect(onReset).toHaveBeenCalled()
  })

  it('filters the leads of the signed-in user, and those with a high value and probability', async () => {
    const user = userEvent.setup()
    const onFiltersChange = jest.fn()
    render(
      <LeadFiltersPanel
        isOpen
        onClose={jest.fn()}
        filters={emptyFilters}
        onFiltersChange={onFiltersChange}
        onApply={jest.fn()}
        onReset={jest.fn()}
        currentUserId="user-1"
      />
    )
    await user.click(screen.getByText('Mes leads'))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ ...emptyFilters, ownerIds: ['user-1'] })
    await user.click(screen.getByText('Fort potentiel'))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ ...emptyFilters, valueRange: { min: 50000 }, probabilityRange: { min: 75 } })
  })

  it('loads a saved filter and saves a new one', async () => {
    const user = userEvent.setup()
    const saved: SavedFilter = {
      id: 'sf-1',
      name: 'Hot leads',
      isFavorite: true,
      usageCount: 2,
      filters: emptyFilters,
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
    }
    const onLoadSavedFilter = jest.fn()
    const onSaveFilter = jest.fn()
    render(
      <LeadFiltersPanel
        isOpen
        onClose={jest.fn()}
        filters={{ ...emptyFilters, statuses: ['Qualified'] }}
        onFiltersChange={jest.fn()}
        onApply={jest.fn()}
        onReset={jest.fn()}
        savedFilters={[saved]}
        onLoadSavedFilter={onLoadSavedFilter}
        onSaveFilter={onSaveFilter}
      />
    )
    expect(screen.getByText('Filtres sauvegardés')).toBeInTheDocument()
    await user.click(screen.getByText('Hot leads'))
    expect(onLoadSavedFilter).toHaveBeenCalledWith(saved)
    await user.click(screen.getByRole('button', { name: 'Sauvegarder' }))
    expect(screen.getByText('Sauvegarder le filtre')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Nom du filtre...'), 'Mes qualifiés')
    await user.click(screen.getByLabelText('Définir comme favori'))
    const saveButtons = screen.getAllByRole('button', { name: 'Sauvegarder' })
    await user.click(requireItem(saveButtons, saveButtons.length - 1))
    expect(onSaveFilter).toHaveBeenCalledWith('Mes qualifiés', true)
  })
})

describe('ActiveFiltersDisplay', () => {
  it('renders nothing when no filters are active', () => {
    const { container } = render(
      <ActiveFiltersDisplay filters={emptyFilters} onRemoveFilter={jest.fn()} onClearAll={jest.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows active filters, result count, remove, and clear all', async () => {
    const user = userEvent.setup()
    const onRemoveFilter = jest.fn()
    const onClearAll = jest.fn()
    render(
      <ActiveFiltersDisplay
        filters={{
          ...emptyFilters,
          searchTerm: 'acme',
          statuses: ['Open', 'Qualified'],
          dateRange: { from: '2024-01-01', to: '2024-01-31' },
          valueRange: { min: 1000, max: 5000 },
          probabilityRange: { min: 10, max: 80 },
        }}
        onRemoveFilter={onRemoveFilter}
        onClearAll={onClearAll}
        resultsCount={3}
      />
    )
    expect(screen.getByText('Filtres actifs')).toBeInTheDocument()
    expect(screen.getByText('(3 résultats)')).toBeInTheDocument()
    expect(screen.getByText('Recherche')).toBeInTheDocument()
    expect(screen.getByText('Statuts')).toBeInTheDocument()
    expect(screen.getByText('Période')).toBeInTheDocument()
    expect(screen.getByText('Valeur')).toBeInTheDocument()
    expect(screen.getByText('Probabilité')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Supprimer le filtre Recherche' }))
    expect(onRemoveFilter).toHaveBeenCalledWith('searchTerm')
    await user.click(screen.getByRole('button', { name: /Effacer tout/ }))
    expect(onClearAll).toHaveBeenCalled()
  })
})

describe('AdvancedSearch', () => {
  it('renders the search placeholder copy', () => {
    render(<AdvancedSearch />)
    expect(screen.getByRole('heading', { name: 'TEST COMPOSANT RECHERCHE' })).toBeInTheDocument()
    expect(screen.getByText('Si vous voyez ceci, le composant fonctionne !')).toBeInTheDocument()
  })
})

describe('CreateLeadModal', () => {
  it('does not show content when closed', () => {
    render(
      <Providers>
        <CreateLeadModal isOpen={false} onClose={jest.fn()} />
      </Providers>
    )
    expect(screen.queryByText('Créer des leads')).not.toBeInTheDocument()
  })

  it('opens and switches between creation methods', async () => {
    const user = userEvent.setup()
    render(
      <Providers>
        <CreateLeadModal isOpen onClose={jest.fn()} />
      </Providers>
    )
    expect(await screen.findByText('Créer des leads')).toBeInTheDocument()
    expect(screen.getByText('Choisissez la méthode de création qui vous convient')).toBeInTheDocument()
    expect(screen.getByLabelText(/Prénom/)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Excel ou CSV/ }))
    expect(screen.getByText('Glissez-déposez un fichier Excel ou CSV ici')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Google Sheets/ }))
    expect(screen.getByLabelText(/URL de la feuille Google Sheets/)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Photo/ }))
    expect(screen.getByText('Glissez-déposez une image ici')).toBeInTheDocument()
  })
})

describe('FirstLeads', () => {
  it('opens the way to add leads that was chosen', async () => {
    const user = userEvent.setup()
    const onChoose = jest.fn()
    render(<FirstLeads onChoose={onChoose} />)
    await user.click(screen.getByRole('button', { name: /Importer une liste/ }))
    expect(onChoose).toHaveBeenCalledWith('csv')
    await user.click(screen.getByRole('button', { name: /Coller un courriel/ }))
    expect(onChoose).toHaveBeenLastCalledWith('email')
  })

  it('is followed by the window on that tab, each time it opens', async () => {
    const modal = (isOpen: boolean, firstTab?: 'csv') => (
      <Providers>
        <CreateLeadModal isOpen={isOpen} {...(firstTab && { firstTab })} onClose={jest.fn()} />
      </Providers>
    )
    const { rerender } = render(modal(true, 'csv'))
    expect(await screen.findByLabelText('Ou collez votre liste')).toBeInTheDocument()
    rerender(modal(false))
    rerender(modal(true))
    expect(await screen.findByLabelText('Prénom')).toBeInTheDocument()
  })
})

describe('ManualCreateForm', () => {
  afterEach(() => {
    jest.mocked(leadsApi.captureLead).mockReset()
    jest.mocked(leadsApi.createLead).mockReset()
  })

  const show = () => {
    const onSuccess = jest.fn()
    const onCancel = jest.fn()
    render(
      <Providers>
        <ManualCreateForm onSuccess={onSuccess} onCancel={onCancel} />
      </Providers>
    )
    return { onSuccess, onCancel, user: userEvent.setup(), save: () => screen.getByRole('button', { name: 'Créer le lead' }) }
  }

  it('says what is missing or wrong, only once the user tries to save', async () => {
    const { onCancel, user, save } = show()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(save())
    expect(screen.getByRole('alert')).toHaveTextContent('Aucun nom ni entreprise')

    await user.type(screen.getByLabelText('Prénom'), 'Ada')
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Téléphone'), '555-1234')
    await user.click(screen.getByRole('button', { name: 'Plus de détails' }))
    await user.type(screen.getByLabelText(/Probabilité/), '150')
    await user.click(save())
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringMatching(/email invalide/i),
      expect.stringContaining('Numéro de téléphone invalide'),
      expect.stringMatching(/probabilité/i),
    ])
    expect(leadsApi.captureLead).not.toHaveBeenCalled()
    expect(leadsApi.createLead).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('saves a first name and a phone number, with a reminder to follow up', async () => {
    const { onSuccess, user, save } = show()
    jest.mocked(leadsApi.captureLead).mockResolvedValue({ lead, nextStep: {} as Task })
    await user.type(screen.getByLabelText('Prénom'), 'Ada')
    await user.type(screen.getByLabelText('Téléphone'), '(514) 555-1234')
    fireEvent.change(screen.getByLabelText('Date de la relance'), { target: { value: '2030-05-06' } })
    await user.click(save())

    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(leadsApi.captureLead).toHaveBeenCalledWith({
      lead: { firstName: 'Ada', phoneNumber: '+15145551234', title: 'Ada', stageId: 's1' },
      nextStep: { title: 'Relancer Ada', type: 'Call', dueDate: new Date('2030-05-06T23:59:59.999').toISOString() },
    })
  })

  it('saves the lead alone when no reminder is wanted', async () => {
    const { onSuccess, user, save } = show()
    jest.mocked(leadsApi.createLead).mockResolvedValue(lead)
    await user.type(screen.getByLabelText('Société'), 'Acme')
    await user.click(screen.getByRole('button', { name: 'Plus de détails' }))
    await user.type(screen.getByLabelText(/Valeur estimée/), '1200.5')
    await user.click(screen.getByRole('checkbox', { name: /Me rappeler/ }))
    await user.click(save())

    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(leadsApi.createLead).toHaveBeenCalledWith({ company: 'Acme', title: 'Acme', stageId: 's1', estimatedValue: 1200.5 })
    expect(leadsApi.captureLead).not.toHaveBeenCalled()
  })
})

describe('CsvImportForm', () => {
  beforeEach(() => {
    jest.mocked(leadImportApi.previewCsv).mockReset()
    jest.mocked(leadImportApi.importCsv).mockReset()
  })

  it('shows upload instructions and cancels', async () => {
    const user = userEvent.setup()
    const onCancel = jest.fn()
    render(
      <Providers>
        <CsvImportForm onSuccess={jest.fn()} onCancel={onCancel} />
      </Providers>
    )
    expect(screen.getByText('Glissez-déposez un fichier Excel ou CSV ici')).toBeInTheDocument()
    expect(screen.getByText(/Format attendu/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('previews a CSV, shows errors, and imports valid rows', async () => {
    const user = userEvent.setup()
    const onSuccess = jest.fn()
    jest.mocked(leadImportApi.previewCsv).mockResolvedValue(previewPayload)
    jest.mocked(leadImportApi.importCsv).mockResolvedValue({
      importId: 'imp-1',
      totalProcessed: 1,
      successCount: 1,
      errorCount: 0,
      duplicateCount: 1,
      skippedCount: 0,
      nextStepCount: 0,
      errors: [],
      createdLeadIds: ['lead-1'],
      importedAt: '2024-01-01T00:00:00Z',
    })
    render(
      <Providers>
        <CsvImportForm onSuccess={onSuccess} onCancel={jest.fn()} />
      </Providers>
    )
    const file = new File(['firstName,lastName,email\nAda,Lovelace,ada@example.com'], 'leads.csv', { type: 'text/csv' })
    await user.upload(getFileInput(), file)
    expect(await screen.findByText('Lignes totales')).toBeInTheDocument()
    // The server finds the columns and the separator, for the preview and for the import.
    const foundByServer = { columnMapping: {}, skipFirstRow: true, skipDuplicates: true }
    expect(leadImportApi.previewCsv).toHaveBeenCalledWith(file, foundByServer)
    expect(screen.getByRole('columnheader', { name: 'Valeur' })).toBeInTheDocument()
    expect(screen.getByText(/^1\s234,56$/)).toBeInTheDocument()
    expect(screen.getByText('Leads à créer').nextElementSibling).toHaveTextContent('1')
    expect(screen.getByText('Lignes ignorées').nextElementSibling).toHaveTextContent('1')
    expect(screen.getByRole('row', { name: /Ada/ })).toHaveTextContent('À créer')
    expect(screen.getByRole('row', { name: /^2 / })).toHaveTextContent("IgnoréeCourriel : « bad » n'est pas une adresse courriel")
    await user.click(screen.getByRole('button', { name: 'Importer 1 lead' }))
    await waitFor(() => {
      expect(leadImportApi.importCsv).toHaveBeenCalledWith(file, foundByServer)
    })
    expect(onSuccess).toHaveBeenCalled()
    expect(await screen.findByText('Import réussi')).toBeInTheDocument()
    expect(screen.getByText('1 lead créé, 0 prochaine étape créée, 1 doublon ignoré')).toBeInTheDocument()
  })

  it('reads a list pasted from a spreadsheet', async () => {
    const user = userEvent.setup()
    jest.mocked(leadImportApi.previewCsv).mockResolvedValue(previewPayload)
    render(
      <Providers>
        <CsvImportForm onSuccess={jest.fn()} onCancel={jest.fn()} />
      </Providers>
    )
    expect(screen.getByRole('button', { name: 'Lire la liste' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Ou collez votre liste'), { target: { value: 'Ada Lovelace\t514 555-1234' } })
    await user.click(screen.getByRole('button', { name: 'Lire la liste' }))

    expect(await screen.findByText('Lignes totales')).toBeInTheDocument()
    const [list] = jest.mocked(leadImportApi.previewCsv).mock.calls[0]!
    expect(list.name).toBe('liste-collee.txt')
    expect(list.size).toBe('Ada Lovelace\t514 555-1234'.length)
  })

  it('says which files can be read when another one is dropped', async () => {
    render(
      <Providers>
        <CsvImportForm onSuccess={jest.fn()} onCancel={jest.fn()} />
      </Providers>
    )
    fireEvent.change(getFileInput(), { target: { files: [new File(['%PDF'], 'leads.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByText(/Choisissez un seul fichier Excel/)).toBeInTheDocument()
    expect(leadImportApi.previewCsv).not.toHaveBeenCalled()
  })

  it('shows a toast when CSV preview fails', async () => {
    const user = userEvent.setup()
    jest.mocked(leadImportApi.previewCsv).mockRejectedValue(new Error('bad csv'))
    render(
      <Providers>
        <CsvImportForm onSuccess={jest.fn()} onCancel={jest.fn()} />
      </Providers>
    )
    const file = new File(['firstName,email\nAda,ada@example.com'], 'leads.csv', { type: 'text/csv' })
    await user.upload(getFileInput(), file)
    expect(await screen.findByText('bad csv')).toBeInTheDocument()
  })
})

describe('GoogleSheetsImportForm', () => {
  beforeEach(() => {
    jest.mocked(leadImportApi.previewGoogleSheets).mockReset()
    jest.mocked(leadImportApi.importGoogleSheets).mockReset()
  })

  it('validates the sheet URL and cancels', async () => {
    const user = userEvent.setup()
    const onCancel = jest.fn()
    render(
      <Providers>
        <GoogleSheetsImportForm onSuccess={jest.fn()} onCancel={onCancel} />
      </Providers>
    )
    expect(screen.getByText("Comment obtenir l'URL ?")).toBeInTheDocument()
    await user.type(screen.getByLabelText(/URL de la feuille Google Sheets/), 'https://example.com')
    await user.click(screen.getByRole('button', { name: 'Prévisualiser' }))
    expect(screen.getByText('URL Google Sheets invalide')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('previews a valid sheet and imports rows', async () => {
    const user = userEvent.setup()
    const onSuccess = jest.fn()
    jest.mocked(leadImportApi.previewGoogleSheets).mockResolvedValue({
      ...previewPayload,
      validRows: 3,
      duplicateRows: 1,
      errors: [],
      warnings: [],
      previewRows: previewPayload.previewRows.map((row) => ({ ...row, isValid: true, validationErrors: [], problems: [] })),
    })
    jest.mocked(leadImportApi.importGoogleSheets).mockResolvedValue({
      importId: 'imp-2',
      totalProcessed: 2,
      successCount: 2,
      errorCount: 0,
      duplicateCount: 0,
      skippedCount: 0,
      nextStepCount: 0,
      errors: [],
      createdLeadIds: ['lead-1', 'lead-2'],
      importedAt: '2024-01-01T00:00:00Z',
    })
    render(
      <Providers>
        <GoogleSheetsImportForm onSuccess={onSuccess} onCancel={jest.fn()} />
      </Providers>
    )
    await user.type(
      screen.getByLabelText(/URL de la feuille Google Sheets/),
      'https://docs.google.com/spreadsheets/d/abc123/edit'
    )
    await user.click(screen.getByRole('button', { name: 'Prévisualiser' }))
    expect(await screen.findByText('Lignes totales')).toBeInTheDocument()
    const sheetUrl = 'https://docs.google.com/spreadsheets/d/abc123/edit'
    const foundByServer = { sheetUrl, columnMapping: {}, skipFirstRow: true, skipDuplicates: true }
    expect(leadImportApi.previewGoogleSheets).toHaveBeenCalledWith(sheetUrl, foundByServer)
    expect(screen.getByText(/^1\s234,56$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Importer 2 leads' }))
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalled()
    })
    expect(leadImportApi.importGoogleSheets).toHaveBeenCalledWith(sheetUrl, foundByServer)
  })
})

describe('ScreenshotImportForm', () => {
  beforeEach(() => {
    jest.mocked(extractLeadFromImage).mockReset()
    jest.mocked(leadsApi.createLead).mockReset()
    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: jest.fn(() => 'blob:preview'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', { writable: true, value: jest.fn() })
  })

  it('shows upload guidance and cancels', async () => {
    const user = userEvent.setup()
    const onCancel = jest.fn()
    render(
      <Providers>
        <ScreenshotImportForm onSuccess={jest.fn()} onCancel={onCancel} />
      </Providers>
    )
    expect(screen.getByText('Glissez-déposez une image ici')).toBeInTheDocument()
    expect(screen.getByText('Comment ça marche ?')).toBeInTheDocument()
    expect(screen.getByText(/Recommandations/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('shows what was read from the image, and saves it only once confirmed', async () => {
    const user = userEvent.setup()
    const onSuccess = jest.fn()
    jest.mocked(extractLeadFromImage).mockResolvedValue({
      lead: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        phoneNumber: '+15143883819',
        company: 'Acme',
        jobTitle: 'CTO',
        website: 'https://acme.example',
      },
      text: 'Ada Lovelace ada@example.com',
      confidence: 0.9,
    })
    jest.mocked(leadsApi.captureLead).mockResolvedValue({ lead, nextStep: {} as Task })
    render(
      <Providers>
        <ScreenshotImportForm onSuccess={onSuccess} onCancel={jest.fn()} />
      </Providers>
    )
    const file = new File(['image'], 'card.png', { type: 'image/png' })
    await user.upload(getFileInput(), file)
    expect(await screen.findByText('Données extraites - Vérifiez et corrigez si nécessaire')).toBeInTheDocument()
    expect(screen.getByText('Qualité de la lecture : 90 %')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ada')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Ada Lovelace ada@example.com')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Prénom'))
    await user.type(screen.getByLabelText('Prénom'), 'Augusta')
    expect(leadsApi.captureLead).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Confirmer et enregistrer' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(leadsApi.captureLead).toHaveBeenCalledWith(expect.objectContaining({
      lead: expect.objectContaining({ firstName: 'Augusta', lastName: 'Lovelace', source: 'Screenshot OCR', stageId: 's1' }),
    }))
    expect(leadsApi.createLead).not.toHaveBeenCalled()
  })

  it('keeps the image that is on the screen, and stays open until it is sent', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()
    const reading = { lead: { company: 'Acme' }, text: 'Acme', confidence: 0.9 }
    jest.mocked(extractLeadFromImage).mockResolvedValue(reading)
    jest.mocked(leadsApi.captureLead).mockResolvedValue({ lead, nextStep: {} as Task })
    let sent: (value: never) => void = () => undefined
    jest.mocked(tasksApi.uploadAttachment).mockReturnValue(new Promise((resolve) => { sent = resolve }))
    const png = (name: string) => new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47])], name, { type: 'image/png' })
    render(
      <Providers>
        <CreateLeadModal isOpen onClose={onClose} />
      </Providers>
    )
    await user.click(screen.getByRole('tab', { name: 'Photo' }))
    await user.upload(getFileInput(), png('first.png'))
    await user.click(await screen.findByRole('button', { name: 'Autre image' }))
    await user.upload(getFileInput(), png('second.png'))
    await user.click(await screen.findByRole('button', { name: 'Confirmer et enregistrer' }))

    await waitFor(() => expect(tasksApi.uploadAttachment).toHaveBeenCalledTimes(1))
    expect(jest.mocked(tasksApi.uploadAttachment).mock.calls[0]![0]).toMatchObject({ leadId: 'lead-1', file: { name: 'second.png' } })
    await user.click(screen.getByRole('tab', { name: 'Excel ou CSV' }))
    expect(screen.getByRole('button', { name: 'Confirmer et enregistrer' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    sent({} as never)
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it.each([
    ['the read fails', () => Promise.reject(new Error('ocr failed')), "L'image n'a pas pu être lue"],
    ['nothing is found', () => Promise.resolve({ lead: {}, text: '', confidence: 0 }), 'Aucune coordonnée trouvée'],
  ])('keeps the image and lets the user fill the fields when %s', async (_when, read, warning) => {
    const user = userEvent.setup()
    jest.spyOn(console, 'error').mockImplementation()
    jest.mocked(extractLeadFromImage).mockImplementation(read)
    jest.mocked(leadsApi.captureLead).mockResolvedValue({ lead, nextStep: {} as Task })
    const onSuccess = jest.fn()
    render(
      <Providers>
        <ScreenshotImportForm onSuccess={onSuccess} onCancel={jest.fn()} />
      </Providers>
    )
    await user.upload(getFileInput(), new File(['image'], 'card.png', { type: 'image/png' }))

    expect(await screen.findByText(new RegExp(warning))).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Preview' })).toHaveAttribute('src', 'blob:preview')
    expect(screen.getByRole('button', { name: 'Confirmer et enregistrer' })).toBeDisabled()
    await user.type(screen.getByLabelText('Société'), 'Acme')
    await user.click(screen.getByRole('button', { name: 'Confirmer et enregistrer' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(leadsApi.captureLead).toHaveBeenCalledWith(expect.objectContaining({ lead: expect.objectContaining({ company: 'Acme' }) }))
  })
})

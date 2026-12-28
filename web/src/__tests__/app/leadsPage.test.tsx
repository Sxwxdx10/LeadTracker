import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import LeadsPage from '@/app/leads/page'
import { leadsApi, stagesApi } from '@/lib/api'

// The same objects at each render, as in the app
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }
const mockSearchParams = new URLSearchParams()
jest.mock('next/navigation', () => ({
  usePathname: () => '/leads',
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams,
}))
jest.mock('@/hooks/useSignalR', () => ({ useSignalR: () => ({ isConnected: true, connection: null }) }))
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
jest.mock('@/hooks/useSavedFilters', () => ({ useSavedFilters: () => ({ savedFilters: [], loadSavedFilters: jest.fn(), saveFilter: jest.fn() }) }))
jest.mock('@/lib/api', () => ({
  leadsApi: { getLeads: jest.fn(), getLeadStats: jest.fn() },
  stagesApi: { getStages: jest.fn() },
}))

const getLeads = leadsApi.getLeads as jest.Mock
const lead = {
  id: 'l1', title: 'Clôture en cèdre', firstName: 'Julie', lastName: 'Tremblay', email: 'julie@example.com', status: 'Open', stageId: 's1',
  organizationId: 'org', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
}
const answer = (data: unknown[]) => ({ data, totalCount: data.length, page: 1, pageSize: 25, totalPages: 1, hasNextPage: false, hasPreviousPage: false })

beforeEach(() => {
  jest.clearAllMocks()
  ;(leadsApi.getLeadStats as jest.Mock).mockResolvedValue({ totalLeads: 1 })
  ;(stagesApi.getStages as jest.Mock).mockResolvedValue([{ id: 's1', name: 'Nouveau', order: 1, organizationId: 'org' }])
})

it('does not say that there is no lead when they could not be loaded', async () => {
  getLeads.mockRejectedValue(new Error('offline'))
  render(<LeadsPage />)
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Impossible de charger les leads.')
  expect(screen.queryByTestId('kanban-board')).not.toBeInTheDocument()

  getLeads.mockResolvedValue(answer([lead]))
  await userEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByText('Clôture en cèdre')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('waits for the answer before it shows the board', async () => {
  let respond: (value: unknown) => void = () => undefined
  getLeads.mockReturnValue(new Promise((resolve) => { respond = resolve }))
  render(<LeadsPage />)
  expect(await screen.findByLabelText('Chargement...')).toBeInTheDocument()
  expect(screen.queryByTestId('kanban-board')).not.toBeInTheDocument()
  respond(answer([lead]))
  expect(await screen.findByTestId('kanban-board')).toBeInTheDocument()
})

it('keeps the settings of the board in the menu, and only for the board', async () => {
  const user = userEvent.setup()
  getLeads.mockResolvedValue(answer([lead]))
  render(<LeadsPage />)
  await screen.findByTestId('kanban-board')
  const open = () => user.click(screen.getByRole('button', { name: 'Autres actions' }))
  await open()
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Personnaliser' }))
  expect(await screen.findByRole('heading', { name: 'Personnalisation' })).toBeInTheDocument()

  await open()
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Sélection multiple' }))
  expect(screen.getByRole('checkbox', { name: 'Clôture en cèdre' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /sélectionné/ }))
  await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Clôture en cèdre' })).not.toBeInTheDocument())

  await user.click(screen.getByRole('button', { name: 'Basculer vers la vue Tableau' }))
  await open()
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Export CSV'])
  expect(screen.queryByRole('menuitemcheckbox')).not.toBeInTheDocument()
})

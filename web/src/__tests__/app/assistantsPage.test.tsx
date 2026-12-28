import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import AssistantsPage from '@/app/settings/assistants/page'
import { ToastProvider } from '@/components/ui/toast'
import { accessKeysApi } from '@/lib/accessKeysApi'

jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', roles: ['Admin'] } }) }))
jest.mock('next/navigation', () => ({ usePathname: () => '/settings/stages' }))
jest.mock('@/components/auth/ProtectedRoute', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
jest.mock('@/lib/accessKeysApi', () => ({
  accessKeysApi: { getMine: jest.fn(), create: jest.fn(), delete: jest.fn() },
  assistantAddress: () => 'https://relansly.test/mcp',
}))

const getMine = accessKeysApi.getMine as jest.Mock
const create = accessKeysApi.create as jest.Mock
const remove = accessKeysApi.delete as jest.Mock

const claude = { id: 'k1', name: 'Claude', hint: 'ab12', createdAt: '2027-01-08T15:00:00Z', lastUsedAt: null }
const command = 'claude mcp add --transport http --scope user relansly https://relansly.test/mcp --header "Authorization: Bearer rly_secretab12"'

const open = () => {
  const user = userEvent.setup()
  render(<ToastProvider><AssistantsPage /></ToastProvider>)
  return user
}

describe('connecting an AI assistant', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    getMine.mockResolvedValue([])
  })

  it('gives a command to paste once the key is created', async () => {
    create.mockResolvedValue({ ...claude, key: 'rly_secretab12' })
    const user = open()
    expect(await screen.findByText(/Aucun assistant n'a accès/)).toBeInTheDocument()

    await user.type(screen.getByLabelText("Nom de l'assistant"), 'Claude')
    await user.click(screen.getByRole('button', { name: 'Créer une clé' }))

    expect(await screen.findByText(command)).toBeInTheDocument()
    expect(create).toHaveBeenCalledWith('Claude')
    await user.click(screen.getByRole('button', { name: /Copier : Avec Claude Code/ }))
    expect(await navigator.clipboard.readText()).toBe(command)
    expect(await screen.findByText('Copié')).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getByText(/se terminant par ab12 · Jamais utilisée/)).toBeInTheDocument()
  })

  it('needs no name', async () => {
    create.mockResolvedValue({ ...claude, key: 'rly_secretab12' })
    const user = open()
    await user.click(screen.getByRole('button', { name: 'Créer une clé' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith('Mon assistant'))
  })

  it('removes an access once confirmed', async () => {
    getMine.mockResolvedValue([{ ...claude, lastUsedAt: '2027-01-09T15:00:00Z' }])
    remove.mockResolvedValue(undefined)
    const user = open()
    expect(await screen.findByText(/Dernière utilisation/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: "Retirer l'accès de Claude" }))
    expect(remove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: "Retirer l'accès" }))

    await waitFor(() => expect(remove).toHaveBeenCalledWith('k1'))
    expect(await screen.findByText(/Aucun assistant n'a accès/)).toBeInTheDocument()
  })

  it('says when something fails and keeps the key listed', async () => {
    getMine.mockResolvedValue([claude])
    remove.mockRejectedValue(new Error('down'))
    create.mockRejectedValue(new Error('down'))
    const user = open()
    await user.click(await screen.findByRole('button', { name: "Retirer l'accès de Claude" }))
    await user.click(screen.getByRole('button', { name: "Retirer l'accès" }))
    expect(await screen.findByText('Impossible de retirer cet accès. Réessayez.')).toBeInTheDocument()
    expect(screen.getByText('Claude')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    await user.click(screen.getByRole('button', { name: 'Créer une clé' }))
    expect(await screen.findByText('Impossible de créer la clé. Réessayez.')).toBeInTheDocument()
  })

  it('does not say the list is empty when it could not be loaded', async () => {
    getMine.mockRejectedValue(new Error('down'))
    open()
    expect(await screen.findByText('Impossible de charger vos clés.')).toBeInTheDocument()
    expect(screen.queryByText(/Aucun assistant n'a accès/)).not.toBeInTheDocument()
  })
})

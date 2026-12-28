import { AxiosError, AxiosResponse } from 'axios'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import StagesManagementPage from '@/app/settings/stages/page'
import { ToastProvider } from '@/components/ui/toast'
import apiClient, { leadsApi, stagesApi } from '@/lib/api'

jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', roles: ['Admin'] } }) }))
jest.mock('next/navigation', () => ({ usePathname: () => '/settings/stages' }))
jest.mock('@/lib/api', () => ({
  __esModule: true,
  default: { delete: jest.fn() },
  leadsApi: { getLeads: jest.fn() },
  stagesApi: { getStages: jest.fn(), createStage: jest.fn(), updateStage: jest.fn() },
}))

const getLeads = leadsApi.getLeads as jest.Mock
const getStages = stagesApi.getStages as jest.Mock
const remove = apiClient.delete as jest.Mock

const stage = (id: string, name: string, order: number) => ({ id, name, order, organizationId: 'org' })
const lead = (id: string, title: string, status = 'Open') => ({ id, title, fullName: `Contact of ${title}`, status, assignedUserName: 'Ada Lovelace' })

const openDialog = async (name: string) => {
  const user = userEvent.setup()
  render(<ToastProvider><StagesManagementPage /></ToastProvider>)
  await user.click(await screen.findByRole('button', { name: `Supprimer l'étape ${name}` }))
  return { user, dialog: within(await screen.findByRole('dialog')) }
}

describe('deleting a stage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    getStages.mockResolvedValue([stage('s1', 'Nouveau', 1), stage('s2', 'Qualifié', 2), stage('s9', 'Non assigné', 3)])
    remove.mockResolvedValue({})
  })

  it('does not offer to delete the stages of won and lost sales', async () => {
    getStages.mockResolvedValue([stage('s1', 'Nouveau', 1), { ...stage('s2', 'Gagné', 2), isWonStage: true }, { ...stage('s3', 'Perdu', 3), isLostStage: true }])
    render(<ToastProvider><StagesManagementPage /></ToastProvider>)
    expect(await screen.findByDisplayValue('Perdu')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Supprimer l'étape/ })).toHaveLength(1)
  })

  it('asks once when the stage has no lead', async () => {
    getLeads.mockResolvedValue({ data: [] })
    const { user, dialog } = await openDialog('Nouveau')
    const confirm = await dialog.findByRole('button', { name: 'Supprimer définitivement' })
    expect(remove).not.toHaveBeenCalled()

    getStages.mockResolvedValue([stage('s2', 'Qualifié', 2)])
    await user.click(confirm)

    expect(await screen.findByText('Étape supprimée')).toBeInTheDocument()
    expect(remove).toHaveBeenCalledWith('/api/kanban/stages/s1')
    await waitFor(() => expect(screen.queryByDisplayValue('Nouveau')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows every lead and asks twice when the stage has leads', async () => {
    getLeads.mockResolvedValue({ data: [lead('l1', 'Big deal'), lead('l2', 'Old sale', 'Won')] })
    const { user, dialog } = await openDialog('Nouveau')

    expect(await dialog.findByText(/déplacera 2 leads vers "Non assigné"/)).toBeInTheDocument()
    expect(getLeads).toHaveBeenCalledWith(expect.objectContaining({ stageId: 's1', pageSize: 1000 }))
    expect(dialog.getByText('Big deal')).toBeInTheDocument()
    expect(dialog.getByText('Contact of Old sale · Gagné · Ada Lovelace')).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Supprimer définitivement' })).not.toBeInTheDocument()

    await user.click(dialog.getByRole('button', { name: 'Continuer' }))
    expect(dialog.getByText(/Dernière confirmation/)).toBeInTheDocument()
    expect(remove).not.toHaveBeenCalled()

    await user.click(dialog.getByRole('button', { name: 'Supprimer définitivement' }))
    expect(remove).toHaveBeenCalledWith('/api/kanban/stages/s1', { data: { confirmedLeadIds: ['l1', 'l2'], confirmedTwice: true } })
  })

  it('changes nothing when the user stops after the first confirmation', async () => {
    getLeads.mockResolvedValue({ data: [lead('l1', 'Big deal')] })
    const { user, dialog } = await openDialog('Nouveau')
    await user.click(await dialog.findByRole('button', { name: 'Continuer' }))
    await user.click(dialog.getByRole('button', { name: 'Annuler' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(remove).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Nouveau')).toBeInTheDocument()
  })

  it('shows the list again when a lead was added meanwhile', async () => {
    getLeads.mockResolvedValue({ data: [] })
    const { user, dialog } = await openDialog('Nouveau')
    remove.mockRejectedValueOnce(
      new AxiosError('Conflict', '409', undefined, undefined, { status: 409, data: { leads: [lead('l3', 'Brand new')] } } as AxiosResponse)
    )
    await user.click(await dialog.findByRole('button', { name: 'Supprimer définitivement' }))

    expect(await dialog.findByText('Brand new')).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Continuer' })).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Supprimer définitivement' })).not.toBeInTheDocument()
  })

  it('does not offer to delete "Non assigné" while it has leads', async () => {
    getLeads.mockResolvedValue({ data: [lead('l1', 'Big deal')] })
    const { dialog } = await openDialog('Non assigné')

    expect(await dialog.findByText(/Déplacez-les d'abord vers une autre étape/)).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: /Continuer|Supprimer/ })).not.toBeInTheDocument()
  })
})

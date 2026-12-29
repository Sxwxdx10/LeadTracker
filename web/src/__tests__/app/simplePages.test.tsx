import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import MyDayPage from '@/app/my-day/page'
import ProfilePage from '@/app/profile/page'
import UsersPage from '@/app/users/page'
import { EditLeadForm } from '@/components/leads/EditLeadForm'
import { ToastProvider } from '@/components/ui/toast'
import { apiRequest } from '@/lib/apiClient'
import { leadsApi } from '@/lib/api'
import { authApi } from '@/lib/auth'
import { tasksApi } from '@/lib/tasksApi'
import { usersApi } from '@/lib/users-api'
import type { Lead } from '@/types/lead'
import type { Task } from '@/types/task'

const mockUpdateUser = jest.fn()
const mockUpdateLead = jest.fn()
const mockTeam = { inviteUser: jest.fn(), toggleUserStatus: jest.fn(), updateUserRoles: jest.fn(), refetch: jest.fn() }
const mockLeadCount = { current: 3 }
const mockUser = { id: 'me', firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada Lovelace', email: 'ada@example.com', roles: ['Admin'] }
const mockMembers = [
  { ...mockUser, isActive: true },
  { ...mockUser, id: 'u2', fullName: 'Grace Hopper', email: 'grace@example.com', roles: ['User'], isActive: true },
]

jest.mock('next/navigation', () => ({ usePathname: () => '/users', useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/components/auth/ProtectedRoute', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, organization: { id: 'org', name: 'Relansly', domain: 'relansly' }, updateUser: mockUpdateUser }),
}))
jest.mock('@/lib/apiClient', () => ({ __esModule: true, apiRequest: jest.fn(), apiClient: {}, default: {} }))
jest.mock('@/lib/auth', () => ({ authApi: { requestPasswordReset: jest.fn() } }))
jest.mock('@/lib/users-api', () => ({
  usersApi: { updateCurrentUser: jest.fn(), getPendingInvitations: jest.fn(), cancelInvitation: jest.fn(), resendInvitation: jest.fn() },
}))
jest.mock('@/hooks/useUsers', () => ({
  useUsers: () => ({
    users: mockMembers, isLoading: false, error: null, ...mockTeam,
    roles: [{ id: 'User', name: 'User', displayName: 'Utilisateur', permissions: [] }],
  }),
}))
jest.mock('@/lib/api', () => ({ leadsApi: { getLead: jest.fn(), getLeads: jest.fn().mockResolvedValue({ data: [{ id: 'l1', title: 'Grace' }] }) } }))
jest.mock('@/lib/tasksApi', () => ({ tasksApi: { getTasksByLead: jest.fn(), createTask: jest.fn(), updateTask: jest.fn() } }))
jest.mock('@/lib/usersApi', () => ({ usersApi: { getSimpleUsers: jest.fn().mockResolvedValue([]) } }))
jest.mock('@/hooks/useLeads', () => ({
  useLeadStats: () => ({ data: { totalLeads: mockLeadCount.current } }),
  useLead: (id: string) => ({ data: id ? { id, title: 'Grace', firstName: 'Grace', phoneNumber: '+15145550119' } : undefined }),
  useStages: () => ({ data: [{ id: 's1', name: 'Nouveau', order: 1 }, { id: 's2', name: 'Qualifié', order: 2 }] }),
  useUpdateLead: () => ({ mutateAsync: mockUpdateLead, isPending: false }),
}))

const show = (page: React.ReactNode) => {
  render(<ToastProvider>{page}</ToastProvider>)
  return userEvent.setup({ delay: null })
}
const failure = (message: string) => ({ response: { data: { message } } })

beforeEach(() => {
  jest.clearAllMocks()
  mockLeadCount.current = 3
})

describe('my day', () => {
  const request = apiRequest as jest.Mock
  const task = (id: string, title: string, dueDate: string) =>
    ({ id, title, dueDate, status: 'Pending', type: 'Call', priority: 'Medium', assignedUserId: 'me', leadId: 'l1', leadTitle: 'Grace' }) as Task
  const day = (overdue: Task[], today: Task[] = [], week: Task[] = []) => ({
    overdueTasks: overdue, todayTasks: today, thisWeekTasks: week,
    totalOverdueCount: overdue.length, totalTodayCount: today.length, totalThisWeekCount: week.length,
  })

  it('leads with the oldest task, and shows only the sections that have tasks', async () => {
    request.mockResolvedValueOnce(day([task('t1', 'Rappeler Grace', '2024-01-01T15:00:00Z')], [], [task('t2', 'Envoyer le devis', '2099-01-01T15:00:00Z')]))
    const user = show(<MyDayPage />)
    const next = within(await screen.findByRole('region', { name: 'Prochaine action' }))
    expect(next.getByRole('heading', { name: 'Rappeler Grace' })).toBeInTheDocument()
    expect(next.getByRole('link', { name: 'Appeler Grace' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['En retard (1)', 'Cette semaine (1)'])

    request.mockResolvedValueOnce(undefined).mockResolvedValueOnce(day([]))
    await user.click(next.getByRole('button', { name: "C'est fait" }))
    expect(request).toHaveBeenCalledWith('/api/tasks/t1/complete', { method: 'POST' })
    expect(await screen.findByRole('heading', { name: 'Rien de prévu' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir mes leads' })).toHaveAttribute('href', '/leads')
  })

  describe('once a task is done', () => {
    const getLead = leadsApi.getLead as jest.Mock
    const getTasks = tasksApi.getTasksByLead as jest.Mock
    const completeTheOnlyTask = async () => {
      request.mockResolvedValueOnce(day([task('t1', 'Rappeler Grace', '2024-01-01T15:00:00Z')])).mockResolvedValueOnce(undefined).mockResolvedValue(day([]))
      const user = show(<MyDayPage />)
      await user.click(await screen.findByRole('button', { name: "C'est fait" }))
      return user
    }

    it('proposes the next one, ready to save', async () => {
      getLead.mockResolvedValue({ id: 'l1', title: 'Grace', firstName: 'Grace', status: 'Open', phoneNumber: '+15145550119' })
      getTasks.mockResolvedValue([{ ...task('t1', 'Rappeler Grace', '2024-01-01T15:00:00Z'), status: 'Completed' }])
      const user = await completeTheOnlyTask()
      const form = within(await screen.findByRole('dialog'))
      expect(form.getByDisplayValue('Relancer Grace')).toBeInTheDocument()
      await user.click(form.getByRole('button', { name: 'Créer' }))
      await waitFor(() => expect(tasksApi.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Relancer Grace', type: 'Call', leadId: 'l1' })))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it.each([
      ['another task is planned', 'Open', 'Pending'],
      ['the sale is won', 'Won', 'Completed'],
    ])('proposes nothing when %s', async (_, leadStatus, taskStatus) => {
      getLead.mockResolvedValue({ id: 'l1', title: 'Grace', status: leadStatus })
      getTasks.mockResolvedValue([{ ...task('t2', 'Devis', '2099-01-01T15:00:00Z'), status: taskStatus }])
      await completeTheOnlyTask()
      await waitFor(() => expect(getTasks).toHaveBeenCalledWith('l1'))
      expect(await screen.findByText('Rien de prévu')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  describe('when nobody answered', () => {
    const update = tasksApi.updateTask as jest.Mock
    const openMenu = async (dueDate: string) => {
      request.mockResolvedValueOnce(day([task('t1', 'Rappeler Grace', dueDate)])).mockResolvedValue(day([]))
      const user = show(<MyDayPage />)
      await user.click(await screen.findByRole('button', { name: 'Reporter' }))
      return user
    }

    it('moves the task to another day, at the same time', async () => {
      update.mockResolvedValueOnce({})
      const user = await openMenu(new Date(2024, 0, 5, 14, 30).toISOString())
      await user.click(screen.getAllByRole('menuitem')[1]!)
      const nextWeek = new Date()
      nextWeek.setDate(nextWeek.getDate() + 7)
      nextWeek.setHours(14, 30, 0, 0)
      expect(update).toHaveBeenCalledWith('t1', { dueDate: nextWeek.toISOString() })
      expect(await screen.findByText(/Tâche reportée/)).toBeInTheDocument()
      expect(await screen.findByText('Rien de prévu')).toBeInTheDocument()
    })

    it('lets any other date be chosen', async () => {
      update.mockResolvedValueOnce({})
      const user = await openMenu('2024-01-01T15:00:00Z')
      await user.click(screen.getByRole('menuitem', { name: 'Autre date…' }))
      const form = within(await screen.findByRole('dialog'))
      fireEvent.change(form.getByDisplayValue('2024-01-01'), { target: { value: '2099-03-02' } })
      await user.click(form.getByRole('button', { name: 'Enregistrer' }))
      await waitFor(() => expect(update).toHaveBeenCalledWith('t1', expect.objectContaining({ title: 'Rappeler Grace', dueDate: expect.stringContaining('2099-03-02') })))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('keeps the task where it is when it could not be moved', async () => {
      update.mockRejectedValueOnce(new Error('offline'))
      const user = await openMenu('2024-01-01T15:00:00Z')
      await user.click(screen.getAllByRole('menuitem')[0]!)
      expect(await screen.findByText('Impossible de reporter la tâche.')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Rappeler Grace' })).toBeInTheDocument()
    })
  })

  it('starts with the first lead when there is none', async () => {
    mockLeadCount.current = 0
    request.mockResolvedValueOnce(day([]))
    show(<MyDayPage />)
    expect(await screen.findByRole('link', { name: 'Ajouter mon premier lead' })).toHaveAttribute('href', '/leads')
  })

  it('puts forward what is urgent, then what has waited the longest', async () => {
    const recent = task('t1', 'Hier', '2024-01-05T15:00:00Z')
    const old = task('t2', 'Avant-hier', '2024-01-04T15:00:00Z')
    request.mockResolvedValueOnce(day([recent, old])).mockResolvedValueOnce(day([{ ...recent, priority: 'Urgent' }, old]))
    const heading = async () => within(await screen.findByRole('region', { name: 'Prochaine action' })).getByRole('heading').textContent
    const { unmount } = render(<ToastProvider><MyDayPage /></ToastProvider>)
    expect(await heading()).toBe('Avant-hier')
    unmount()
    show(<MyDayPage />)
    expect(await heading()).toBe('Hier')
  })

  it('keeps the task when it could not be completed', async () => {
    request.mockResolvedValueOnce(day([], [task('t1', 'Rappeler Grace', '2099-01-01T15:00:00Z')])).mockRejectedValueOnce(new Error('offline'))
    const user = show(<MyDayPage />)
    await user.click(await screen.findByRole('button', { name: "C'est fait" }))
    expect(await screen.findByText('Impossible de terminer la tâche.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Rappeler Grace' })).toBeInTheDocument()
  })

  it('does not show an empty day when the loading failed', async () => {
    request.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(day([]))
    const user = show(<MyDayPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Échec du chargement des tâches')
    expect(screen.queryByText('Rien de prévu')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Rien de prévu')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('profile', () => {
  it('saves what was changed, and says why when it is refused', async () => {
    const update = usersApi.updateCurrentUser as jest.Mock
    const user = show(<ProfilePage />)
    const save = screen.getByRole('button', { name: 'Enregistrer' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Poste'), { target: { value: ' Directrice ' } })
    update.mockRejectedValueOnce(failure('Adresse déjà utilisée'))
    await user.click(save)
    expect(await screen.findByRole('alert')).toHaveTextContent('Adresse déjà utilisée')

    update.mockResolvedValueOnce({ ...mockUser, jobTitle: 'Directrice' })
    await user.click(save)
    await waitFor(() => expect(mockUpdateUser).toHaveBeenCalledWith(expect.objectContaining({ jobTitle: 'Directrice' })))
    expect(update).toHaveBeenLastCalledWith({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', jobTitle: 'Directrice' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('changes the password through an email, and only says it left when it did', async () => {
    const reset = authApi.requestPasswordReset as jest.Mock
    reset.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
    const user = show(<ProfilePage />)
    const button = screen.getByRole('button', { name: 'Changer le mot de passe par courriel' })
    await user.click(button)
    expect(await screen.findByText("Le courriel n'est pas parti. Réessayez.")).toBeInTheDocument()
    await user.click(button)
    expect(await screen.findByText('Un courriel avec le lien est en route vers ada@example.com.')).toBeInTheDocument()
    expect(reset).toHaveBeenLastCalledWith({ email: 'ada@example.com', organizationDomain: 'relansly' })
  })
})

describe('team', () => {
  const api = usersApi as unknown as Record<'getPendingInvitations' | 'cancelInvitation' | 'resendInvitation', jest.Mock>
  const invitation = {
    id: 'i1', firstName: 'Katherine', lastName: 'Johnson', email: 'katherine@example.com', role: 'User', expiresAt: '2027-02-03T12:00:00Z', invitationToken: 'token-1',
  }
  const choose = async (user: ReturnType<typeof userEvent.setup>, name: string, action: string) => {
    await user.click(await screen.findByRole('button', { name: new RegExp(name) }))
    await user.click(screen.getByRole('menuitem', { name: action }))
  }

  beforeEach(() => api.getPendingInvitations.mockResolvedValue([invitation]))

  it('makes someone an admin once confirmed', async () => {
    const user = show(<UsersPage />)
    await choose(user, 'Grace Hopper', 'Nommer administrateur')
    expect(mockTeam.updateUserRoles).not.toHaveBeenCalled()
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Nommer administrateur' }))
    await waitFor(() => expect(mockTeam.updateUserRoles).toHaveBeenCalledWith('u2', ['Admin']))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('deactivates someone', async () => {
    mockTeam.toggleUserStatus.mockResolvedValue(undefined)
    const user = show(<UsersPage />)
    await choose(user, 'Grace Hopper', 'Désactiver')
    expect(mockTeam.toggleUserStatus).toHaveBeenCalledWith('u2', false)
  })

  it('follows the invitations', async () => {
    const user = show(<UsersPage />)
    await choose(user, 'Katherine Johnson', "Copier le lien d'invitation")
    expect(await navigator.clipboard.readText()).toBe('http://localhost/register?token=token-1')

    await choose(user, 'Katherine Johnson', "Renvoyer l'invitation")
    expect(api.resendInvitation).toHaveBeenCalledWith('i1')

    await choose(user, 'Katherine Johnson', "Annuler l'invitation")
    api.getPendingInvitations.mockResolvedValue([])
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: "Annuler l'invitation" }))
    await waitFor(() => expect(screen.queryByText('Katherine Johnson')).not.toBeInTheDocument())
    expect(api.cancelInvitation).toHaveBeenCalledWith('i1')
  })

  it('invites someone, and shows the invitation that waits', async () => {
    api.getPendingInvitations.mockResolvedValueOnce([])
    mockTeam.inviteUser.mockResolvedValue(undefined)
    const user = show(<UsersPage />)
    await user.click(screen.getByRole('button', { name: 'Inviter' }))
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Katherine' } })
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Johnson' } })
    fireEvent.change(screen.getByLabelText('Courriel'), { target: { value: 'katherine@example.com' } })
    await user.click(screen.getByRole('button', { name: "Envoyer l'invitation" }))
    expect(await screen.findByText('Katherine Johnson')).toBeInTheDocument()
    expect(mockTeam.inviteUser).toHaveBeenCalledWith({ firstName: 'Katherine', lastName: 'Johnson', email: 'katherine@example.com', role: 'User' })
  })
})

describe('editing a lead', () => {
  const lead = {
    id: 'l1', title: 'Grace', firstName: 'Grace', lastName: 'Hopper', status: 'Open', stageId: 's2', probability: 0,
    phoneNumber: '+15145550119', email: 'grace@example.com', expectedCloseDate: '2027-03-04T00:00:00Z',
  } as Lead

  it('keeps what is there, and lets a field be emptied', async () => {
    mockUpdateLead.mockResolvedValue({})
    const onSaved = jest.fn()
    const user = show(<EditLeadForm lead={lead} onSaved={onSaved} onCancel={jest.fn()} />)
    expect(screen.getByLabelText('Étape')).toHaveValue('s2')
    expect(screen.getByLabelText('Téléphone')).toHaveValue('514 555-0119')
    fireEvent.change(screen.getByLabelText('Courriel'), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const { data } = mockUpdateLead.mock.calls[0][0]
    expect(data).toMatchObject({ phoneNumber: '+15145550119', email: '', probability: 0, expectedCloseDate: '2027-03-04' })
    expect(data).not.toHaveProperty('status') // The stage decides it
  })

  it('says what is wrong, and stays open when it is not saved', async () => {
    const onSaved = jest.fn()
    const user = show(<EditLeadForm lead={lead} onSaved={onSaved} onCancel={jest.fn()} />)
    const save = screen.getByRole('button', { name: 'Enregistrer' })
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '12' } })
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: ' ' } })
    await user.click(save)
    expect(await screen.findByText(/Entrez un nom ou une entreprise/)).toBeInTheDocument()
    expect(mockUpdateLead).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Entreprise'), { target: { value: 'Marine' } })
    mockUpdateLead.mockRejectedValueOnce(new Error('refused'))
    await user.click(save)
    await waitFor(() => expect(mockUpdateLead).toHaveBeenCalled())
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Entreprise')).toHaveValue('Marine')
  })
})

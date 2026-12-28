import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import { TaskList } from '@/components/lead/TaskList'
import { InviteUserModal } from '@/components/users/InviteUserModal'
import { InvitationList, TeamList } from '@/components/users/TeamList'
import type { Task } from '@/types/task'
import type { Role, User, UserInvitation } from '@/types/user'

const ada: User = {
  id: 'u1', firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada Lovelace', email: 'ada@example.com', jobTitle: 'Engineer',
  isActive: true, organizationId: 'org-1', createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z', roles: ['Admin'],
}
const grace: User = { ...ada, id: 'u2', firstName: 'Grace', lastName: 'Hopper', fullName: 'Grace Hopper', email: 'grace@example.com', roles: ['User'] }
const alan: User = { ...ada, id: 'u3', firstName: 'Alan', lastName: 'Turing', fullName: 'Alan Turing', email: 'alan@example.com', roles: ['User'], isActive: false }

const rowOf = (name: string) => within(screen.getByText(name).closest('li') as HTMLElement)

describe('TeamList', () => {
  const show = (canManage = true) => {
    const onMakeAdmin = jest.fn()
    const onToggleStatus = jest.fn()
    render(<TeamList users={[ada, grace, alan]} currentUserId="u1" canManage={canManage} onMakeAdmin={onMakeAdmin} onToggleStatus={onToggleStatus} />)
    return { user: userEvent.setup(), onMakeAdmin, onToggleStatus }
  }

  it('shows who is in the team, and only what is out of the ordinary', () => {
    show()
    expect(rowOf('Ada Lovelace').getByText('ada@example.com · Engineer')).toBeInTheDocument()
    expect(rowOf('Ada Lovelace').getByText('Administrateur')).toBeInTheDocument()
    expect(rowOf('Grace Hopper').queryByText('Utilisateur')).not.toBeInTheDocument()
    expect(rowOf('Grace Hopper').queryByText('Désactivé')).not.toBeInTheDocument()
    expect(rowOf('Alan Turing').getByText('Désactivé')).toBeInTheDocument()
  })

  it('lets an admin change the others, but not themselves', async () => {
    const { user, onMakeAdmin, onToggleStatus } = show()
    expect(rowOf('Ada Lovelace').queryByRole('button')).not.toBeInTheDocument()

    await user.click(rowOf('Grace Hopper').getByRole('button', { name: /Grace Hopper/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Nommer administrateur' }))
    expect(onMakeAdmin).toHaveBeenCalledWith(grace)

    await user.click(rowOf('Grace Hopper').getByRole('button', { name: /Grace Hopper/ }))
    await user.click(screen.getByRole('menuitem', { name: 'Désactiver' }))
    expect(onToggleStatus).toHaveBeenCalledWith(grace)

    await user.click(rowOf('Alan Turing').getByRole('button', { name: /Alan Turing/ }))
    expect(screen.getAllByRole('menuitem')).toHaveLength(1)
    await user.click(screen.getByRole('menuitem', { name: 'Activer' }))
    expect(onToggleStatus).toHaveBeenLastCalledWith(alan)
  })

  it('offers nothing to someone who is not an admin', () => {
    show(false)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('InvitationList', () => {
  const invitation = {
    id: 'i1', email: 'katherine@example.com', firstName: 'Katherine', lastName: 'Johnson', role: 'Admin',
    expiresAt: '2027-02-03T12:00:00Z', isExpired: false, invitationToken: 'token',
  } as UserInvitation

  it('copies, resends and cancels', async () => {
    const user = userEvent.setup()
    const actions = { onCopyLink: jest.fn(), onResend: jest.fn(), onCancel: jest.fn() }
    render(<InvitationList invitations={[invitation, { ...invitation, id: 'i2', firstName: 'Dorothy', isExpired: true }]} {...actions} />)
    expect(rowOf('Katherine Johnson').getByText('Administrateur')).toBeInTheDocument()
    expect(rowOf('Dorothy Johnson').getByText('Expirée')).toBeInTheDocument()

    for (const [item, action] of [
      ["Copier le lien d'invitation", actions.onCopyLink], ["Renvoyer l'invitation", actions.onResend], ["Annuler l'invitation", actions.onCancel],
    ] as const) {
      await user.click(rowOf('Katherine Johnson').getByRole('button'))
      await user.click(screen.getByRole('menuitem', { name: item }))
      expect(action).toHaveBeenCalledWith(invitation)
    }
  })
})

describe('InviteUserModal', () => {
  const roles: Role[] = [
    { id: 'User', name: 'User', displayName: 'Utilisateur', permissions: [] },
    { id: 'Admin', name: 'Admin', displayName: 'Administrateur', permissions: [] },
  ]
  const show = (onInvite = jest.fn().mockResolvedValue(undefined)) => {
    const onClose = jest.fn()
    render(<InviteUserModal isOpen onClose={onClose} onInvite={onInvite} roles={roles} />)
    return { user: userEvent.setup({ delay: null }), onInvite, onClose, send: () => screen.getByRole('button', { name: "Envoyer l'invitation" }) }
  }

  it('says what is missing', async () => {
    const { user, onInvite, send } = show()
    await user.type(screen.getByLabelText('Courriel'), 'not an address')
    await user.click(send())
    expect(screen.getByText('Le prénom est requis')).toBeInTheDocument()
    expect(screen.getByText('Le nom est requis')).toBeInTheDocument()
    expect(screen.getByText('Format de courriel invalide')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Courriel'))
    expect(screen.getByText('Le courriel est requis')).toBeInTheDocument()
    expect(onInvite).not.toHaveBeenCalled()
  })

  it('invites a regular user unless another role is chosen', async () => {
    const { user, onInvite, onClose, send } = show()
    expect(screen.getByLabelText('Rôle')).toHaveValue('User')
    await user.type(screen.getByLabelText('Prénom'), 'Grace')
    await user.type(screen.getByLabelText('Nom'), 'Hopper')
    await user.type(screen.getByLabelText('Courriel'), 'Grace@Example.com')
    await user.selectOptions(screen.getByLabelText('Rôle'), 'Administrateur')
    await user.click(screen.getByRole('button', { name: 'Plus de détails' }))
    await user.type(screen.getByLabelText('Poste'), 'Admiral')
    await user.click(send())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onInvite).toHaveBeenCalledWith({ firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com', jobTitle: 'Admiral', role: 'Admin' })
  })

  it('stays open and says why when the invitation is refused', async () => {
    const { user, onClose, send } = show(jest.fn().mockRejectedValue(new Error('Déjà dans une organisation')))
    await user.type(screen.getByLabelText('Prénom'), 'Grace')
    await user.type(screen.getByLabelText('Nom'), 'Hopper')
    await user.type(screen.getByLabelText('Courriel'), 'grace@example.com')
    await user.click(send())
    expect(await screen.findByRole('alert')).toHaveTextContent('Déjà dans une organisation')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Courriel')).toHaveValue('grace@example.com')
  })
})

describe('TaskList of a lead', () => {
  const task: Task = {
    id: 'task-1', title: 'Call Ada', description: 'Discuss pricing', type: 'Call', status: 'Pending', dueDate: '2024-02-01T00:00:00Z',
    priority: 'High', assignedUserId: 'u1', assignedUserName: 'Ada Lovelace', organizationId: 'org-1', createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z', hasReminder: false, reminderSent: false, isRecurring: false, isOverdue: true, isCompleted: false, isToday: false,
  }
  const actions = { onCreate: jest.fn(), onComplete: jest.fn(), onEdit: jest.fn(), onDelete: jest.fn() }
  beforeEach(() => jest.clearAllMocks())

  it('shows a loading skeleton', () => {
    const { container } = render(<TaskList tasks={[]} isLoading {...actions} />)
    expect(container.querySelector('.animate-pulse')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('creates, completes, edits and deletes', async () => {
    const user = userEvent.setup()
    render(<TaskList tasks={[task]} currentUserId="me" {...actions} />)
    for (const text of ['Call Ada', 'Discuss pricing', 'Élevée', 'Appel', 'Ada Lovelace']) expect(screen.getByText(text)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Nouvelle tâche' }))
    expect(actions.onCreate).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Terminer : Call Ada' }))
    expect(actions.onComplete).toHaveBeenCalledWith(task)
    await user.click(screen.getByTitle('Modifier'))
    expect(actions.onEdit).toHaveBeenCalledWith(task)
    await user.click(screen.getByTitle('Supprimer'))
    expect(actions.onDelete).toHaveBeenCalledWith(task)
  })

  it('keeps the tasks that are over behind a button', async () => {
    const user = userEvent.setup()
    render(<TaskList tasks={[task, { ...task, id: 'task-2', title: 'Sent the quote', status: 'Completed', completedAt: '2024-01-05T15:00:00Z' }]} {...actions} />)
    expect(screen.queryByText('Sent the quote')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Terminées/ }))
    expect(screen.getByText('Sent the quote')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Terminer : Sent/ })).not.toBeInTheDocument()
  })
})

import type { ReactNode } from 'react'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@/__tests__/utils/test-utils'
import { AuthProvider } from '@/contexts/AuthContext'
import { ToastProvider } from '@/components/ui/toast'
import { UsersTable } from '@/components/users/UsersTable'
import { EditUserRolesModal } from '@/components/users/EditUserRolesModal'
import { InviteUserModal } from '@/components/users/InviteUserModal'
import { TaskList } from '@/components/lead/TaskList'
import { User } from '@/types/user'
import { Task } from '@/types/task'
import { tasksApi } from '@/lib/tasksApi'

jest.mock('@/lib/tasksApi', () => ({
  tasksApi: {
    completeTask: jest.fn(),
  },
}))

jest.mock('@/lib/usersApi', () => ({
  usersApi: {
    getSimpleUsers: jest.fn().mockResolvedValue([]),
  },
}))

const activeUser: User = {
  id: 'u1',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  jobTitle: 'Engineer',
  isActive: true,
  lastLoginAt: new Date().toISOString(),
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  fullName: 'Ada Lovelace',
  roles: ['admin'],
}

const pendingUser: User = {
  id: 'u2',
  firstName: 'Grace',
  lastName: 'Hopper',
  email: 'grace@example.com',
  jobTitle: 'Engineer',
  isActive: true,
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  fullName: 'Grace Hopper',
  roles: ['sales_rep'],
}

const inactiveUser: User = {
  ...activeUser,
  id: 'u3',
  firstName: 'Alan',
  lastName: 'Turing',
  email: 'alan@example.com',
  fullName: 'Alan Turing',
  isActive: false,
  lastLoginAt: '2023-01-01T00:00:00Z',
  roles: ['viewer'],
}

const task: Task = {
  id: 'task-1',
  title: 'Call Ada',
  description: 'Discuss pricing',
  type: 'Call',
  status: 'Pending',
  dueDate: '2024-02-01T00:00:00Z',
  priority: 'High',
  assignedUserId: 'u1',
  assignedUserName: 'Ada Lovelace',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  hasReminder: false,
  reminderSent: false,
  isRecurring: false,
  isOverdue: true,
  isCompleted: false,
  isToday: false,
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
    </AuthProvider>
  )
}

function requireAt<T>(items: ArrayLike<T>, index: number): T {
  const item = items[index]
  if (item === undefined) {
    throw new Error(`Expected item at index ${index}`)
  }
  return item
}

describe('UsersTable', () => {
  beforeAll(() => {
    HTMLElement.prototype.hasPointerCapture = () => false
    HTMLElement.prototype.setPointerCapture = () => undefined
    HTMLElement.prototype.releasePointerCapture = () => undefined
    HTMLElement.prototype.scrollIntoView = () => undefined
  })

  it('shows a loading skeleton', () => {
    render(<UsersTable users={[]} isLoading />)
    expect(screen.getByText('Utilisateur')).toBeInTheDocument()
    expect(screen.getByText('Email')).toBeInTheDocument()
    expect(screen.queryByText('Aucun utilisateur trouvé')).not.toBeInTheDocument()
  })

  it('shows an empty state', () => {
    render(<UsersTable users={[]} />)
    expect(screen.getByText('Aucun utilisateur trouvé')).toBeInTheDocument()
    expect(screen.getByText("Commencez par inviter des utilisateurs dans votre organisation.")).toBeInTheDocument()
  })

  it('renders users, statuses, and action menu items', async () => {
    const user = userEvent.setup({ delay: null })
    const onEdit = jest.fn()
    const onDelete = jest.fn()
    const onToggleStatus = jest.fn()
    const onEditRoles = jest.fn()
    const onResendInvitation = jest.fn()
    render(
      <UsersTable
        users={[activeUser, pendingUser, inactiveUser]}
        onEdit={onEdit}
        onDelete={onDelete}
        onToggleStatus={onToggleStatus}
        onEditRoles={onEditRoles}
        onResendInvitation={onResendInvitation}
      />
    )
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getAllByText('Engineer').length).toBeGreaterThan(0)
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('Administrateur')).toBeInTheDocument()
    expect(screen.getByText('Actif')).toBeInTheDocument()
    expect(screen.getByText("À l'instant")).toBeInTheDocument()
    expect(screen.getByText('En attente')).toBeInTheDocument()
    expect(screen.getByText('Jamais connecté')).toBeInTheDocument()
    expect(screen.getByText('Désactivé')).toBeInTheDocument()
    expect(screen.getByText('Commercial')).toBeInTheDocument()
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()

    const menuButtons = screen.getAllByRole('button')
    await user.click(requireAt(menuButtons, 0))
    await user.click(screen.getByRole('button', { name: 'Modifier' }))
    expect(onEdit).toHaveBeenCalledWith(activeUser)

    await user.click(requireAt(menuButtons, 0))
    await user.click(screen.getByRole('button', { name: 'Gérer les rôles' }))
    expect(onEditRoles).toHaveBeenCalledWith(activeUser)

    await user.click(requireAt(menuButtons, 0))
    await user.click(screen.getByRole('button', { name: 'Désactiver' }))
    expect(onToggleStatus).toHaveBeenCalledWith(activeUser)

    await user.click(requireAt(menuButtons, 1))
    expect(screen.getByRole('button', { name: "Renvoyer l'invitation" })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: "Renvoyer l'invitation" }))
    expect(onResendInvitation).toHaveBeenCalledWith(pendingUser)

    await user.click(requireAt(menuButtons, 2))
    await user.click(screen.getByRole('button', { name: 'Activer' }))
    expect(onToggleStatus).toHaveBeenCalledWith(inactiveUser)

    await user.click(requireAt(menuButtons, 0))
    await user.click(screen.getByRole('button', { name: 'Supprimer' }))
    expect(onDelete).toHaveBeenCalledWith(activeUser)
  })
})

describe('EditUserRolesModal', () => {
  it('renders nothing without a user', () => {
    const { container } = render(
      <EditUserRolesModal
        isOpen
        onClose={jest.fn()}
        user={null}
        onUpdateRoles={jest.fn()}
        roles={[]}
      />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows current roles and submits updated roles', async () => {
    const user = userEvent.setup()
    const onUpdateRoles = jest.fn().mockResolvedValue(undefined)
    const onClose = jest.fn()
    render(
      <EditUserRolesModal
        isOpen
        onClose={onClose}
        user={{ ...activeUser, roles: ['viewer'] }}
        onUpdateRoles={onUpdateRoles}
        roles={[]}
      />
    )
    expect(screen.getByText('Gérer les rôles')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('Rôles actuels')).toBeInTheDocument()
    expect(screen.getAllByText('Lecture seule').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('combobox'))
    await user.click(screen.getByRole('option', { name: 'Administrateur' }))
    expect(screen.getByText('Attention')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mettre à jour les rôles' }))
    await waitFor(() => {
      expect(onUpdateRoles).toHaveBeenCalled()
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('cancels without updating roles', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()
    render(
      <EditUserRolesModal
        isOpen
        onClose={onClose}
        user={activeUser}
        onUpdateRoles={jest.fn()}
        roles={[]}
      />
    )
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('InviteUserModal', () => {
  it('validates required fields', async () => {
    const user = userEvent.setup()
    render(
      <InviteUserModal isOpen onClose={jest.fn()} onInvite={jest.fn()} roles={[]} />
    )
    expect(screen.getByText('Inviter un utilisateur')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: "Envoyer l'invitation" }))
    expect(screen.getByText('Le prénom est requis')).toBeInTheDocument()
    expect(screen.getByText('Le nom est requis')).toBeInTheDocument()
    expect(screen.getByText("L'email est requis")).toBeInTheDocument()
    expect(screen.getByText('Au moins un rôle doit être sélectionné')).toBeInTheDocument()
  })

  it('submits a valid invitation', async () => {
    const user = userEvent.setup()
    const onInvite = jest.fn().mockResolvedValue(undefined)
    const onClose = jest.fn()
    render(
      <InviteUserModal
        isOpen
        onClose={onClose}
        onInvite={onInvite}
        roles={[{ id: 'r1', name: 'sales_rep', displayName: 'Commercial', permissions: [] }]}
      />
    )
    await user.type(screen.getByLabelText('Prénom *'), 'Grace')
    await user.type(screen.getByLabelText('Nom *'), 'Hopper')
    await user.type(screen.getByLabelText('Adresse email *'), 'grace@example.com')
    await user.type(screen.getByLabelText('Poste (optionnel)'), 'Admiral')
    await user.click(screen.getByText('Sélectionner les rôles'))
    await user.click(screen.getByText('Commercial'))
    await user.click(screen.getByRole('button', { name: "Envoyer l'invitation" }))
    await waitFor(() => {
      expect(onInvite).toHaveBeenCalledWith({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        jobTitle: 'Admiral',
        role: 'sales_rep',
      })
    })
    expect(onClose).toHaveBeenCalled()
  })
})

describe('TaskList', () => {
  beforeEach(() => {
    jest.mocked(tasksApi.completeTask).mockReset()
    jest.mocked(tasksApi.completeTask).mockResolvedValue(task)
  })

  it('shows a loading skeleton', () => {
    const { container } = render(
      <Providers>
        <TaskList tasks={[]} leadId="lead-1" isLoading />
      </Providers>
    )
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  it('shows the empty task state and opens the create form', async () => {
    const user = userEvent.setup({ delay: null })
    render(
      <Providers>
        <TaskList tasks={[]} leadId="lead-1" />
      </Providers>
    )
    expect(screen.getByText('Tâches associées (0)')).toBeInTheDocument()
    expect(screen.getByText('Aucune tâche')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nouvelle tâche' }))
    expect(await screen.findByText(/titre/i)).toBeInTheDocument()
  })

  it('renders a task and completes, edits, and deletes it', async () => {
    const user = userEvent.setup()
    const onUpdateTask = jest.fn()
    const onDeleteTask = jest.fn()
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true)
    render(
      <Providers>
        <TaskList
          tasks={[task]}
          leadId="lead-1"
          onUpdateTask={onUpdateTask}
          onDeleteTask={onDeleteTask}
        />
      </Providers>
    )
    expect(screen.getByText('Tâches associées (1)')).toBeInTheDocument()
    expect(screen.getByText('Call Ada')).toBeInTheDocument()
    expect(screen.getByText('Discuss pricing')).toBeInTheDocument()
    expect(screen.getByText('En attente')).toBeInTheDocument()
    expect(screen.getByText('Élevée')).toBeInTheDocument()
    expect(screen.getByText('Appel')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('En retard')).toBeInTheDocument()

    const card = screen.getByText('Call Ada').closest('.border')
    if (!card) {
      throw new Error('Expected task card')
    }
    const buttons = card.querySelectorAll('button')
    await user.click(requireAt(buttons, 0))
    await waitFor(() => {
      expect(tasksApi.completeTask).toHaveBeenCalledWith('task-1')
    })
    expect(onUpdateTask).toHaveBeenCalledWith('task-1', { status: 'Completed' })

    await user.click(requireAt(buttons, 1))
    expect(await screen.findByDisplayValue('Call Ada')).toBeInTheDocument()

    await user.click(requireAt(buttons, 2))
    expect(onDeleteTask).toHaveBeenCalledWith('task-1')
    confirmSpy.mockRestore()
  })
})

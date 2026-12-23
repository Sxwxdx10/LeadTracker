import type { ReactNode } from 'react'
import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen, waitFor } from '@/__tests__/utils/test-utils'
import { AuthProvider } from '@/contexts/AuthContext'
import { ToastProvider } from '@/components/ui/toast'
import { UsersTable } from '@/components/users/UsersTable'
import { EditUserRolesModal } from '@/components/users/EditUserRolesModal'
import { InviteUserModal } from '@/components/users/InviteUserModal'
import { ActivityTimeline } from '@/components/lead/ActivityTimeline'
import { CommentSection } from '@/components/lead/CommentSection'
import { AttachmentSection } from '@/components/lead/AttachmentSection'
import { TaskList } from '@/components/lead/TaskList'
import { User } from '@/types/user'
import { Activity, Attachment, Comment, Task } from '@/types/task'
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

const comment: Comment = {
  id: 'c1',
  content: 'Follow up next week',
  leadId: 'lead-1',
  userId: 'u1',
  userName: 'Ada Lovelace',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-02T00:00:00Z',
}

const attachment: Attachment = {
  id: 'a1',
  fileName: 'notes.pdf',
  originalFileName: 'notes.pdf',
  fileSize: 2048,
  mimeType: 'application/pdf',
  filePath: '/files/notes.pdf',
  leadId: 'lead-1',
  uploadedBy: 'u1',
  uploadedByUserName: 'Ada Lovelace',
  createdAt: '2024-01-01T00:00:00Z',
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

const activities: Activity[] = [
  {
    id: 'act-1',
    type: 'task_completed',
    title: 'Closed follow-up',
    description: 'Call completed',
    timestamp: '2024-01-02T00:00:00Z',
    userName: 'Ada Lovelace',
    metadata: { taskTitle: 'Call Ada' },
  },
  {
    id: 'act-2',
    type: 'lead_status_changed',
    title: 'Status updated',
    timestamp: '2024-01-03T00:00:00Z',
    metadata: { oldStatus: 'Open', newStatus: 'Qualified' },
  },
  {
    id: 'act-3',
    type: 'email_sent',
    title: 'Intro email',
    timestamp: '2024-01-04T00:00:00Z',
  },
]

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

describe('ActivityTimeline', () => {
  it('shows a loading skeleton', () => {
    const { container } = render(<ActivityTimeline activities={[]} isLoading />)
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  it('shows an empty state', () => {
    render(<ActivityTimeline activities={[]} />)
    expect(screen.getByText('Aucune activité')).toBeInTheDocument()
    expect(screen.getByText('Les activités liées à ce lead apparaîtront ici.')).toBeInTheDocument()
  })

  it('renders activity titles, types, metadata, and authors', () => {
    render(<ActivityTimeline activities={activities} />)
    expect(screen.getByText('Closed follow-up')).toBeInTheDocument()
    expect(screen.getByText('Tâche terminée')).toBeInTheDocument()
    expect(screen.getByText('Call completed')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('Tâche: Call Ada')).toBeInTheDocument()
    expect(screen.getByText('Statut modifié')).toBeInTheDocument()
    expect(screen.getByText('Statut: Open → Qualified')).toBeInTheDocument()
    expect(screen.getByText('Email envoyé')).toBeInTheDocument()
  })
})

describe('CommentSection', () => {
  it('shows a loading skeleton', () => {
    const { container } = render(<CommentSection comments={[]} leadId="lead-1" isLoading />)
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  it('shows the empty comments state', () => {
    render(<CommentSection comments={[]} leadId="lead-1" />)
    expect(screen.getByText('Notes et commentaires (0)')).toBeInTheDocument()
    expect(screen.getByText('Aucun commentaire')).toBeInTheDocument()
  })

  it('creates, edits, and deletes comments', async () => {
    const user = userEvent.setup()
    const onCreateComment = jest.fn()
    const onUpdateComment = jest.fn()
    const onDeleteComment = jest.fn()
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true)
    render(
      <CommentSection
        comments={[comment]}
        leadId="lead-1"
        onCreateComment={onCreateComment}
        onUpdateComment={onUpdateComment}
        onDeleteComment={onDeleteComment}
      />
    )
    expect(screen.getByText('Notes et commentaires (1)')).toBeInTheDocument()
    expect(screen.getByText('Follow up next week')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText(/Modifié le/)).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Ajouter un commentaire ou une note...'), 'New note')
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(onCreateComment).toHaveBeenCalledWith('New note')

    const commentCard = screen.getByText('Follow up next week').closest('.border')
    if (!commentCard) {
      throw new Error('Expected comment card')
    }
    const iconButtons = commentCard.querySelectorAll('button')
    await user.click(requireAt(iconButtons, 0))
    const editArea = screen.getByDisplayValue('Follow up next week')
    await user.clear(editArea)
    await user.type(editArea, 'Updated note')
    await user.click(screen.getByRole('button', { name: 'Sauvegarder' }))
    expect(onUpdateComment).toHaveBeenCalledWith('c1', 'Updated note')

    await user.click(requireAt(iconButtons, 0))
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(screen.getByText('Follow up next week')).toBeInTheDocument()

    await user.click(requireAt(iconButtons, 1))
    expect(onDeleteComment).toHaveBeenCalledWith('c1')
    confirmSpy.mockRestore()
  })
})

describe('AttachmentSection', () => {
  it('shows a loading skeleton', () => {
    const { container } = render(<AttachmentSection attachments={[]} leadId="lead-1" isLoading />)
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0)
  })

  it('shows the empty attachments state and upload prompt', () => {
    render(<AttachmentSection attachments={[]} leadId="lead-1" />)
    expect(screen.getByText('Pièces jointes (0)')).toBeInTheDocument()
    expect(screen.getByText('Glissez-déposez vos fichiers ici')).toBeInTheDocument()
    expect(screen.getByText('Aucune pièce jointe')).toBeInTheDocument()
  })

  it('lists attachments, uploads, downloads, and deletes files', async () => {
    const user = userEvent.setup()
    const onUploadAttachment = jest.fn()
    const onDeleteAttachment = jest.fn()
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true)
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    render(
      <AttachmentSection
        attachments={[attachment]}
        leadId="lead-1"
        onUploadAttachment={onUploadAttachment}
        onDeleteAttachment={onDeleteAttachment}
      />
    )
    expect(screen.getByText('Pièces jointes (1)')).toBeInTheDocument()
    expect(screen.getByText('notes.pdf')).toBeInTheDocument()
    expect(screen.getByText('2 KB')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('PDF')).toBeInTheDocument()

    const file = new File(['hello'], 'hello.txt', { type: 'text/plain' })
    const input = document.querySelector('input[type="file"]')
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('Expected file input')
    }
    fireEvent.change(input, { target: { files: [file] } })
    expect(onUploadAttachment).toHaveBeenCalledWith(file)

    const card = screen.getByText('notes.pdf').closest('.border')
    if (!card) {
      throw new Error('Expected attachment card')
    }
    const buttons = card.querySelectorAll('button')
    await user.click(requireAt(buttons, 0))
    expect(clickSpy).toHaveBeenCalled()
    await user.click(requireAt(buttons, 1))
    expect(onDeleteAttachment).toHaveBeenCalledWith('a1')
    confirmSpy.mockRestore()
    clickSpy.mockRestore()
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

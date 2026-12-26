import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskCreationForm } from '@/components/forms/TaskCreationForm'
import { TaskEditForm } from '@/components/forms/TaskEditForm'
import { ToastProvider } from '@/components/ui/toast'
import { useAuth } from '@/contexts/AuthContext'
import { usersApi } from '@/lib/usersApi'
import { Task } from '@/types/task'
import { UserInfo } from '@/types/auth'

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}))

jest.mock('@/lib/usersApi', () => ({
  usersApi: {
    getSimpleUsers: jest.fn(),
  },
}))

const mockedUseAuth = jest.mocked(useAuth)
const mockedGetSimpleUsers = jest.mocked(usersApi.getSimpleUsers)

const regularUser: UserInfo = {
  id: 'user-1',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  fullName: 'Ada Lovelace',
  roles: ['User'],
}

const adminUser: UserInfo = {
  ...regularUser,
  id: 'admin-1',
  firstName: 'Grace',
  lastName: 'Hopper',
  email: 'grace@example.com',
  fullName: 'Grace Hopper',
  roles: ['admin'],
}

function authValue(user: UserInfo | null) {
  return {
    user,
    organization: null,
    accessToken: null,
    refreshToken: null,
    isAuthenticated: Boolean(user),
    isLoading: false,
    error: null,
    login: jest.fn(),
    register: jest.fn(),
    registerWithInvitation: jest.fn(),
    logout: jest.fn(),
    refreshAuth: jest.fn(),
    clearError: jest.fn(),
    updateUser: jest.fn(),
  }
}

function renderWithToast(ui: React.ReactElement) {
  return render(<ToastProvider>{ui}</ToastProvider>)
}

beforeAll(() => {
  HTMLElement.prototype.hasPointerCapture = () => false
  HTMLElement.prototype.setPointerCapture = () => undefined
  HTMLElement.prototype.releasePointerCapture = () => undefined
  HTMLElement.prototype.scrollIntoView = () => undefined
})

const sampleTask: Task = {
  id: 'task-1',
  title: 'Appeler le client',
  description: 'Discuter du devis',
  type: 'Call',
  status: 'Pending',
  dueDate: '2026-03-20T15:30:00.000Z',
  priority: 'Medium',
  notes: 'Notes internes',
  durationMinutes: 45,
  assignedUserId: 'user-1',
  organizationId: 'org-1',
  createdAt: '2026-03-01T00:00:00.000Z',
  updatedAt: '2026-03-01T00:00:00.000Z',
  hasReminder: false,
  reminderSent: false,
  isRecurring: false,
  isOverdue: false,
  isCompleted: false,
  isToday: false,
}

describe('TaskCreationForm', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockedUseAuth.mockReturnValue(authValue(regularUser))
    mockedGetSimpleUsers.mockResolvedValue([
      {
        id: 'admin-1',
        firstName: 'Grace',
        lastName: 'Hopper',
        fullName: 'Grace Hopper',
        email: 'grace@example.com',
      },
    ])
  })

  it('shows validation errors when required fields are empty', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn()
    renderWithToast(
      <TaskCreationForm onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    expect(await screen.findByText('Assigné automatiquement à vous')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Créer la tâche' }))

    expect(await screen.findByText('Le titre est requis')).toBeInTheDocument()
    expect(screen.getByText("La date d'échéance est requise")).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a complete task for a non-admin user and resets the form', async () => {
    const user = userEvent.setup({ delay: null })
    const onSubmit = jest.fn().mockResolvedValue(undefined)
    renderWithToast(
      <TaskCreationForm leadId="lead-9" onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    await screen.findByText('Ada Lovelace (vous)')
    fireEvent.change(screen.getByLabelText('Titre de la tâche *'), { target: { value: 'Relancer le prospect' } })
    await user.click(screen.getByRole('button', { name: /Email/ }))
    await user.click(screen.getByRole('button', { name: /Urgente/ }))
    fireEvent.change(screen.getByLabelText("Date d'échéance *"), { target: { value: '2026-04-10' } })
    fireEvent.change(screen.getByLabelText('Heure (optionnel)'), { target: { value: '09:30' } })
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Envoyer le devis mis à jour' } })
    fireEvent.change(screen.getByLabelText('Notes privées'), { target: { value: 'Ne pas mentionner le prix' } })

    expect(screen.getByText('Aperçu de la tâche')).toBeInTheDocument()
    expect(screen.getByText(/\/100 caractères/)).toBeInTheDocument()
    expect(screen.getByText(/\/500 caractères/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Créer la tâche' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    const payload = onSubmit.mock.calls[0]?.[0]
    expect(payload.title).toBe('Relancer le prospect')
    expect(payload.type).toBe('Email')
    expect(payload.priority).toBe('Urgent')
    expect(payload.assignedUserId).toBe('user-1')
    expect(payload.leadId).toBe('lead-9')
    expect(payload.description).toBe('Envoyer le devis mis à jour')
    expect(payload.notes).toBe('Ne pas mentionner le prix')
    expect(payload.hasReminder).toBe(true)
    expect(payload.reminderMinutesBefore).toBe(60)
    expect(payload.dueDate).toEqual(expect.stringMatching(/2026-04-10/))
    expect(await screen.findByText('Tâche créée')).toBeInTheDocument()
  })

  it('includes recurrence settings when a repeating task is submitted', async () => {
    const user = userEvent.setup({ delay: null })
    const onSubmit = jest.fn().mockResolvedValue(undefined)
    renderWithToast(
      <TaskCreationForm onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    await screen.findByText('Ada Lovelace (vous)')
    fireEvent.change(screen.getByLabelText('Titre de la tâche *'), { target: { value: 'Stand-up quotidien' } })
    fireEvent.change(screen.getByLabelText("Date d'échéance *"), { target: { value: '2026-09-01' } })

    const recurrenceToggle = screen.getAllByRole('checkbox')[1]
    expect(recurrenceToggle).toBeDefined()
    if (recurrenceToggle) {
      fireEvent.click(recurrenceToggle)
    }
    fireEvent.change(screen.getByLabelText('Intervalle'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Date de fin (optionnel)'), { target: { value: '2026-10-01' } })

    await user.click(screen.getByRole('button', { name: 'Créer la tâche' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    const payload = onSubmit.mock.calls[0]?.[0]
    expect(payload.isRecurring).toBe(true)
    expect(payload.recurrencePattern).toBe('Daily')
    expect(payload.recurrenceInterval).toBe(2)
    expect(payload.recurrenceEndDate).toBe(new Date(2026, 9, 1, 23, 59, 59, 999).toISOString())
  })

  it('shows length errors for an oversized description and notes field', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn()
    renderWithToast(
      <TaskCreationForm onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    await screen.findByText('Ada Lovelace (vous)')
    fireEvent.change(screen.getByLabelText('Titre de la tâche *'), { target: { value: 'Titre valide' } })
    fireEvent.change(screen.getByLabelText("Date d'échéance *"), { target: { value: '2026-09-02' } })
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'd'.repeat(501) } })
    fireEvent.change(screen.getByLabelText('Notes privées'), { target: { value: 'n'.repeat(1001) } })
    await user.click(screen.getByRole('button', { name: 'Créer la tâche' }))

    expect(await screen.findByText('La description ne peut pas dépasser 500 caractères')).toBeInTheDocument()
    expect(screen.getByText('Les notes ne peuvent pas dépasser 1000 caractères')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a date-only due date as the end of the local day', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn().mockResolvedValue(undefined)
    renderWithToast(
      <TaskCreationForm onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    await screen.findByText('Ada Lovelace (vous)')
    fireEvent.change(screen.getByLabelText('Titre de la tâche *'), { target: { value: 'Préparer le dossier' } })
    fireEvent.change(screen.getByLabelText("Date d'échéance *"), { target: { value: '2026-05-01' } })
    await user.click(screen.getByRole('button', { name: 'Créer la tâche' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    const dueDate = onSubmit.mock.calls[0]?.[0].dueDate
    expect(typeof dueDate).toBe('string')
    const parsed = new Date(dueDate ?? '')
    expect(parsed.getHours()).toBe(23)
    expect(parsed.getMinutes()).toBe(59)
  })

  it('lets an admin load assignees, enable recurrence, and cancel', async () => {
    const user = userEvent.setup()
    const onCancel = jest.fn()
    mockedUseAuth.mockReturnValue(authValue(adminUser))
    renderWithToast(
      <TaskCreationForm onSubmit={jest.fn()} onCancel={onCancel} />
    )

    expect(await screen.findByText('1 utilisateur(s) disponible(s)')).toBeInTheDocument()
    expect(mockedGetSimpleUsers).toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /Réunion/ }))
    await user.click(screen.getByRole('button', { name: /Faible/ }))

    const reminderToggle = screen.getAllByRole('checkbox')[0]
    expect(reminderToggle).toBeDefined()
    if (reminderToggle) {
      fireEvent.click(reminderToggle)
    }
    expect(screen.queryByText("Rappeler avant l'échéance")).not.toBeInTheDocument()

    const recurrenceToggle = screen.getAllByRole('checkbox')[1]
    expect(recurrenceToggle).toBeDefined()
    if (recurrenceToggle) {
      fireEvent.click(recurrenceToggle)
    }
    expect(screen.getByText('Intervalle')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Date de fin (optionnel)'), { target: { value: '2026-12-31' } })

    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('shows an error toast when loading assignees fails for an admin', async () => {
    mockedUseAuth.mockReturnValue(authValue({ ...adminUser, roles: ['Admin'] }))
    mockedGetSimpleUsers.mockRejectedValue(new Error('network'))
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)

    renderWithToast(
      <TaskCreationForm onSubmit={jest.fn()} onCancel={jest.fn()} />
    )

    expect(await screen.findByText('Impossible de charger la liste des utilisateurs')).toBeInTheDocument()
    expect(screen.getByText('0 utilisateur(s) disponible(s)')).toBeInTheDocument()
    errorSpy.mockRestore()
  })

  it('shows a creation error toast when onSubmit rejects', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn().mockRejectedValue(new Error('save failed'))
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    renderWithToast(
      <TaskCreationForm onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    await screen.findByText('Ada Lovelace (vous)')
    fireEvent.change(screen.getByLabelText('Titre de la tâche *'), { target: { value: 'Tâche en échec' } })
    fireEvent.change(screen.getByLabelText("Date d'échéance *"), { target: { value: '2026-06-01' } })
    await user.click(screen.getByRole('button', { name: 'Créer la tâche' }))

    expect(await screen.findByText('Erreur de création')).toBeInTheDocument()
    errorSpy.mockRestore()
  })

  it('applies default values and disables actions while loading', async () => {
    renderWithToast(
      <TaskCreationForm
        onSubmit={jest.fn()}
        onCancel={jest.fn()}
        isLoading
        defaultValues={{
          title: 'Tâche préremplie',
          type: 'Note',
          priority: 'High',
          dueDate: '2026-07-01',
          assignedUserId: 'user-1',
        }}
      />
    )

    expect(screen.getByDisplayValue('Tâche préremplie')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Création...' })).toBeDisabled()
  })

  it('updates duration and reminder delay from the select menus', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 })
    renderWithToast(
      <TaskCreationForm onSubmit={jest.fn()} onCancel={jest.fn()} />
    )

    await screen.findByText('Ada Lovelace (vous)')
    const comboboxes = screen.getAllByRole('combobox')
    expect(comboboxes.length).toBeGreaterThanOrEqual(2)

    const durationSelect = comboboxes[0]
    const reminderSelect = comboboxes[1]
    if (!durationSelect || !reminderSelect) {
      throw new Error('Expected duration and reminder selects')
    }

    await user.click(durationSelect)
    await user.click(await screen.findByRole('option', { name: /^1 heure$/ }))
    expect(durationSelect).toHaveTextContent('1 heure')

    await user.click(reminderSelect)
    await user.click(await screen.findByRole('option', { name: /^15 minutes avant$/ }))
    expect(reminderSelect).toHaveTextContent('15 minutes avant')
  }, 20000)

  it('lets an admin pick an assignee from the loaded user list', async () => {
    const user = userEvent.setup()
    mockedUseAuth.mockReturnValue(authValue(adminUser))
    mockedGetSimpleUsers.mockResolvedValue([
      {
        id: 'admin-1',
        firstName: 'Grace',
        lastName: 'Hopper',
        fullName: 'Grace Hopper',
        email: 'grace@example.com',
      },
      {
        id: 'user-2',
        firstName: 'Alan',
        lastName: 'Turing',
        fullName: 'Alan Turing',
        email: 'alan@example.com',
      },
    ])

    renderWithToast(
      <TaskCreationForm onSubmit={jest.fn()} onCancel={jest.fn()} />
    )

    expect(await screen.findByText('2 utilisateur(s) disponible(s)')).toBeInTheDocument()
    const assigneeSelect = screen.getAllByRole('combobox')[1]
    expect(assigneeSelect).toBeDefined()
    if (assigneeSelect) {
      await user.click(assigneeSelect)
    }
    await user.click(await screen.findByRole('option', { name: 'Alan Turing' }))
    expect(screen.getAllByText('Alan Turing').length).toBeGreaterThan(0)
  })

  it('falls back to the email when the current user has no name', async () => {
    mockedUseAuth.mockReturnValue(authValue({
      ...regularUser,
      firstName: '',
      lastName: '',
      fullName: '',
    }))
    renderWithToast(
      <TaskCreationForm onSubmit={jest.fn()} onCancel={jest.fn()} />
    )
    expect(await screen.findByText('(vous)')).toBeInTheDocument()
  })
})

describe('TaskEditForm', () => {
  it('renders the existing task and submits updated values', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn().mockResolvedValue(undefined)
    renderWithToast(
      <TaskEditForm task={sampleTask} onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    expect(screen.getByDisplayValue('Appeler le client')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Discuter du devis')).toBeInTheDocument()

    const title = screen.getByLabelText('Titre *')
    await user.clear(title)
    await user.type(title, 'Relancer après la réunion')
    await user.click(screen.getByRole('button', { name: /Document/ }))
    await user.click(screen.getByRole('button', { name: /Élevée/ }))
    await user.click(screen.getByRole('button', { name: 'Mettre à jour' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0]?.[0]).toBe('task-1')
    const payload = onSubmit.mock.calls[0]?.[1]
    expect(payload.title).toBe('Relancer après la réunion')
    expect(payload.type).toBe('Document')
    expect(payload.priority).toBe('High')
    expect(payload.description).toBe('Discuter du devis')
    expect(payload.notes).toBe('Notes internes')
    expect(payload.assignedUserId).toBe('user-1')
    expect(payload.durationMinutes).toBe(45)
    expect(await screen.findByText('Tâche mise à jour')).toBeInTheDocument()
  })

  it('shows a validation error when the title is cleared', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn()
    renderWithToast(
      <TaskEditForm task={sampleTask} onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    await user.clear(screen.getByLabelText('Titre *'))
    await user.click(screen.getByRole('button', { name: 'Mettre à jour' }))

    expect(await screen.findByText('Le titre est requis')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a date without a time as the end of the local day', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn().mockResolvedValue(undefined)
    renderWithToast(
      <TaskEditForm
        task={(() => {
          const { description: _description, notes: _notes, ...taskWithoutOptionalText } = sampleTask
          return { ...taskWithoutOptionalText, dueDate: '2026-08-12T00:00:00.000Z' }
        })()}
        onSubmit={onSubmit}
        onCancel={jest.fn()}
      />
    )

    fireEvent.change(screen.getByLabelText('Heure (optionnel)'), { target: { value: '' } })
    await user.click(screen.getByRole('button', { name: 'Mettre à jour' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    const dueDate = onSubmit.mock.calls[0]?.[1].dueDate
    expect(typeof dueDate).toBe('string')
    const parsed = new Date(dueDate ?? '')
    expect(parsed.getHours()).toBe(23)
  })

  it('calls onCancel from both cancel buttons and shows the loading label', async () => {
    const user = userEvent.setup()
    const onCancel = jest.fn()
    const { rerender } = renderWithToast(
      <TaskEditForm task={sampleTask} onSubmit={jest.fn()} onCancel={onCancel} />
    )

    const cancelButtons = screen.getAllByRole('button', { name: 'Annuler' })
    expect(cancelButtons).toHaveLength(2)
    await user.click(cancelButtons[0]!)
    await user.click(cancelButtons[1]!)
    expect(onCancel).toHaveBeenCalledTimes(2)

    rerender(
      <ToastProvider>
        <TaskEditForm task={sampleTask} onSubmit={jest.fn()} onCancel={onCancel} isLoading />
      </ToastProvider>
    )
    expect(screen.getByRole('button', { name: 'Mise à jour...' })).toBeDisabled()
  })

  it('shows an error toast when the update callback rejects', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn().mockRejectedValue(new Error('update failed'))
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    renderWithToast(
      <TaskEditForm task={sampleTask} onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    await user.click(screen.getByRole('button', { name: 'Mettre à jour' }))
    expect(await screen.findByText('Erreur de mise à jour')).toBeInTheDocument()
    errorSpy.mockRestore()
  })

  it('handles a task without a due date by requiring one on submit', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn()
    renderWithToast(
      <TaskEditForm
        task={(() => {
          const { durationMinutes: _durationMinutes, ...taskWithoutDuration } = sampleTask
          return { ...taskWithoutDuration, dueDate: '', assignedUserId: '' }
        })()}
        onSubmit={onSubmit}
        onCancel={jest.fn()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Mettre à jour' }))
    expect(await screen.findByText("La date d'échéance est requise")).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('shows length errors when description and notes exceed their limits', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn()
    renderWithToast(
      <TaskEditForm task={sampleTask} onSubmit={onSubmit} onCancel={jest.fn()} />
    )

    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'd'.repeat(501) } })
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'n'.repeat(1001) } })
    await user.click(screen.getByRole('button', { name: 'Mettre à jour' }))

    expect(await screen.findByText('La description ne peut pas dépasser 500 caractères')).toBeInTheDocument()
    expect(screen.getByText('Les notes ne peuvent pas dépasser 1000 caractères')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

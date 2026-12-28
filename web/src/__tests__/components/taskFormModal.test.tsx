import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen, waitFor } from '@/__tests__/utils/test-utils'
import { TaskFormModal } from '@/components/tasks/TaskFormModal'
import { useAuth } from '@/contexts/AuthContext'
import { leadsApi } from '@/lib/api'
import { usersApi } from '@/lib/usersApi'
import type { UserInfo } from '@/types/auth'
import type { CreateTaskDto, Task } from '@/types/task'

jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }))
jest.mock('@/lib/usersApi', () => ({ usersApi: { getSimpleUsers: jest.fn() } }))
jest.mock('@/lib/api', () => ({ leadsApi: { getLeads: jest.fn() } }))

const getSimpleUsers = jest.mocked(usersApi.getSimpleUsers)
const getLeads = leadsApi.getLeads as jest.Mock

const ada: UserInfo = {
  id: 'user-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', fullName: 'Ada Lovelace', roles: ['User'],
}
const signIn = (user: UserInfo) => jest.mocked(useAuth).mockReturnValue({ user } as ReturnType<typeof useAuth>)

const task: Task = {
  id: 'task-1', title: 'Appeler le client', description: 'Discuter du devis', notes: 'Notes internes', type: 'Call', status: 'Pending',
  dueDate: new Date(2026, 2, 20, 15, 30).toISOString(), priority: 'Medium', durationMinutes: 45, leadId: 'lead-1', assignedUserId: 'user-1',
  organizationId: 'org-1', createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z',
  hasReminder: false, reminderSent: false, isRecurring: false, isOverdue: false, isCompleted: false, isToday: false,
}

type Props = Partial<React.ComponentProps<typeof TaskFormModal>>

function show(props: Props = {}) {
  const user = userEvent.setup({ delay: null })
  const onSubmit = jest.fn<Promise<unknown>, [CreateTaskDto]>().mockResolvedValue(undefined)
  const onClose = jest.fn()
  render(<TaskFormModal isOpen onClose={onClose} onSubmit={onSubmit} {...props} />)
  return { user, onSubmit, onClose }
}

const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const details = () => screen.getByRole('button', { name: 'Plus de détails' })

beforeEach(() => {
  jest.clearAllMocks()
  signIn(ada)
  getSimpleUsers.mockResolvedValue([])
  getLeads.mockResolvedValue({ data: [{ id: 'lead-1', title: 'Devis', firstName: 'Grace', lastName: 'Hopper', company: 'Marine' }], totalCount: 1 })
})

describe('creating a task', () => {
  it('says what is missing, next to each field, and sends nothing', async () => {
    const { user, onSubmit } = show()
    expect(await screen.findByRole('option', { name: 'Grace Hopper, Marine' })).toBeInTheDocument()
    fill("Date d'échéance", '')
    await user.click(screen.getByRole('button', { name: 'Créer' }))
    expect(screen.getByText('Le titre est requis')).toBeInTheDocument()
    expect(screen.getByText('Le lead est requis')).toBeInTheDocument()
    expect(screen.getByText("La date d'échéance est requise")).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('sends everything that was filled in, then closes', async () => {
    const { user, onSubmit, onClose } = show()
    await screen.findByRole('option', { name: 'Grace Hopper, Marine' })
    await user.click(screen.getByRole('radio', { name: 'Courriel' }))
    await user.selectOptions(screen.getByLabelText('Lead'), 'lead-1')
    fill('Titre', '  Relancer le prospect ')
    fill("Date d'échéance", '2026-04-10')
    fill('Heure (optionnel)', '09:30')
    await user.click(details())
    await user.selectOptions(screen.getByLabelText('Priorité'), 'Urgente')
    fill('Description', 'Envoyer le devis')
    fill('Notes', 'Ne pas parler du prix')
    await user.click(screen.getByRole('button', { name: 'Créer' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Relancer le prospect', type: 'Email', priority: 'Urgent', leadId: 'lead-1', assignedUserId: 'user-1',
      dueDate: new Date(2026, 3, 10, 9, 30).toISOString(), description: 'Envoyer le devis', notes: 'Ne pas parler du prix',
      hasReminder: true, reminderMinutesBefore: 60, isRecurring: false,
    })
  })

  it('is due at the end of the day, without a reminder, when no time is given', async () => {
    const { user, onSubmit } = show({ leadId: 'lead-9' })
    expect(screen.queryByLabelText('Lead')).not.toBeInTheDocument()
    expect(getLeads).not.toHaveBeenCalled()
    fill('Titre', 'Préparer le dossier')
    fill("Date d'échéance", '2026-05-01')
    await user.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    const sent = onSubmit.mock.calls[0]![0]
    expect(sent).toMatchObject({ leadId: 'lead-9', hasReminder: false })
    const due = new Date(sent.dueDate)
    expect([due.getDate(), due.getHours(), due.getMinutes()]).toEqual([1, 23, 59])
  })

  it('repeats, and reminds when asked to', async () => {
    const { user, onSubmit } = show({ leadId: 'lead-1' })
    fill('Titre', 'Point hebdomadaire')
    fill("Date d'échéance", '2026-09-01')
    await user.click(details())
    await user.selectOptions(screen.getByLabelText('Rappel'), '15 minutes avant')
    expect(screen.queryByLabelText('Intervalle')).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Fréquence'), 'Quotidien')
    fill('Intervalle', '2')
    fill('Date de fin (optionnel)', '2026-10-01')
    await user.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      hasReminder: true, reminderMinutesBefore: 15, isRecurring: true, recurrencePattern: 'Daily', recurrenceInterval: 2,
      recurrenceEndDate: new Date(2026, 9, 1, 23, 59, 59, 999).toISOString(),
    })))
  })

  it('starts with what is suggested', () => {
    show({ leadId: 'lead-1', suggestion: { title: 'Relancer Grace', type: 'Meeting', dueDate: new Date(2026, 6, 1).toISOString() } })
    expect(screen.getByLabelText('Titre')).toHaveValue('Relancer Grace')
    expect(screen.getByRole('radio', { name: 'Réunion' })).toBeChecked()
    expect(screen.getByLabelText("Date d'échéance")).toHaveValue('2026-07-01')
  })

  it('stays open with what was typed when it is not saved', async () => {
    const { user, onSubmit, onClose } = show({ leadId: 'lead-1' })
    onSubmit.mockRejectedValueOnce(new Error('refused'))
    fill('Titre', 'Tâche en échec')
    await user.click(screen.getByRole('button', { name: 'Créer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de créer la tâche')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Titre')).toHaveValue('Tâche en échec')
    expect(screen.getByRole('button', { name: 'Créer' })).toBeEnabled()
  })

  it('cannot be sent twice while it is saving', async () => {
    const { user, onSubmit } = show({ leadId: 'lead-1' })
    onSubmit.mockReturnValueOnce(new Promise(() => undefined))
    fill('Titre', 'Une seule fois')
    const button = screen.getByRole('button', { name: 'Créer' })
    await user.click(button)
    expect(button).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
  })

  it('limits the texts to what the API keeps', () => {
    show({ leadId: 'lead-1' })
    expect(screen.getByLabelText('Titre')).toHaveAttribute('maxlength', '200')
    expect(screen.getByLabelText('Description')).toHaveAttribute('maxlength', '2000')
    expect(screen.getByLabelText('Notes')).toHaveAttribute('maxlength', '1000')
  })
})

describe('who does the task', () => {
  it('is only a question for an admin', () => {
    show()
    expect(screen.queryByLabelText(/Assign/)).not.toBeInTheDocument()
    expect(getSimpleUsers).not.toHaveBeenCalled()
  })

  it('is chosen among the team by an admin', async () => {
    signIn({ ...ada, roles: ['Admin'] })
    getSimpleUsers.mockResolvedValue([
      { id: 'user-1', firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada Lovelace', email: 'ada@example.com' },
      { id: 'user-2', firstName: 'Alan', lastName: 'Turing', fullName: 'Alan Turing', email: 'alan@example.com' },
    ])
    const { user, onSubmit } = show({ leadId: 'lead-1' })
    await screen.findByRole('option', { name: 'Alan Turing', hidden: true })
    fill('Titre', 'Déléguer')
    await user.click(details())
    await user.selectOptions(screen.getByLabelText(/Assign/), 'Alan Turing')
    await user.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ assignedUserId: 'user-2' })))
  })

  it('says when the team could not be loaded, and keeps the admin', async () => {
    signIn({ ...ada, roles: ['admin'] })
    getSimpleUsers.mockRejectedValue(new Error('network'))
    show({ leadId: 'lead-1' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger la liste des utilisateurs')
    expect(screen.getByLabelText(/Assign/)).toHaveValue('user-1')
  })

  it('says when the leads could not be loaded', async () => {
    getLeads.mockRejectedValue(new Error('network'))
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les leads')
  })
})

describe('editing a task', () => {
  it('starts from the task, and sends what was changed', async () => {
    const { user, onSubmit, onClose } = show({ task, leadId: 'lead-1' })
    expect(screen.getByLabelText('Titre')).toHaveValue('Appeler le client')
    expect(screen.getByLabelText("Date d'échéance")).toHaveValue('2026-03-20')
    expect(screen.getByLabelText('Heure (optionnel)')).toHaveValue('15:30')
    fill('Titre', 'Relancer après la réunion')
    await user.click(screen.getByRole('radio', { name: 'Document' }))
    await user.click(details())
    await user.selectOptions(screen.getByLabelText('Priorité'), 'Élevée')
    await user.clear(screen.getByLabelText('Notes'))
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const sent = onSubmit.mock.calls[0]![0]
    expect(sent).toMatchObject({
      title: 'Relancer après la réunion', type: 'Document', priority: 'High', description: 'Discuter du devis', notes: '',
      assignedUserId: 'user-1', dueDate: task.dueDate,
    })
    expect(sent).not.toHaveProperty('hasReminder') // It was not touched
  })

  it('is due at the end of the day once its time is removed', async () => {
    const { user, onSubmit } = show({ task, leadId: 'lead-1' })
    fill('Heure (optionnel)', '')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(new Date(onSubmit.mock.calls[0]![0].dueDate).getHours()).toBe(23)
  })

  it('asks for a title and a date when there is none', async () => {
    const { user, onSubmit } = show({ task: { ...task, dueDate: '' }, leadId: 'lead-1' })
    await user.clear(screen.getByLabelText('Titre'))
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(screen.getByText('Le titre est requis')).toBeInTheDocument()
    expect(screen.getByText("La date d'échéance est requise")).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('keeps a reminder and a repetition that the lists do not offer', () => {
    show({
      task: { ...task, hasReminder: true, reminderMinutesBefore: 45, isRecurring: true, recurrencePattern: 'Custom', recurrenceInterval: 3 },
      leadId: 'lead-1',
    })
    expect(screen.getByLabelText('Rappel')).toHaveValue('45')
    expect(screen.getByLabelText('Fréquence')).toHaveValue('Custom')
    expect(screen.getByLabelText('Intervalle')).toHaveValue(3)
  })

  it('says when the change was not saved', async () => {
    const { user, onSubmit, onClose } = show({ task, leadId: 'lead-1' })
    onSubmit.mockRejectedValueOnce(new Error('refused'))
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de modifier la tâche')
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

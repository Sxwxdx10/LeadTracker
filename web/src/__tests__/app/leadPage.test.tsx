import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import LeadDetailPage from '@/app/leads/[id]/page'
import { ToastProvider } from '@/components/ui/toast'
import { tasksApi } from '@/lib/tasksApi'
import type { Lead } from '@/types/lead'
import type { Task } from '@/types/task'

const updateLead = jest.fn()
const ada = {
  id: 'lead-1', title: 'Ada', firstName: 'Ada', lastName: 'Lovelace', status: 'Open', stageId: 's1', probability: 80,
  phoneNumber: '+15145550119', email: 'ada@example.com', createdAt: '2027-01-01T00:00:00Z',
} as Lead
let mockLead: { data?: Lead; error?: unknown }

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'lead-1' }), useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }))
jest.mock('@/lib/tasksApi')
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
jest.mock('@/hooks/useLeads', () => ({
  useLead: () => mockLead,
  useStages: () => ({ data: [{ id: 's2', name: 'Qualifié', order: 2 }, { id: 's1', name: 'Nouveau', order: 1 }, { id: 's3', name: 'Gagné', order: 3 }] }),
  useUpdateLead: () => ({ mutateAsync: updateLead }),
  useDeleteLead: () => ({ mutateAsync: jest.fn() }),
}))

const api = jest.mocked(tasksApi)
const task = (id: string, title: string, dueDate: string, status: Task['status'] = 'Pending') =>
  ({ id, title, dueDate, status, type: 'Call', priority: 'Medium', assignedUserId: 'me', leadId: 'lead-1' }) as Task

const open = (tasks: Task[] = [], lead: typeof mockLead = { data: ada }) => {
  mockLead = lead
  api.getTasksByLead.mockResolvedValue(tasks)
  render(<ToastProvider><LeadDetailPage /></ToastProvider>)
  return userEvent.setup({ delay: null })
}
const nextAction = async () => within(await screen.findByRole('region', { name: 'Prochaine action' }))

beforeEach(() => {
  jest.clearAllMocks()
  updateLead.mockResolvedValue({})
  api.getActivities.mockResolvedValue([])
  api.getComments.mockResolvedValue([])
  api.getAttachments.mockResolvedValue([])
})

it('shows the activities, comments and attachments of the lead', async () => {
  const user = open()
  await user.click(screen.getByRole('tab', { name: 'Activités' }))
  expect(await screen.findByText('Aucune activité')).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Commentaires' }))
  expect(await screen.findByText('Aucun commentaire')).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Pièces jointes' }))
  expect(await screen.findByText('Aucune pièce jointe')).toBeInTheDocument()
  expect(tasksApi.getAttachments).toHaveBeenCalledWith('lead-1')
})

it('changes only the stage, from the steps or from the list', async () => {
  const user = open()
  const steps = within(screen.getByRole('group', { name: 'Étapes' })).getAllByRole('button')
  expect(steps.map((step) => step.textContent)).toEqual(['Nouveau', 'Qualifié', 'Gagné'])
  expect(steps[0]).toHaveAttribute('aria-pressed', 'true')
  await user.click(steps[0]!)
  expect(updateLead).not.toHaveBeenCalled()
  await user.click(steps[1]!)
  expect(updateLead).toHaveBeenLastCalledWith({ id: 'lead-1', data: { title: 'Ada', stageId: 's2' } })
  fireEvent.change(screen.getByLabelText('Étape du lead'), { target: { value: 's3' } })
  expect(updateLead).toHaveBeenLastCalledWith({ id: 'lead-1', data: { title: 'Ada', stageId: 's3' } })
})

it('leads with the task that is due first, and the ways to reach the lead', async () => {
  const user = open([task('t2', 'Envoyer le devis', '2099-02-01T15:00:00Z'), task('t1', 'Appeler Ada', '2099-01-01T15:00:00Z')])
  const card = await nextAction()
  expect(card.getByRole('heading', { name: 'Appeler Ada' })).toBeInTheDocument()
  expect(card.getByRole('link', { name: 'Appeler Ada' })).toHaveAttribute('href', 'tel:+15145550119')
  expect(card.getByRole('link', { name: 'Écrire à Ada' })).toHaveAttribute('href', 'mailto:ada@example.com')
  expect(within(screen.getByRole('tabpanel')).queryByText('Appeler Ada')).not.toBeInTheDocument()
  expect(within(screen.getByRole('tabpanel')).getByText('Envoyer le devis')).toBeInTheDocument()

  api.getTasksByLead.mockResolvedValue([task('t2', 'Envoyer le devis', '2099-02-01T15:00:00Z')])
  await user.click(card.getByRole('button', { name: "C'est fait" }))
  expect(api.completeTask).toHaveBeenCalledWith('t1')
  await waitFor(async () => expect((await nextAction()).getByRole('heading', { name: 'Envoyer le devis' })).toBeInTheDocument())
})

it('plans the follow-up in two clicks when nothing is planned', async () => {
  const user = open()
  const card = await nextAction()
  expect(card.getByText("Rien n'est prévu avec ce lead.")).toBeInTheDocument()
  await user.click(card.getByRole('button', { name: 'Planifier la relance' }))
  expect(screen.getByLabelText('Titre')).toHaveValue('Relancer Ada Lovelace')
  await user.click(screen.getByRole('button', { name: 'Créer' }))
  await waitFor(() => expect(api.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Relancer Ada Lovelace', type: 'Call', leadId: 'lead-1' })))
  expect(await screen.findByText('Tâche créée')).toBeInTheDocument()
})

it('edits a task, and deletes one only once confirmed', async () => {
  const user = open([task('t1', 'Appeler Ada', '2099-01-01T15:00:00Z')])
  const card = await nextAction()
  await user.click(card.getByRole('button', { name: 'Modifier la tâche' }))
  fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Rappeler Ada' } })
  await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
  await waitFor(() => expect(api.updateTask).toHaveBeenCalledWith('t1', expect.objectContaining({ title: 'Rappeler Ada' })))

  await user.click(card.getByRole('button', { name: 'Supprimer la tâche' }))
  expect(api.deleteTask).not.toHaveBeenCalled()
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Supprimer' }))
  await waitFor(() => expect(api.deleteTask).toHaveBeenCalledWith('t1'))
})

it('says when a task could not be completed or deleted', async () => {
  const user = open([task('t1', 'Appeler Ada', '2099-01-01T15:00:00Z')])
  const card = await nextAction()
  api.completeTask.mockRejectedValueOnce(new Error('offline'))
  await user.click(card.getByRole('button', { name: "C'est fait" }))
  expect(await screen.findByText('Impossible de terminer la tâche.')).toBeInTheDocument()
  api.deleteTask.mockRejectedValueOnce(new Error('offline'))
  await user.click(card.getByRole('button', { name: 'Supprimer la tâche' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Supprimer' }))
  expect(await screen.findByText('Impossible de supprimer la tâche.')).toBeInTheDocument()
})

it('does not ask to follow up a lead that is won', async () => {
  open([], { data: { ...ada, status: 'Won' } as Lead })
  expect(await screen.findByRole('button', { name: 'Nouvelle tâche' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Prochaine action' })).not.toBeInTheDocument()
  expect(screen.getByText('Gagné', { selector: 'h1 *' })).toBeInTheDocument()
})

it('writes the phone number the way people do', () => {
  open()
  expect(screen.getByRole('link', { name: '514 555-0119' })).toHaveAttribute('href', 'tel:+15145550119')
})

it('says when the lead is not there', () => {
  open([], { error: new Error('404') })
  expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  expect(screen.getByRole('link')).toHaveAttribute('href', '/leads')
})

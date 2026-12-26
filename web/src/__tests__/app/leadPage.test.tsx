import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen } from '@/__tests__/utils/test-utils'
import LeadDetailPage from '@/app/leads/[id]/page'
import { ToastProvider } from '@/components/ui/toast'
import { tasksApi } from '@/lib/tasksApi'

const updateLead = jest.fn()

jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'lead-1' }), useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }))
jest.mock('@/lib/tasksApi')
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
jest.mock('@/hooks/useLeads', () => ({
  useLead: () => ({ data: { id: 'lead-1', title: 'Ada', firstName: 'Ada', lastName: 'Lovelace', status: 'Open', stageId: 's1', probability: 80 } }),
  useStages: () => ({ data: [{ id: 's1', name: 'Nouveau' }, { id: 's2', name: 'Qualifié' }] }),
  useUpdateLead: () => ({ mutateAsync: updateLead }),
  useDeleteLead: () => ({ mutateAsync: jest.fn() }),
}))

beforeEach(() => {
  jest.mocked(tasksApi.getTasksByLead).mockResolvedValue([])
  jest.mocked(tasksApi.getActivities).mockResolvedValue([])
  jest.mocked(tasksApi.getComments).mockResolvedValue([])
  jest.mocked(tasksApi.getAttachments).mockResolvedValue([])
  render(<ToastProvider><LeadDetailPage /></ToastProvider>)
})

it('shows the activities, comments and attachments of the lead', async () => {
  const user = userEvent.setup()
  await user.click(screen.getByRole('tab', { name: 'Activités' }))
  expect(await screen.findByText('Aucune activité')).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Commentaires' }))
  expect(await screen.findByText('Aucun commentaire')).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Pièces jointes' }))
  expect(await screen.findByText('Aucune pièce jointe')).toBeInTheDocument()
  expect(tasksApi.getAttachments).toHaveBeenCalledWith('lead-1')
})

it('changes only the stage', () => {
  fireEvent.change(screen.getByLabelText('Étape du lead'), { target: { value: 's2' } })
  expect(updateLead).toHaveBeenCalledWith({ id: 'lead-1', data: { title: 'Ada', stageId: 's2' } })
})

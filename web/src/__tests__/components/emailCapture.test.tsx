import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EmailCaptureForm } from '@/components/leads/import/EmailCaptureForm'
import { ToastProvider } from '@/components/ui/toast'
import { leadsApi } from '@/lib/api'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', firstName: 'Mia', lastName: 'Roy', email: 'mia@example.com' } }),
}))
jest.mock('@/hooks/useLeads', () => ({ useStages: () => ({ data: [{ id: 's1', name: 'Nouveau' }], refetch: jest.fn() }) }))
jest.mock('@/lib/api', () => ({ leadsApi: { captureLead: jest.fn() } }))
jest.mock('@/lib/usersApi', () => ({ usersApi: { getSimpleUsers: () => Promise.resolve([]) } }))

const captureLead = jest.mocked(leadsApi.captureLead)
const EMAIL = 'De : Ada Lovelace <ada@engines.example>\nObjet : Soumission\n\nBonjour, appelez-moi au 514 555-1212.'

function show() {
  const props = { onSuccess: jest.fn(), onCancel: jest.fn() }
  render(<ToastProvider><EmailCaptureForm {...props} /></ToastProvider>)
  return props
}

function read(text: string) {
  fireEvent.change(screen.getByLabelText('Collez le courriel du lead'), { target: { value: text } })
  return userEvent.click(screen.getByRole('button', { name: 'Lire le courriel' }))
}

const confirm = () => screen.getByRole('button', { name: 'Confirmer et enregistrer' })

beforeEach(() => captureLead.mockReset())

it('shows the sender, the subject, the contact and the message, and saves them once confirmed', async () => {
  captureLead.mockResolvedValue({ lead: { id: 'l1' } } as never)
  const props = show()
  expect(screen.getByRole('button', { name: 'Lire le courriel' })).toBeDisabled()
  await read(EMAIL)

  expect(screen.getByText('Ada Lovelace <ada@engines.example>')).toBeInTheDocument()
  expect(screen.getByText('Soumission')).toBeInTheDocument()
  expect(screen.getByLabelText('Prénom')).toHaveValue('Ada')
  expect(screen.getByLabelText('Téléphone')).toHaveValue('+15145551212')
  const message = screen.getByLabelText('Message gardé dans les notes du lead')
  expect(message).toHaveValue('De : Ada Lovelace <ada@engines.example>\nObjet : Soumission\n\nBonjour, appelez-moi au 514 555-1212.')
  expect(captureLead).not.toHaveBeenCalled()

  fireEvent.change(message, { target: { value: ' Veut une soumission ' } })
  await userEvent.click(confirm())
  await waitFor(() => expect(props.onSuccess).toHaveBeenCalledTimes(1))
  expect(captureLead).toHaveBeenCalledWith({
    lead: expect.objectContaining({ firstName: 'Ada', email: 'ada@engines.example', notes: 'Veut une soumission', source: 'Courriel', stageId: 's1' }),
    nextStep: expect.objectContaining({ title: 'Relancer Ada Lovelace', type: 'Call', assignedUserId: 'me' }),
  })
})

it('says what was not found, and goes back to the pasted text', async () => {
  show()
  await read('bonjour')

  expect(screen.getAllByText('Non trouvé dans le texte collé')).toHaveLength(2)
  expect(screen.getByText(/Aucune coordonnée trouvée dans le courriel/)).toBeInTheDocument()
  expect(confirm()).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Changer le courriel' }))
  expect(screen.getByLabelText('Collez le courriel du lead')).toHaveValue('bonjour')
})

it('asks to shorten a message that is too long, instead of cutting it', async () => {
  show()
  await read(`From: Ada <ada@example.com>\nSubject: Hi\n\n${'x'.repeat(10001)}`)

  expect(screen.getByRole('alert')).toHaveTextContent(/Le message a 100\d\d caractères\. Gardez-en 10000 au maximum/)
  expect(confirm()).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Message gardé dans les notes du lead'), { target: { value: 'x'.repeat(10000) } })
  expect(confirm()).toBeEnabled()
})

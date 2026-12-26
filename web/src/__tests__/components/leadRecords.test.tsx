import type { ReactNode } from 'react'
import userEvent from '@testing-library/user-event'
import { fireEvent, render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import { ToastProvider } from '@/components/ui/toast'
import { LeadActivities, LeadAttachments, LeadComments } from '@/components/lead/LeadRecords'
import { tasksApi } from '@/lib/tasksApi'
import type { Activity, Attachment, Comment } from '@/types/task'

jest.mock('@/lib/tasksApi')
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))

const api = jest.mocked(tasksApi)

const activity: Activity = {
  id: 'act-1', title: 'Call Ada', description: 'About the quote', type: 'Call', status: 'Planned',
  scheduledAt: '2024-01-02T15:00:00Z', createdAt: '2024-01-01T00:00:00Z', userName: 'Ada Lovelace', isCompleted: false, isOverdue: true,
}

const comment = (id: string, content: string, userId = 'me', replies: Comment[] = []): Comment => ({
  id, content, userId, userName: userId === 'me' ? 'Myself' : 'Grace Hopper', replies,
  createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z',
})

const attachment: Attachment = {
  id: 'att-1', originalFileName: 'quote.pdf', fileSize: 2048, contentType: 'application/pdf',
  uploadedByUserName: 'Ada Lovelace', createdAt: '2024-01-01T00:00:00Z',
}

const show = (children: ReactNode) => render(<ToastProvider>{children}</ToastProvider>)
const item = (text: string) => screen.getByText(text).closest('li') as HTMLElement

beforeEach(() => {
  jest.resetAllMocks()
  jest.spyOn(window, 'confirm').mockReturnValue(true)
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  api.getActivities.mockResolvedValue([])
  api.getComments.mockResolvedValue([])
  api.getAttachments.mockResolvedValue([])
})

afterEach(() => jest.restoreAllMocks())

describe('activities of a lead', () => {
  it('shows what the API returns', async () => {
    api.getActivities.mockResolvedValue([
      activity,
      { ...activity, id: 'act-2', title: 'Met Ada', type: 'Meeting', status: 'Completed', isCompleted: true, isOverdue: false, completedAt: '2024-01-03T15:00:00Z', outcome: 'Signed', durationMinutes: 45 },
      { ...activity, id: 'act-3', title: 'Prefers email', type: 'Note', scheduledAt: null, isOverdue: false },
    ])
    show(<LeadActivities leadId="lead-1" />)

    expect(await screen.findByText('Activités (3)')).toBeInTheDocument()
    expect(api.getActivities).toHaveBeenCalledWith('lead-1')
    expect(within(item('Call Ada')).getByText('Appel')).toBeInTheDocument()
    expect(within(item('Call Ada')).getByText('En retard')).toBeInTheDocument()
    expect(within(item('Met Ada')).getByText('Résultat : Signed')).toBeInTheDocument()
    expect(within(item('Met Ada')).getByText('45 min')).toBeInTheDocument()
    expect(within(item('Met Ada')).queryByRole('button', { name: 'Terminer' })).not.toBeInTheDocument()
    expect(within(item('Prefers email')).queryByRole('button', { name: 'Terminer' })).not.toBeInTheDocument()
  })

  it('adds an activity, and keeps the form when it is refused', async () => {
    const user = userEvent.setup()
    show(<LeadActivities leadId="lead-1" />)
    expect(await screen.findByText('Aucune activité')).toBeInTheDocument()
    const title = screen.getByLabelText("Titre de l'activité")
    const add = screen.getByRole('button', { name: "Ajouter l'activité" })
    expect(add).toBeDisabled()
    await user.selectOptions(screen.getByLabelText("Type d'activité"), 'Réunion')
    await user.type(title, ' Demo ')
    fireEvent.change(screen.getByLabelText("Date de l'activité"), { target: { value: '2027-03-01T09:30' } })

    api.createActivity.mockRejectedValueOnce(new Error('refused'))
    await user.click(add)
    expect(await screen.findByText("L'activité n'a pas été ajoutée.")).toBeInTheDocument()
    expect(title).toHaveValue(' Demo ')

    api.createActivity.mockResolvedValueOnce(activity)
    api.getActivities.mockResolvedValue([activity])
    await user.click(add)
    expect(await screen.findByText('Call Ada')).toBeInTheDocument()
    expect(api.createActivity).toHaveBeenLastCalledWith({
      leadId: 'lead-1', type: 'Meeting', title: 'Demo', scheduledAt: new Date('2027-03-01T09:30').toISOString(),
    })
    expect(title).toHaveValue('')
  })

  it('completes an activity with its outcome and duration, and deletes one', async () => {
    const user = userEvent.setup()
    api.getActivities.mockResolvedValue([activity])
    show(<LeadActivities leadId="lead-1" />)

    await user.click(await screen.findByRole('button', { name: 'Terminer' }))
    await user.type(screen.getByLabelText('Résultat'), 'Wants a quote')
    await user.type(screen.getByLabelText('Durée en minutes'), '25')
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(api.completeActivity).toHaveBeenCalledWith('act-1', { outcome: 'Wants a quote', durationMinutes: 25 })
    await waitFor(() => expect(screen.queryByLabelText('Résultat')).not.toBeInTheDocument())

    jest.mocked(window.confirm).mockReturnValueOnce(false)
    await user.click(screen.getByRole('button', { name: "Supprimer l'activité Call Ada" }))
    expect(api.deleteActivity).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: "Supprimer l'activité Call Ada" }))
    expect(api.deleteActivity).toHaveBeenCalledWith('act-1')
  })
})

describe('comments of a lead', () => {
  it('shows replies under their comment, and lets people change only their own', async () => {
    api.getComments.mockResolvedValue([
      comment('c1', 'First call done', 'me', [comment('c2', 'Good news', 'other', [comment('c3', 'Thanks')])]),
    ])
    show(<LeadComments leadId="lead-1" />)

    expect(await screen.findByText('Notes et commentaires (3)')).toBeInTheDocument()
    const reply = within(item('First call done')).getByText('Good news').closest('li') as HTMLElement
    const answer = within(reply).getByText('Thanks').closest('li') as HTMLElement
    const buttons = (element: HTMLElement) => within(element.firstElementChild as HTMLElement).getAllByRole('button').map((button) => button.getAttribute('aria-label'))
    expect(buttons(item('First call done'))).toEqual(['Répondre', 'Modifier le commentaire']) // It has a reply
    expect(buttons(reply)).toEqual(['Répondre'])
    expect(buttons(answer)).toEqual(['Répondre', 'Modifier le commentaire', 'Supprimer le commentaire'])
  })

  it('adds, answers, edits and deletes', async () => {
    const user = userEvent.setup()
    api.getComments.mockResolvedValue([comment('c1', 'First call done')])
    show(<LeadComments leadId="lead-1" />)

    await user.type(await screen.findByLabelText('Ajouter un commentaire ou une note...'), 'New note')
    await user.click(screen.getByRole('button', { name: 'Ajouter' }))
    expect(api.createComment).toHaveBeenLastCalledWith({ leadId: 'lead-1', content: 'New note' })
    await waitFor(() => expect(screen.getByLabelText('Ajouter un commentaire ou une note...')).toHaveValue(''))

    await user.click(screen.getByRole('button', { name: 'Répondre' }))
    await user.type(screen.getByLabelText('Votre réponse'), 'An answer')
    await user.click(screen.getByText('Répondre'))
    expect(api.createComment).toHaveBeenLastCalledWith({ leadId: 'lead-1', content: 'An answer', parentCommentId: 'c1' })
    await waitFor(() => expect(screen.queryByLabelText('Votre réponse')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Modifier le commentaire' }))
    const edited = screen.getByRole('textbox', { name: 'Modifier le commentaire' })
    expect(edited).toHaveValue('First call done')
    await user.type(edited, ' twice')
    api.updateComment.mockRejectedValueOnce(new Error('refused'))
    await user.click(screen.getByRole('button', { name: 'Sauvegarder' }))
    expect(await screen.findByText("Le commentaire n'a pas été modifié.")).toBeInTheDocument()
    expect(edited).toHaveValue('First call done twice')
    await user.click(screen.getByRole('button', { name: 'Sauvegarder' }))
    expect(api.updateComment).toHaveBeenLastCalledWith('c1', { content: 'First call done twice' })

    await user.click(await screen.findByRole('button', { name: 'Supprimer le commentaire' }))
    expect(api.deleteComment).toHaveBeenCalledWith('c1')
  })
})

it('keeps the comments and the typed text when the API goes down', async () => {
  const user = userEvent.setup()
  api.getComments.mockResolvedValueOnce([comment('c1', 'First call done')]).mockRejectedValue(new Error('offline'))
  api.createComment.mockRejectedValue(new Error('offline'))
  show(<LeadComments leadId="lead-1" />)
  await user.type(await screen.findByLabelText('Ajouter un commentaire ou une note...'), 'A long note')

  await user.click(screen.getByRole('button', { name: 'Ajouter' }))

  expect(await screen.findByText("Le commentaire n'a pas été ajouté.")).toBeInTheDocument()
  await waitFor(() => expect(api.getComments).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter' })).toBeEnabled())
  expect(screen.getByLabelText('Ajouter un commentaire ou une note...')).toHaveValue('A long note')
  expect(screen.getByText('First call done')).toBeInTheDocument()
})

describe('attachments of a lead', () => {
  it('lists, uploads one by one, and says which file is refused', async () => {
    const user = userEvent.setup({ applyAccept: false })
    api.getAttachments.mockResolvedValue([attachment])
    api.uploadAttachment.mockRejectedValueOnce(new Error('refused')).mockResolvedValueOnce(attachment)
    show(<LeadAttachments leadId="lead-1" />)

    expect(await screen.findByText('Pièces jointes (1)')).toBeInTheDocument()
    expect(screen.getByText('2 Ko')).toBeInTheDocument()
    expect(screen.getByText('PDF')).toBeInTheDocument()
    const refused = new File(['MZ'], 'program.exe')
    const accepted = new File(['hello'], 'hello.txt', { type: 'text/plain' })
    await user.upload(screen.getByLabelText('Ajouter des pièces jointes'), [refused, accepted])

    expect(await screen.findByText(/« program.exe » n'a pas été ajouté/)).toBeInTheDocument()
    await waitFor(() => expect(api.uploadAttachment.mock.calls).toEqual([[{ file: refused, leadId: 'lead-1' }], [{ file: accepted, leadId: 'lead-1' }]]))
  })

  it('downloads the file through the API under its own name, and deletes it', async () => {
    const user = userEvent.setup()
    const content = new Blob(['hello'])
    api.getAttachments.mockResolvedValue([attachment])
    api.downloadAttachment.mockResolvedValue(content)
    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:quote'), revokeObjectURL: jest.fn() })
    const clicked: string[] = []
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(`${this.download} ${this.href}`)
    })
    show(<LeadAttachments leadId="lead-1" />)

    await user.click(await screen.findByRole('button', { name: 'Télécharger quote.pdf' }))
    await waitFor(() => expect(clicked).toEqual(['quote.pdf blob:quote']))
    expect(api.downloadAttachment).toHaveBeenCalledWith('att-1')
    expect(URL.createObjectURL).toHaveBeenCalledWith(content)

    await user.click(screen.getByRole('button', { name: 'Supprimer quote.pdf' }))
    expect(api.deleteAttachment).toHaveBeenCalledWith('att-1')
  })
})

it.each([
  ['getActivities', LeadActivities],
  ['getComments', LeadComments],
  ['getAttachments', LeadAttachments],
] as const)('%s: a failed load is not shown as an empty list', async (load, Section) => {
  api[load].mockRejectedValue(new Error('offline'))
  show(<Section leadId="lead-1" />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Le chargement a échoué')
  expect(screen.queryByText(/^Aucun/)).not.toBeInTheDocument()
})

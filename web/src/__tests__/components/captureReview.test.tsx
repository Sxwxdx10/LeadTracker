import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CaptureReview } from '@/components/leads/capture/CaptureReview'
import { ToastProvider } from '@/components/ui/toast'
import { leadsApi } from '@/lib/api'
import { nextWorkingDay, toDueDate } from '@/lib/dueDate'
import { tasksApi } from '@/lib/tasksApi'
import { usersApi } from '@/lib/usersApi'
import type { CapturedLead } from '@/types/lead'

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', firstName: 'Mia', lastName: 'Roy', email: 'mia@example.com' } }),
}))
const mockRefetchStages = jest.fn()
jest.mock('@/hooks/useLeads', () => ({
  useStages: () => ({ data: [{ id: 's0', name: 'Gagné' }, { id: 's1', name: 'Nouveau' }], refetch: mockRefetchStages }),
}))
jest.mock('@/lib/api', () => ({ leadsApi: { captureLead: jest.fn() } }))
jest.mock('@/lib/usersApi', () => ({ usersApi: { getSimpleUsers: jest.fn() } }))
jest.mock('@/lib/tasksApi', () => ({ tasksApi: { uploadAttachment: jest.fn() } }))

const captureLead = jest.mocked(leadsApi.captureLead)
const uploadAttachment = jest.mocked(tasksApi.uploadAttachment)
const image = new File(['image'], 'card.png', { type: 'image/png' })
const confirm = () => screen.getByRole('button', { name: 'Confirmer et enregistrer' })
const field = (label: string) => screen.getByLabelText(label)

function show(extracted: CapturedLead, file?: File | null) {
  const props = { onSaved: jest.fn(), onSaving: jest.fn(), onCancel: jest.fn(), restart: { label: 'Autre image', onClick: jest.fn() } }
  const { unmount } = render(
    <ToastProvider>
      <CaptureReview extracted={extracted} source="Note vocale" sourceText="Rappelle Ada demain" file={file} {...props} />
    </ToastProvider>
  )
  return { ...props, unmount }
}

beforeEach(() => {
  captureLead.mockReset()
  uploadAttachment.mockReset()
  mockRefetchStages.mockReset()
  jest.mocked(usersApi.getSimpleUsers).mockResolvedValue([
    { id: 'me', firstName: 'Mia', lastName: 'Roy', fullName: 'Mia Roy', email: 'mia@example.com' },
    { id: 'luc', firstName: 'Luc', lastName: 'Côté', fullName: 'Luc Côté', email: 'luc@example.com' },
  ])
})

describe('CaptureReview', () => {
  it('shows the fields, the source text and a next step for the current user, and saves nothing by itself', async () => {
    const props = show({ firstName: 'Ada', lastName: 'Lovelace', phoneNumber: '+15145551212' })

    expect(field('Prénom')).toHaveValue('Ada')
    expect(field('Texte brut extrait')).toHaveValue('Rappelle Ada demain')
    expect(field('Titre')).toHaveValue('Relancer Ada Lovelace')
    expect(field('Type')).toHaveValue('Call')
    expect(field("Date d'échéance")).toHaveValue(nextWorkingDay())
    await screen.findByRole('option', { name: 'Luc Côté' })
    expect(field('Assigner à')).toHaveDisplayValue('Mia Roy')

    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(props.onCancel).toHaveBeenCalled()
    expect(captureLead).not.toHaveBeenCalled()
  })

  it('saves the lead and the next step as the user changed them, in one request', async () => {
    captureLead.mockResolvedValue({} as never)
    const props = show({ firstName: 'Ada', email: 'ada@example.com' })
    await screen.findByRole('option', { name: 'Luc Côté' })

    fireEvent.change(field('Prénom'), { target: { value: ' Augusta ' } })
    fireEvent.change(field('Entreprise'), { target: { value: 'Engines' } })
    fireEvent.change(field('Courriel'), { target: { value: '' } })
    fireEvent.change(field('Téléphone'), { target: { value: '(514) 555-1212' } })
    fireEvent.change(field('Site web'), { target: { value: 'engines.example' } })
    expect(field('Titre')).toHaveValue('Relancer Augusta')
    fireEvent.change(field('Titre'), { target: { value: 'Envoyer le devis' } })
    fireEvent.change(field('Type'), { target: { value: 'Meeting' } })
    fireEvent.change(field('Assigner à'), { target: { value: 'luc' } })
    fireEvent.change(field("Date d'échéance"), { target: { value: '2027-02-03' } })
    fireEvent.change(field('Heure (optionnel)'), { target: { value: '14:30' } })
    await userEvent.click(confirm())

    await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1))
    expect(captureLead).toHaveBeenCalledTimes(1)
    expect(captureLead).toHaveBeenCalledWith({
      lead: {
        title: 'Augusta', firstName: 'Augusta', company: 'Engines', phoneNumber: '+15145551212',
        website: 'https://engines.example', source: 'Note vocale', stageId: 's1',
      },
      nextStep: { title: 'Envoyer le devis', type: 'Meeting', assignedUserId: 'luc', dueDate: new Date(2027, 1, 3, 14, 30).toISOString() },
    })
  })

  it('says that the image will be kept, and saves it on the lead once the lead is saved', async () => {
    captureLead.mockResolvedValue({ lead: { id: 'lead-9' } } as never)
    const props = show({ firstName: 'Ada' }, image)

    expect(screen.getByRole('checkbox', { name: "Garder l'image avec le lead" })).toHaveAccessibleDescription(/Seuls les membres de votre organisation/)
    expect(screen.getByText(/Il n'est pas enregistré/)).toBeInTheDocument()
    expect(uploadAttachment).not.toHaveBeenCalled()
    await userEvent.click(confirm())

    await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1))
    expect(uploadAttachment.mock.calls).toEqual([[{ leadId: 'lead-9', file: image }, 120000]])
  })

  it('does not send the image when the user leaves it out, or when the lead is refused', async () => {
    captureLead.mockResolvedValueOnce({ lead: { id: 'lead-9' } } as never).mockRejectedValueOnce({ response: { status: 400 } })
    const first = show({ firstName: 'Ada' }, image)
    await userEvent.click(screen.getByRole('checkbox', { name: "Garder l'image avec le lead" }))
    expect(screen.getByText("L'image ne sera pas enregistrée.")).toBeInTheDocument()
    await userEvent.click(confirm())
    await waitFor(() => expect(first.onSaved).toHaveBeenCalled())
    first.unmount()

    show({ firstName: 'Ada' }, image)
    await userEvent.click(confirm())
    expect(await screen.findByText(/Rien n'a été enregistré/)).toBeInTheDocument()
    expect(uploadAttachment).not.toHaveBeenCalled()
  })

  it('closes a saved capture whose image was refused, and says that only the image is missing', async () => {
    captureLead.mockResolvedValue({ lead: { id: 'lead-9' } } as never)
    uploadAttachment.mockRejectedValue(new Error('offline'))
    const props = show({ firstName: 'Ada' }, image)
    await userEvent.click(confirm())

    expect(await screen.findByText(/L'image n'a pas pu être enregistrée/)).toBeInTheDocument()
    expect(screen.getByText('Le lead et sa prochaine étape sont enregistrés')).toBeInTheDocument()
    expect(props.onSaved).toHaveBeenCalledTimes(1)
    expect(captureLead).toHaveBeenCalledTimes(1)
  })

  it('says that the lead is saved while its image is still being sent', async () => {
    captureLead.mockResolvedValue({ lead: { id: 'lead-9' } } as never)
    let sent: (value: never) => void = () => undefined
    uploadAttachment.mockReturnValue(new Promise((resolve) => { sent = resolve }))
    const props = show({ firstName: 'Ada' }, image)
    await userEvent.click(confirm())

    expect(await screen.findByText('Le lead et sa prochaine étape sont enregistrés')).toBeInTheDocument()
    expect(screen.getByText(/Envoi de l'image en cours/)).toBeInTheDocument()
    expect(props.onSaving.mock.calls).toEqual([[true]])
    expect(props.onSaved).not.toHaveBeenCalled()
    sent({} as never)
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1))
    expect(props.onSaving).toHaveBeenLastCalledWith(false)
  })

  it('says beforehand that an image cannot be stored', () => {
    show({ firstName: 'Ada' }, null)
    expect(screen.getByText(/elle dépasse 10 Mo ou son format n'est pas accepté/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('says that no name was found, and cannot save until a name or a company is entered', async () => {
    show({ email: 'ada@example.com' })

    expect(screen.getByRole('alert')).toHaveTextContent('Entrez un nom ou une entreprise')
    expect(confirm()).toBeDisabled()
    fireEvent.submit(confirm().closest('form')!)
    expect(captureLead).not.toHaveBeenCalled()

    await userEvent.type(field('Entreprise'), 'Acme')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(confirm()).toBeEnabled()
  })

  it.each([["Date d'échéance", "La date d'échéance est requise"], ['Titre', 'Donnez un titre à la prochaine étape']])(
    'needs the next step: %s', (label, message) => {
      show({ firstName: 'Ada' })
      fireEvent.change(field(label), { target: { value: '' } })
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(confirm()).toBeDisabled()
    })

  it('does not claim that nothing was saved when the server gave no clear answer', async () => {
    for (const error of [new Error('offline'), { response: { status: 500 } }]) {
      captureLead.mockRejectedValue(error)
      const { unmount } = show({ firstName: 'Ada' })
      await userEvent.click(confirm())
      expect(await screen.findByText(/Vérifiez la liste des leads avant de réessayer/)).toBeInTheDocument()
      expect(screen.queryByText(/Rien n'a été enregistré/)).not.toBeInTheDocument()
      unmount()
    }
  })

  it('names the field that is too long to be saved', async () => {
    show({ firstName: 'Ada', jobTitle: 'x'.repeat(101), website: `${'a'.repeat(248)}.com` })
    expect(screen.getByRole('alert')).toHaveTextContent('Poste : 100 caractères au maximum.')
    expect(screen.getByRole('alert')).toHaveTextContent('Site web : 255 caractères au maximum.')
    expect(confirm()).toBeDisabled()
    await userEvent.clear(field('Poste'))
    await userEvent.clear(field('Site web'))
    expect(confirm()).toBeEnabled()
  })

  it('keeps what the user typed when the server refuses the lead', async () => {
    captureLead.mockRejectedValue({ response: { status: 400 } })
    const props = show({ firstName: 'Ada' })
    await userEvent.type(field('Entreprise'), 'Acme')
    await userEvent.click(confirm())

    expect(await screen.findByText(/Rien n'a été enregistré/)).toBeInTheDocument()
    expect(field('Entreprise')).toHaveValue('Acme')
    expect(mockRefetchStages).toHaveBeenCalled()
    expect(confirm()).toBeEnabled()
    expect(props.onSaved).not.toHaveBeenCalled()
  })

  it('still gives the next step to the current user when the list of users is not available', async () => {
    jest.mocked(usersApi.getSimpleUsers).mockRejectedValue(new Error('offline'))
    captureLead.mockResolvedValue({} as never)
    show({ firstName: 'Ada' })
    await userEvent.click(confirm())
    await waitFor(() => expect(captureLead).toHaveBeenCalled())
    expect(captureLead.mock.calls[0]![0].nextStep.assignedUserId).toBe('me')
  })
})

describe('due dates', () => {
  it('ends the day where the user is when there is no time', () => {
    expect(toDueDate('2027-02-03')).toBe(new Date(2027, 1, 3, 23, 59, 59, 999).toISOString())
  })

  it.each([[2026, 11, 24, '2026-12-25'], [2026, 11, 25, '2026-12-28'], [2026, 11, 26, '2026-12-28'], [2026, 11, 31, '2027-01-01']])(
    'proposes the next working day after %i-%i-%i', (year, month, day, expected) => {
      expect(nextWorkingDay(new Date(year, month, day, 23, 30))).toBe(expected)
    })
})

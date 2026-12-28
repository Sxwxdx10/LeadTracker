import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { VoiceCaptureForm } from '@/components/leads/import/VoiceCaptureForm'
import { ToastProvider } from '@/components/ui/toast'
import { leadsApi } from '@/lib/api'
import { tasksApi } from '@/lib/tasksApi'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', firstName: 'Mia', lastName: 'Roy', email: 'mia@example.com' } }) }))
jest.mock('@/hooks/useLeads', () => ({ useStages: () => ({ data: [{ id: 's1', name: 'Nouveau' }], refetch: jest.fn() }) }))
jest.mock('@/lib/api', () => ({ leadsApi: { captureLead: jest.fn(), transcribe: jest.fn() } }))
jest.mock('@/lib/tasksApi', () => ({ tasksApi: { uploadAttachment: jest.fn() } }))
jest.mock('@/lib/usersApi', () => ({ usersApi: { getSimpleUsers: () => Promise.resolve([]) } }))

const transcribe = jest.mocked(leadsApi.transcribe)
const captureLead = jest.mocked(leadsApi.captureLead)
const upload = jest.mocked(tasksApi.uploadAttachment)
const NOTE = new File(['ID3 voice'], 'visite.mp3', { type: 'audio/mpeg' })
const SAID = 'J’ai parlé avec Ada Lovelace de Moteurs Tremblay. La rappeler demain à 14 h.'

/** The microphone and the recorder of the browser, which jsdom does not have */
const track = { stop: jest.fn() }
const getUserMedia = jest.fn()
class FakeRecorder {
  static isTypeSupported = () => true
  state = 'inactive'
  mimeType = 'audio/webm;codecs=opus'
  ondataavailable?: (event: { data: Blob }) => void
  onstop?: () => void
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['\x1A\x45', new Uint8Array([0xdf, 0xa3, 1])]) })
    this.onstop?.()
  }
}

beforeEach(() => {
  jest.resetAllMocks()
  getUserMedia.mockResolvedValue({ getTracks: () => [track] })
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  Object.assign(globalThis, { MediaRecorder: FakeRecorder })
  URL.createObjectURL = () => 'blob:note'
  URL.revokeObjectURL = jest.fn()
  jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => jest.useRealTimers())

function show() {
  const props = { onSuccess: jest.fn(), onCancel: jest.fn() }
  return { ...props, ...render(<ToastProvider><VoiceCaptureForm {...props} /></ToastProvider>) }
}
const choose = (file: File) => fireEvent.change(screen.getByLabelText('Choisir un fichier audio', { selector: 'input' }), { target: { files: [file] } })
const button = (name: string) => screen.findByRole('button', { name })

it('shows the text, the lead and the next step of a note, and saves them with the recording once confirmed', async () => {
  transcribe.mockResolvedValue(SAID)
  captureLead.mockResolvedValue({ lead: { id: 'l1' } } as never)
  const { onSuccess } = show()
  choose(NOTE)

  const text = await screen.findByLabelText('Texte gardé dans les notes du lead')
  expect(text).toHaveValue(SAID)
  expect(screen.getByLabelText('Prénom')).toHaveValue('Ada')
  expect(screen.getByLabelText('Entreprise')).toHaveValue('Moteurs Tremblay')
  expect(screen.getByLabelText('Titre')).toHaveValue('La rappeler demain à 14 h')
  expect(screen.getByLabelText('Heure (optionnel)')).toHaveValue('14:00')
  expect(captureLead).not.toHaveBeenCalled()

  fireEvent.change(text, { target: { value: 'Corrigé' } })
  await userEvent.click(await button('Confirmer et enregistrer'))
  await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  const due = new Date()
  due.setDate(due.getDate() + 1)
  due.setHours(14, 0, 0, 0)
  expect(captureLead).toHaveBeenCalledWith({
    lead: expect.objectContaining({ firstName: 'Ada', company: 'Moteurs Tremblay', notes: 'Corrigé', source: 'Note vocale' }),
    nextStep: expect.objectContaining({ title: 'La rappeler demain à 14 h', type: 'Call', dueDate: due.toISOString() }),
  })
  expect(upload.mock.calls[0]![0]).toEqual({ leadId: 'l1', file: expect.objectContaining({ name: 'visite.mp3', type: 'audio/mpeg' }) })
})

it('keeps the recording when it can’t become text, to try again or type the lead by hand', async () => {
  transcribe.mockRejectedValue({ response: { status: 503 } })
  const { container } = show()
  choose(NOTE)

  expect(await screen.findByRole('alert')).toHaveTextContent('Elle est toujours là')
  expect(container.querySelector('audio')).toHaveAttribute('src', 'blob:note')
  await userEvent.click(await button('Réessayer'))
  await waitFor(() => expect(transcribe).toHaveBeenCalledTimes(2))
  await userEvent.click(await button('Remplir à la main'))
  expect(await screen.findByLabelText('Texte gardé dans les notes du lead')).toHaveValue('')
  expect(container.querySelector('audio')).toHaveAttribute('src', 'blob:note')
  expect(screen.getByLabelText('Garder l\'enregistrement avec le lead')).toBeChecked()
})

it.each([
  ['nobody speaks', () => transcribe.mockResolvedValue('  '), 'Aucune parole entendue'],
  ['too many notes were sent', () => transcribe.mockRejectedValue({ response: { status: 429 } }), 'trop de notes'],
])('says when %s', async (_, answer, message) => {
  answer()
  show()
  choose(NOTE)
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
})

it('ignores a text that comes after the user started to type by hand', async () => {
  let answer = (_: string) => {}
  transcribe.mockReturnValue(new Promise((resolve) => { answer = resolve }))
  show()
  choose(NOTE)
  await userEvent.click(await button('Remplir à la main'))
  expect(transcribe.mock.calls[0]![1]!.aborted).toBe(true)
  fireEvent.change(await screen.findByLabelText('Prénom'), { target: { value: 'Grace' } })
  await act(async () => answer(SAID))
  expect(screen.getByLabelText('Prénom')).toHaveValue('Grace')
})

it('refuses a file that is not a recording, without sending it', async () => {
  show()
  choose(new File(['hello'], 'note.mp3', { type: 'audio/mpeg' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('son format n\'est pas accepté')
  expect(transcribe).not.toHaveBeenCalled()
})

it('records the microphone, releases it, and sends the note', async () => {
  transcribe.mockResolvedValue(SAID)
  show()
  await userEvent.click(await button('Enregistrer une note'))
  expect(screen.getByRole('timer')).toHaveTextContent('0:00')
  await userEvent.click(await button('Arrêter et lire la note'))

  expect(await screen.findByLabelText('Prénom')).toHaveValue('Ada')
  expect(track.stop).toHaveBeenCalled()
  expect(transcribe).toHaveBeenCalledWith(expect.objectContaining({ name: 'note.webm', type: 'audio/webm' }), expect.any(AbortSignal))
})

it('keeps the only copy of a recording that could not be sent, without saving the lead again', async () => {
  transcribe.mockResolvedValue(SAID)
  captureLead.mockResolvedValue({ lead: { id: 'l1' } } as never)
  upload.mockRejectedValueOnce(new Error('offline'))
  const { container, onSuccess } = show()
  choose(NOTE)
  await userEvent.click(await button('Confirmer et enregistrer'))

  expect(await screen.findByRole('alert')).toHaveTextContent('mais pas la note vocale')
  expect(onSuccess).not.toHaveBeenCalled()
  expect(container.querySelector('audio')).toHaveAttribute('src', 'blob:note')
  await userEvent.click(await button('Renvoyer la note vocale'))
  await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  expect(upload).toHaveBeenCalledTimes(2)
  expect(captureLead).toHaveBeenCalledTimes(1)
})

it('lets nothing else start while the browser asks for the microphone, and opens it for nobody', async () => {
  let allow = (_: unknown) => {}
  getUserMedia.mockReturnValue(new Promise((resolve) => { allow = resolve }))
  const { unmount } = show()
  await userEvent.click(await button('Enregistrer une note'))
  expect(await button('Enregistrer une note')).toBeDisabled()
  expect(screen.getByLabelText('Choisir un fichier audio', { selector: 'input' })).toBeDisabled()
  expect(await button('Choisir un fichier audio')).toBeDisabled()

  unmount()
  await act(async () => allow({ getTracks: () => [track] }))
  expect(track.stop).toHaveBeenCalledTimes(1)
})

it('stops by itself after 5 minutes', async () => {
  jest.useFakeTimers()
  transcribe.mockResolvedValue(SAID)
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer une note' }))
  await act(async () => {})
  act(() => { jest.advanceTimersByTime(299_000) })
  expect(screen.getByRole('timer')).toHaveTextContent('4:59')
  act(() => { jest.advanceTimersByTime(1_500) })
  jest.useRealTimers()
  await waitFor(() => expect(transcribe).toHaveBeenCalledTimes(1))
})

it('releases the microphone when the user leaves, and sends nothing', async () => {
  const { unmount } = show()
  await userEvent.click(await button('Enregistrer une note'))
  unmount()
  expect(track.stop).toHaveBeenCalled()
  expect(transcribe).not.toHaveBeenCalled()
})

it('explains how to go on without a microphone', async () => {
  getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'))
  const { unmount } = show()
  await userEvent.click(await button('Enregistrer une note'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Autorisez-le dans votre navigateur')
  unmount()

  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
  show()
  await userEvent.click(await button('Enregistrer une note'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Aucun microphone')
})

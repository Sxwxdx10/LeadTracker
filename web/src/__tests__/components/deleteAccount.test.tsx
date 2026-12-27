import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { DeleteAccountSection } from '@/components/users/DeleteAccountSection'
import { usersApi } from '@/lib/users-api'
import { organizationApi } from '@/lib/organization-api'
import { tokenUtils } from '@/lib/auth'

jest.mock('@/lib/users-api', () => ({ usersApi: { deleteCurrentUser: jest.fn() } }))
jest.mock('@/lib/organization-api', () => ({ organizationApi: { deleteOrganization: jest.fn() } }))

const deleteUser = usersApi.deleteCurrentUser as jest.Mock
const deleteOrganization = organizationApi.deleteOrganization as jest.Mock
const refusal = (status: number, code?: string) =>
  new AxiosError('refused', undefined, undefined, undefined, { status, data: { code } } as never)

async function open(target: 'account' | 'organization') {
  render(<DeleteAccountSection target={target} organizationName="Acme" />)
  expect(screen.queryByRole('button', { name: /Supprimer/ })).not.toBeInTheDocument() // Behind a first button
  await userEvent.click(screen.getByRole('button', { name: target === 'account' ? 'Options du compte' : "Options de l'organisation" }))
  await userEvent.click(screen.getByRole('button', { name: target === 'account' ? 'Supprimer mon compte' : "Supprimer l'organisation" }))
  await userEvent.type(screen.getByLabelText(/Votre mot de passe/), 'Secret-1!')
}

describe('deleting an account', () => {
  let clearTokens: jest.SpyInstance
  beforeEach(() => {
    jest.resetAllMocks()
    clearTokens = jest.spyOn(tokenUtils, 'clearTokens').mockImplementation(() => undefined)
  })

  it('sends the password, then ends the session', async () => {
    deleteUser.mockResolvedValue(undefined)
    await open('account')
    expect(screen.getByText(/passent à un administrateur/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Votre compte est supprimé.')
    expect(screen.getAllByRole('button', { name: 'Fermer' }).at(-1)).toHaveFocus()
    expect(deleteUser).toHaveBeenCalledWith('Secret-1!', false)
    expect(clearTokens).toHaveBeenCalled()
  })

  it('asks again when the organization goes too', async () => {
    deleteUser.mockRejectedValueOnce(refusal(409, 'deletesOrganization')).mockResolvedValueOnce(undefined)
    await open('account')
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }))

    expect(await screen.findByText(/dernière personne.*les comptes de Acme/)).toBeInTheDocument()
    expect(clearTokens).not.toHaveBeenCalled()
    const confirm = screen.getByRole('button', { name: "Supprimer définitivement l'organisation" })
    expect(confirm).toBeDisabled() // A double click must not accept it
    await userEvent.type(screen.getByLabelText(/Votre mot de passe/), 'Secret-1!')
    await userEvent.click(confirm)

    await waitFor(() => expect(deleteUser).toHaveBeenLastCalledWith('Secret-1!', true))
    expect(await screen.findByRole('status')).toHaveTextContent("L'organisation et tous ses comptes sont supprimés.")
  })

  it('forgets the acceptance and the password when the dialog is closed', async () => {
    deleteUser.mockRejectedValue(refusal(409, 'deletesOrganization'))
    await open('account')
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }))
    await screen.findByText(/dernière personne/)
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer mon compte' }))

    expect(screen.queryByText(/dernière personne/)).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Votre mot de passe/)).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' })).toBeDisabled()
  })

  it.each([
    [refusal(400, 'wrongPassword'), /n'est pas le bon/],
    [refusal(400, 'lockedOut'), /Trop d'essais/],
    [refusal(409, 'needsAnotherAdmin'), /seul administrateur/],
    [refusal(409, 'hasNoAdmin'), /plus d'administrateur/],
    [refusal(429), /Réessayez dans une minute/],
    [new Error('offline'), /Réessayez dans une minute/],
  ])('keeps the session when it is refused', async (error, message) => {
    deleteUser.mockRejectedValue(error)
    await open('account')
    await userEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(clearTokens).not.toHaveBeenCalled()
  })

  it('deletes an organization with its own warning', async () => {
    deleteOrganization.mockResolvedValue(undefined)
    await open('organization')
    expect(screen.getByRole('alert')).toHaveTextContent('les comptes de Acme seront effacés')
    await userEvent.click(screen.getByRole('button', { name: "Supprimer définitivement l'organisation" }))

    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(deleteOrganization).toHaveBeenCalledWith('Secret-1!')
    expect(deleteUser).not.toHaveBeenCalled()
  })
})

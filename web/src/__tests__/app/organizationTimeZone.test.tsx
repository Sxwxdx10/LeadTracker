import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OrganizationSettingsPage from '@/app/settings/organization/page'
import RegisterPage from '@/app/register/page'

const mockUpdateOrganization = jest.fn()
const mockRegister = jest.fn()

jest.mock('@/hooks/useOrganization', () => {
  const organization = { id: 'org-1', name: 'Relansly', domain: 'relansly', timeZone: 'UTC' }
  return {
    useOrganization: () => ({
      organization,
      isLoading: false,
      error: null,
      fetchOrganization: jest.fn(),
      updateOrganization: mockUpdateOrganization,
      uploadLogo: jest.fn(),
    }),
  }
})
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', role: 'Admin', roles: ['Admin'] },
    isAuthenticated: false,
    isLoading: false,
    error: null,
    clearError: jest.fn(),
    register: mockRegister,
    registerWithInvitation: jest.fn(),
  }),
}))
jest.mock('@/hooks/useToast', () => ({ useToast: () => ({ success: jest.fn(), error: jest.fn() }) }))
jest.mock('@/lib/users-api', () => ({
  usersApi: { getUsers: jest.fn().mockResolvedValue([]), getPendingInvitations: jest.fn().mockResolvedValue([]) },
}))

describe('time zone of the organization', () => {
  beforeEach(() => jest.clearAllMocks())

  it('is chosen in the settings', async () => {
    render(<OrganizationSettingsPage />)
    expect(screen.getByText('UTC')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Modifier/ }))
    await userEvent.selectOptions(screen.getByLabelText(/Fuseau horaire/), 'America/Toronto')
    await userEvent.click(screen.getByRole('button', { name: /Sauvegarder|Enregistrer/ }))

    await waitFor(() => expect(mockUpdateOrganization).toHaveBeenCalledWith(expect.objectContaining({ timeZone: 'America/Toronto' })))
  })

  it('is the one of the browser when an account is created', async () => {
    jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/Toronto' } as Intl.ResolvedDateTimeFormatOptions)
    const { container } = render(<RegisterPage />)
    const values: Record<string, string> = {
      firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test', organizationName: 'Relansly', organizationDomain: 'relansly',
      password: 'Test-only-1!', confirmPassword: 'Test-only-1!',
    }
    for (const [name, value] of Object.entries(values)) {
      fireEvent.change(container.querySelector(`[name="${name}"]`)!, { target: { name, value } })
    }
    fireEvent.submit(container.querySelector('form')!)

    await waitFor(() => expect(mockRegister).toHaveBeenCalledWith(expect.objectContaining({ ...values, timeZone: 'America/Toronto' })))
  })
})

import React from 'react'
import { AxiosError } from 'axios'
import { renderHook, act, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { authApi, tokenUtils } from '@/lib/auth'
import { mockOrganization, mockUser } from '@/__tests__/mocks/handlers'
import { RegisterRequest, RegisterWithInvitationRequest, UserInfo } from '@/types/auth'

jest.mock('@/lib/auth', () => ({
  authApi: {
    login: jest.fn(),
    register: jest.fn(),
    registerWithInvitation: jest.fn(),
    logout: jest.fn(),
    refreshToken: jest.fn(),
  },
  tokenUtils: {
    getAccessToken: jest.fn(),
    getRefreshToken: jest.fn(),
    getUser: jest.fn(),
    getOrganization: jest.fn(),
    isTokenExpired: jest.fn(),
    saveTokens: jest.fn(),
    clearTokens: jest.fn(),
  },
}))

const mockedAuthApi = jest.mocked(authApi)
const mockedTokenUtils = jest.mocked(tokenUtils)

const locationState = { href: 'http://localhost/' }
Object.defineProperty(window, 'location', {
  configurable: true,
  value: locationState,
})

const authResponse = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  expiresAt: '2026-12-31T23:59:59Z',
  user: mockUser,
  organization: mockOrganization,
}

const registerPayload: RegisterRequest = {
  email: 'newuser@example.com',
  password: 'password123',
  confirmPassword: 'password123',
  firstName: 'New',
  lastName: 'User',
  organizationName: 'New Org',
  organizationDomain: 'new-org',
}

const invitationPayload: RegisterWithInvitationRequest = {
  invitationToken: 'invite-token',
  password: 'password123',
  confirmPassword: 'password123',
}

function wrapper({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>
}

async function renderReadyAuth() {
  const rendered = renderHook(() => useAuth(), { wrapper })
  await waitFor(() => {
    expect(rendered.result.current.isLoading).toBe(false)
  })
  return rendered
}

describe('AuthContext remaining flows', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    locationState.href = 'http://localhost/'
    mockedTokenUtils.getAccessToken.mockReturnValue(null)
    mockedTokenUtils.getRefreshToken.mockReturnValue(null)
    mockedTokenUtils.getUser.mockReturnValue(null)
    mockedTokenUtils.getOrganization.mockReturnValue(null)
    mockedTokenUtils.isTokenExpired.mockReturnValue(false)
    mockedAuthApi.refreshToken.mockResolvedValue({
      accessToken: 'refreshed-access',
      refreshToken: 'refreshed-refresh',
      expiresAt: '2026-12-31T23:59:59Z',
    })
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('refreshes an expired stored session during initialization', async () => {
    mockedTokenUtils.getAccessToken.mockReturnValue('expired-access')
    mockedTokenUtils.getUser.mockReturnValue(mockUser)
    mockedTokenUtils.getOrganization.mockReturnValue(mockOrganization)
    mockedTokenUtils.isTokenExpired.mockReturnValue(true)

    const { result } = renderHook(() => useAuth(), { wrapper })

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true)
    })
    expect(mockedAuthApi.refreshToken).toHaveBeenCalled()
    expect(mockedTokenUtils.saveTokens).toHaveBeenCalledWith({
      accessToken: 'refreshed-access',
      refreshToken: 'refreshed-refresh',
      expiresAt: '2026-12-31T23:59:59Z',
      user: mockUser,
      organization: mockOrganization,
    })
    expect(result.current.accessToken).toBe('refreshed-access')
  })

  it('logs out when the stored session cannot be refreshed', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    mockedTokenUtils.getAccessToken.mockReturnValue(null)
    mockedTokenUtils.getUser.mockReturnValue(mockUser)
    mockedTokenUtils.getOrganization.mockReturnValue(mockOrganization)
    mockedAuthApi.refreshToken.mockRejectedValue(new Error('refresh failed'))

    const { result } = renderHook(() => useAuth(), { wrapper })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(mockedTokenUtils.clearTokens).toHaveBeenCalled()
    expect(result.current.isAuthenticated).toBe(false)
    expect(warn).toHaveBeenCalled()
  })

  it('keeps the stored session when the refresh gets no response', async () => {
    jest.useFakeTimers()
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    mockedTokenUtils.getUser.mockReturnValue(mockUser)
    mockedTokenUtils.getOrganization.mockReturnValue(mockOrganization)
    mockedAuthApi.refreshToken.mockRejectedValue(new AxiosError('Request aborted', 'ECONNABORTED'))

    const { result } = renderHook(() => useAuth(), { wrapper })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100)
    })

    expect(mockedAuthApi.refreshToken).toHaveBeenCalled()
    expect(mockedTokenUtils.clearTokens).not.toHaveBeenCalled()
    // Still loading, so route guards do not redirect while the page is closing
    expect(result.current.isLoading).toBe(true)

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000)
    })
    expect(result.current.isLoading).toBe(false)
    expect(mockedTokenUtils.clearTokens).not.toHaveBeenCalled()
  })

  it('times out a hanging refresh during initialization', async () => {
    jest.useFakeTimers()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    mockedTokenUtils.getAccessToken.mockReturnValue('expired-access')
    mockedTokenUtils.getUser.mockReturnValue(mockUser)
    mockedTokenUtils.getOrganization.mockReturnValue(mockOrganization)
    mockedTokenUtils.isTokenExpired.mockReturnValue(true)
    mockedAuthApi.refreshToken.mockReturnValue(new Promise(() => undefined))

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await jest.advanceTimersByTimeAsync(100)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000)
    })

    expect(result.current.isAuthenticated).toBe(false)
    expect(mockedTokenUtils.clearTokens).toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  })

  it('clears the loading flag when initialization exceeds five seconds', async () => {
    jest.useFakeTimers()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    mockedTokenUtils.getAccessToken.mockReturnValue('expired-access')
    mockedTokenUtils.getUser.mockReturnValue(mockUser)
    mockedTokenUtils.getOrganization.mockReturnValue(mockOrganization)
    mockedTokenUtils.isTokenExpired.mockReturnValue(true)
    mockedAuthApi.refreshToken.mockReturnValue(new Promise(() => undefined))

    const { result } = renderHook(() => useAuth(), { wrapper })

    await act(async () => {
      await jest.advanceTimersByTimeAsync(100)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000)
    })

    expect(warn).toHaveBeenCalledWith('Auth initialization timeout - setting isLoading to false')
    expect(result.current.isLoading).toBe(false)
  })

  it('stops loading when initialization throws', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    mockedTokenUtils.getAccessToken.mockImplementation(() => {
      throw new Error('storage unavailable')
    })

    const { result } = renderHook(() => useAuth(), { wrapper })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(result.current.isAuthenticated).toBe(false)
    expect(errorSpy).toHaveBeenCalled()
  })

  it('ignores initialization work after the provider unmounts', async () => {
    mockedTokenUtils.getUser.mockReturnValue(mockUser)
    mockedTokenUtils.getOrganization.mockReturnValue(mockOrganization)
    mockedTokenUtils.getAccessToken.mockReturnValue('access-token')

    const { unmount } = renderHook(() => useAuth(), { wrapper })
    unmount()

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
    })
    expect(mockedTokenUtils.saveTokens).not.toHaveBeenCalled()
  })

  it('maps login failures from API error, status text, network, and message fields', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { result } = await renderReadyAuth()

    mockedAuthApi.login.mockRejectedValueOnce({ response: { data: { error: 'Compte bloqué' } } })
    await act(async () => {
      await expect(result.current.login({
        email: 'ada@example.com',
        password: 'bad',
        organizationDomain: 'acme',
      })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Compte bloqué')

    // A refusal by the validation of the API, which has no message for people
    mockedAuthApi.login.mockRejectedValueOnce({
      response: {
        status: 400, statusText: 'Bad Request',
        data: { title: 'One or more validation errors occurred.', errors: { OrganizationDomain: ['The OrganizationDomain field is required.'] } },
      },
    })
    await act(async () => {
      await expect(result.current.login({ email: 'ada@example.com', password: 'bad' })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe("Relansly n'a pas pu traiter votre demande. Réessayez dans un instant.")

    mockedAuthApi.login.mockRejectedValueOnce({
      response: { status: 500, statusText: 'Internal Server Error', data: { message: 'An unexpected error occurred' } },
    })
    await act(async () => {
      await expect(result.current.login({ email: 'ada@example.com', password: 'bad' })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe("Relansly n'a pas pu traiter votre demande. Réessayez dans un instant.")

    mockedAuthApi.login.mockRejectedValueOnce({ response: { statusText: 'Unauthorized', data: {} } })
    await act(async () => {
      await expect(result.current.login({
        email: 'ada@example.com',
        password: 'bad',
        organizationDomain: 'acme',
      })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe("Relansly n'a pas pu traiter votre demande. Réessayez dans un instant.")

    mockedAuthApi.login.mockRejectedValueOnce({ code: 'ERR_NETWORK' })
    await act(async () => {
      await expect(result.current.login({
        email: 'ada@example.com',
        password: 'bad',
        organizationDomain: 'acme',
      })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Impossible de joindre Relansly. Vérifiez votre connexion internet, puis réessayez.')

    mockedAuthApi.login.mockRejectedValueOnce({ message: 'Network Error' })
    await act(async () => {
      await expect(result.current.login({
        email: 'ada@example.com',
        password: 'bad',
        organizationDomain: 'acme',
      })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Impossible de joindre Relansly. Vérifiez votre connexion internet, puis réessayez.')

    mockedAuthApi.login.mockRejectedValueOnce({ message: 'Délai dépassé' })
    await act(async () => {
      await expect(result.current.login({
        email: 'ada@example.com',
        password: 'bad',
        organizationDomain: 'acme',
      })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Délai dépassé')

    mockedAuthApi.login.mockRejectedValueOnce({})
    await act(async () => {
      await expect(result.current.login({
        email: 'ada@example.com',
        password: 'bad',
        organizationDomain: 'acme',
      })).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Erreur de connexion')
    errorSpy.mockRestore()
  })

  it('maps registration failures from API error, network, and generic messages', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { result } = await renderReadyAuth()

    mockedAuthApi.register.mockRejectedValueOnce({ response: { data: { error: 'Domaine pris' } } })
    await act(async () => {
      await expect(result.current.register(registerPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Domaine pris')

    mockedAuthApi.register.mockRejectedValueOnce({ response: { statusText: 'Conflict', data: {} } })
    await act(async () => {
      await expect(result.current.register(registerPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe("Relansly n'a pas pu traiter votre demande. Réessayez dans un instant.")

    mockedAuthApi.register.mockRejectedValueOnce({ code: 'ERR_NETWORK' })
    await act(async () => {
      await expect(result.current.register(registerPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Impossible de joindre Relansly. Vérifiez votre connexion internet, puis réessayez.')

    mockedAuthApi.register.mockRejectedValueOnce({ message: 'Network Error' })
    await act(async () => {
      await expect(result.current.register(registerPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Impossible de joindre Relansly. Vérifiez votre connexion internet, puis réessayez.')

    mockedAuthApi.register.mockRejectedValueOnce({ message: 'Mot de passe trop faible' })
    await act(async () => {
      await expect(result.current.register(registerPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Mot de passe trop faible')

    mockedAuthApi.register.mockRejectedValueOnce({})
    await act(async () => {
      await expect(result.current.register(registerPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe("Erreur d'inscription")
    errorSpy.mockRestore()
  })

  it('registers with an invitation and maps invitation failures', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    mockedAuthApi.registerWithInvitation.mockResolvedValueOnce(authResponse)
    const { result } = await renderReadyAuth()

    await act(async () => {
      await result.current.registerWithInvitation(invitationPayload)
    })
    expect(mockedAuthApi.registerWithInvitation).toHaveBeenCalledWith(invitationPayload)
    expect(mockedTokenUtils.saveTokens).toHaveBeenCalledWith(authResponse)
    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.user).toEqual(mockUser)

    mockedAuthApi.registerWithInvitation.mockRejectedValueOnce({
      response: { data: { message: 'Invitation expirée' } },
    })
    await act(async () => {
      await expect(result.current.registerWithInvitation(invitationPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Invitation expirée')

    mockedAuthApi.registerWithInvitation.mockRejectedValueOnce({
      response: { data: { error: 'Jeton invalide' } },
    })
    await act(async () => {
      await expect(result.current.registerWithInvitation(invitationPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Jeton invalide')

    mockedAuthApi.registerWithInvitation.mockRejectedValueOnce({
      response: { statusText: 'Gone', data: {} },
    })
    await act(async () => {
      await expect(result.current.registerWithInvitation(invitationPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe("Relansly n'a pas pu traiter votre demande. Réessayez dans un instant.")

    mockedAuthApi.registerWithInvitation.mockRejectedValueOnce({ code: 'ERR_NETWORK' })
    await act(async () => {
      await expect(result.current.registerWithInvitation(invitationPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Impossible de joindre Relansly. Vérifiez votre connexion internet, puis réessayez.')

    mockedAuthApi.registerWithInvitation.mockRejectedValueOnce({ message: 'Network Error' })
    await act(async () => {
      await expect(result.current.registerWithInvitation(invitationPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Impossible de joindre Relansly. Vérifiez votre connexion internet, puis réessayez.')

    mockedAuthApi.registerWithInvitation.mockRejectedValueOnce({ message: 'Invitation déjà utilisée' })
    await act(async () => {
      await expect(result.current.registerWithInvitation(invitationPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe('Invitation déjà utilisée')

    mockedAuthApi.registerWithInvitation.mockRejectedValueOnce({})
    await act(async () => {
      await expect(result.current.registerWithInvitation(invitationPayload)).rejects.toBeTruthy()
    })
    expect(result.current.error).toBe("Erreur d'inscription via invitation")
    errorSpy.mockRestore()
  })

  it('refreshes auth when user and organization are stored, and logs out on failure', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    mockedTokenUtils.getUser.mockReturnValue(mockUser)
    mockedTokenUtils.getOrganization.mockReturnValue(mockOrganization)
    const { result } = await renderReadyAuth()

    await act(async () => {
      await result.current.refreshAuth()
    })
    expect(mockedTokenUtils.saveTokens).toHaveBeenCalledWith({
      accessToken: 'refreshed-access',
      refreshToken: 'refreshed-refresh',
      expiresAt: '2026-12-31T23:59:59Z',
      user: mockUser,
      organization: mockOrganization,
    })
    expect(result.current.isAuthenticated).toBe(true)
    expect(result.current.accessToken).toBe('refreshed-access')

    mockedTokenUtils.getUser.mockReturnValue(null)
    mockedTokenUtils.getOrganization.mockReturnValue(null)
    mockedTokenUtils.saveTokens.mockClear()
    await act(async () => {
      await result.current.refreshAuth()
    })
    expect(mockedTokenUtils.saveTokens).not.toHaveBeenCalled()

    mockedAuthApi.refreshToken.mockRejectedValueOnce(new Error('refresh boom'))
    await act(async () => {
      await result.current.refreshAuth()
    })
    expect(mockedTokenUtils.clearTokens).toHaveBeenCalled()
    expect(result.current.isAuthenticated).toBe(false)
    errorSpy.mockRestore()
  })

  it('updates the current user in state and localStorage', async () => {
    const { result } = await renderReadyAuth()
    const updated: UserInfo = {
      ...mockUser,
      firstName: 'Augusta',
      fullName: 'Augusta Ada',
    }

    act(() => {
      result.current.updateUser(updated)
    })

    expect(result.current.user).toEqual(updated)
    expect(localStorage.getItem('user')).toBe(JSON.stringify(updated))
  })

  it('clears the initialization timeout when the provider unmounts quickly', async () => {
    jest.useFakeTimers()
    const { unmount } = renderHook(() => useAuth(), { wrapper })
    unmount()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000)
    })
    expect(mockedAuthApi.login).not.toHaveBeenCalled()
  })
})

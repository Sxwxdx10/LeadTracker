import axios from 'axios'
import { mockUser, mockOrganization } from '@/__tests__/mocks/handlers'
import { authApi, tokenUtils } from '@/lib/auth'

type MockAxiosInstance = {
  post: jest.Mock
  interceptors: {
    response: { use: jest.Mock; eject: jest.Mock }
  }
}

jest.mock('axios', () => {
  const instance: MockAxiosInstance = {
    post: jest.fn(),
    interceptors: {
      response: { use: jest.fn(), eject: jest.fn() },
    },
  }

  return {
    __esModule: true,
    default: {
      create: jest.fn(() => instance),
    },
  }
})

const mockedAxios = jest.mocked(axios)
const createdClient = mockedAxios.create.mock.results[0]?.value
if (!createdClient) {
  throw new Error('axios.create mock did not return a client')
}
const mockAxiosInstance = createdClient as MockAxiosInstance

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {}
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString()
    },
    removeItem: (key: string) => {
      delete store[key]
    },
    clear: () => {
      store = {}
    },
  }
})()

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
  writable: true,
})

describe('authApi', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorageMock.clear()
  })

  describe('login', () => {
    it('should login successfully', async () => {
      const credentials = { email: 'test@example.com', password: 'password123', organizationDomain: 'test-org' }
      const mockResponse = {
        data: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          expiresAt: '2024-12-31T23:59:59Z',
          user: mockUser,
          organization: mockOrganization,
        },
      }
      
      mockAxiosInstance.post.mockResolvedValue(mockResponse)
      
      const result = await authApi.login(credentials)
      
      expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/auth/login', credentials)
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle login errors', async () => {
      const credentials = { email: 'test@example.com', password: 'wrong', organizationDomain: 'test-org' }
      mockAxiosInstance.post.mockRejectedValue(new Error('Invalid credentials'))
      
      await expect(authApi.login(credentials)).rejects.toThrow('Invalid credentials')
    })
  })

  describe('register', () => {
    it('should register a new user', async () => {
      const registerData = {
        email: 'newuser@example.com',
        password: 'password123',
        confirmPassword: 'password123',
        firstName: 'New',
        lastName: 'User',
        organizationName: 'New Org',
        organizationDomain: 'new-org',
      }
      const mockResponse = {
        data: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          expiresAt: '2024-12-31T23:59:59Z',
          user: mockUser,
          organization: mockOrganization,
        },
      }
      
      mockAxiosInstance.post.mockResolvedValue(mockResponse)
      
      const result = await authApi.register(registerData)
      
      expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/auth/register', registerData)
      expect(result).toEqual(mockResponse.data)
    })
  })

  describe('refreshToken', () => {
    it('should refresh access token', async () => {
      const refreshToken = 'old-refresh-token'
      const mockResponse = {
        data: {
          accessToken: 'new-access-token',
          refreshToken: 'new-refresh-token',
          expiresAt: '2024-12-31T23:59:59Z',
        },
      }
      
      mockAxiosInstance.post.mockResolvedValue(mockResponse)
      
      const result = await authApi.refreshToken(refreshToken)
      
      expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/auth/refresh', {}, {
        // Lets the refresh finish when the page is left, so the rotated cookie is not lost
        adapter: 'fetch',
        fetchOptions: { keepalive: true },
      })
      expect(result).toEqual(mockResponse.data)
    })

    it('reuses one refresh request when several callers refresh at the same time', async () => {
      let resolveRefresh: (value: { data: { accessToken: string; refreshToken: string; expiresAt: string } }) => void = () => undefined
      mockAxiosInstance.post.mockImplementation(() => new Promise((resolve) => {
        resolveRefresh = resolve
      }))

      const first = authApi.refreshToken()
      const second = authApi.refreshToken()

      resolveRefresh({
        data: {
          accessToken: 'shared-access-token',
          refreshToken: 'shared-refresh-token',
          expiresAt: '2024-12-31T23:59:59Z',
        },
      })

      await expect(first).resolves.toEqual({
        accessToken: 'shared-access-token',
        refreshToken: 'shared-refresh-token',
        expiresAt: '2024-12-31T23:59:59Z',
      })
      await expect(second).resolves.toEqual({
        accessToken: 'shared-access-token',
        refreshToken: 'shared-refresh-token',
        expiresAt: '2024-12-31T23:59:59Z',
      })
      expect(mockAxiosInstance.post).toHaveBeenCalledTimes(1)
    })
  })

  describe('requestPasswordReset', () => {
    it('should request password reset', async () => {
      const data = { email: 'test@example.com', organizationDomain: 'test-org' }
      mockAxiosInstance.post.mockResolvedValue({})
      
      await authApi.requestPasswordReset(data)
      
      expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/auth/forgot-password', data, { headers: { 'Accept-Language': 'fr' } })
    })
  })

  describe('confirmPasswordReset', () => {
    it('should confirm password reset', async () => {
      const data = { 
        email: 'test@example.com', 
        token: 'reset-token', 
        newPassword: 'newPassword123',
        confirmPassword: 'newPassword123'
      }
      mockAxiosInstance.post.mockResolvedValue({})
      
      await authApi.confirmPasswordReset(data)
      
      expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/auth/confirm-reset-password', data)
    })
  })

  describe('logout', () => {
    afterEach(() => {
      tokenUtils.clearTokens()
    })

    it('should send the access token so the API can revoke the session', async () => {
      tokenUtils.saveRefreshedTokens({
        accessToken: 'access-token',
        refreshToken: '',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      })
      mockAxiosInstance.post.mockResolvedValue({})
      
      await authApi.logout()
      
      expect(mockAxiosInstance.post).toHaveBeenCalledTimes(1)
      expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/auth/logout', {}, {
        headers: { Authorization: 'Bearer access-token' },
      })
    })

    it('should refresh an expired access token before logging out', async () => {
      tokenUtils.saveRefreshedTokens({
        accessToken: 'expired-token',
        refreshToken: '',
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      })
      mockAxiosInstance.post
        .mockResolvedValueOnce({ data: { accessToken: 'fresh-token' } })
        .mockResolvedValueOnce({})

      await authApi.logout()

      expect(mockAxiosInstance.post).toHaveBeenNthCalledWith(1, '/api/auth/refresh', {}, expect.anything())
      expect(mockAxiosInstance.post).toHaveBeenNthCalledWith(2, '/api/auth/logout', {}, {
        headers: { Authorization: 'Bearer fresh-token' },
      })
    })

    it('should handle logout errors gracefully', async () => {
      mockAxiosInstance.post.mockRejectedValue(new Error('Server error'))
      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation()
      
      // Should not throw
      await expect(authApi.logout()).resolves.toBeUndefined()
      expect(consoleWarnSpy).toHaveBeenCalled()
      
      consoleWarnSpy.mockRestore()
    })
  })
})

describe('tokenUtils', () => {
  beforeEach(() => {
    localStorageMock.clear()
    tokenUtils.clearTokens()
  })

  describe('saveTokens', () => {
    it('should keep the access token in memory and not persist tokens in localStorage', () => {
      const authResponse = {
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        expiresAt: '2024-12-31T23:59:59Z',
        user: mockUser,
        organization: mockOrganization,
      }
      
      tokenUtils.saveTokens(authResponse)
      
      expect(tokenUtils.getAccessToken()).toBe('access-token')
      expect(localStorageMock.getItem('accessToken')).toBe(null)
      expect(localStorageMock.getItem('refreshToken')).toBe(null)
      expect(localStorageMock.getItem('user')).toBe(JSON.stringify(mockUser))
      expect(localStorageMock.getItem('organization')).toBe(JSON.stringify(mockOrganization))
    })
  })

  describe('getAccessToken', () => {
    it('should retrieve access token from memory', () => {
      tokenUtils.saveTokens({
        accessToken: 'test-token',
        refreshToken: 'refresh-token',
        expiresAt: '2099-12-31T23:59:59Z',
        user: mockUser,
        organization: mockOrganization,
      })
      expect(tokenUtils.getAccessToken()).toBe('test-token')
    })

    it('should return null if no token exists', () => {
      tokenUtils.clearTokens()
      expect(tokenUtils.getAccessToken()).toBe(null)
    })
  })

  describe('getRefreshToken', () => {
    it('should not expose the refresh token to JavaScript', () => {
      expect(tokenUtils.getRefreshToken()).toBe(null)
    })
  })

  describe('getUser', () => {
    it('should retrieve and parse user data', () => {
      localStorageMock.setItem('user', JSON.stringify(mockUser))
      const user = tokenUtils.getUser()
      expect(user).toEqual(mockUser)
    })

    it('should return null if no user data exists', () => {
      expect(tokenUtils.getUser()).toBe(null)
    })
  })

  describe('getOrganization', () => {
    it('should retrieve and parse organization data', () => {
      localStorageMock.setItem('organization', JSON.stringify(mockOrganization))
      const org = tokenUtils.getOrganization()
      expect(org).toEqual(mockOrganization)
    })

    it('should return null if no organization data exists', () => {
      expect(tokenUtils.getOrganization()).toBe(null)
    })
  })

  describe('isTokenExpired', () => {
    it('should return true if token is expired', () => {
      const pastDate = new Date(Date.now() - 1000 * 60 * 60) // 1 hour ago
      tokenUtils.saveTokens({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        expiresAt: pastDate.toISOString(),
        user: mockUser,
        organization: mockOrganization,
      })
      expect(tokenUtils.isTokenExpired()).toBe(true)
    })

    it('should return false if token is not expired', () => {
      const futureDate = new Date(Date.now() + 1000 * 60 * 60) // 1 hour from now
      tokenUtils.saveTokens({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        expiresAt: futureDate.toISOString(),
        user: mockUser,
        organization: mockOrganization,
      })
      expect(tokenUtils.isTokenExpired()).toBe(false)
    })

    it('should return true if no expiry exists', () => {
      expect(tokenUtils.isTokenExpired()).toBe(true)
    })
  })

  describe('clearTokens', () => {
    it('should clear in-memory tokens and stored profile data', () => {
      tokenUtils.saveTokens({
        accessToken: 'token',
        refreshToken: 'token',
        expiresAt: '2024-12-31T23:59:59Z',
        user: mockUser,
        organization: mockOrganization,
      })
      
      tokenUtils.clearTokens()
      
      expect(tokenUtils.getAccessToken()).toBe(null)
      expect(localStorageMock.getItem('accessToken')).toBe(null)
      expect(localStorageMock.getItem('refreshToken')).toBe(null)
      expect(localStorageMock.getItem('user')).toBe(null)
      expect(localStorageMock.getItem('organization')).toBe(null)
    })
  })
})


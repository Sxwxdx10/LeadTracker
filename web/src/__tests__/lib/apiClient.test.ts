import { apiRequest } from '@/lib/apiClient'
import { authApi, tokenUtils } from '@/lib/auth'
import { mockOrganization, mockUser } from '@/__tests__/mocks/handlers'

type FetchMock = jest.MockedFunction<typeof fetch>

interface MockResponseInit {
  ok: boolean
  status: number
  jsonBody?: unknown
  textBody?: string
}

function createMockResponse(init: MockResponseInit): Response {
  const textBody = init.textBody ?? (init.jsonBody === undefined ? '' : JSON.stringify(init.jsonBody))
  return {
    ok: init.ok,
    status: init.status,
    json: async () => init.jsonBody,
    text: async () => textBody,
  } as Response
}

function getFetchMock(): FetchMock {
  return global.fetch as FetchMock
}

function lastFetchCall(): [RequestInfo | URL, RequestInit | undefined] {
  const call = getFetchMock().mock.calls.at(-1)
  if (!call) {
    throw new Error('fetch was not called')
  }
  return [call[0], call[1]]
}

function lastHeaders(): Record<string, string> {
  const [, init] = lastFetchCall()
  const headers = init?.headers
  if (!headers || Array.isArray(headers) || headers instanceof Headers) {
    throw new Error('expected fetch headers to be a plain object')
  }
  return headers as Record<string, string>
}

describe('apiRequest', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    tokenUtils.clearTokens()
    localStorage.clear()
    global.fetch = jest.fn()
  })

  afterEach(() => {
    tokenUtils.clearTokens()
    localStorage.clear()
    global.fetch = originalFetch
  })

  it('returns parsed JSON on a successful GET and prefixes the API base URL', async () => {
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: true, status: 200, jsonBody: { id: 'lead-1', title: 'Acme' } })
    )

    const result = await apiRequest<{ id: string; title: string }>('/api/leads/lead-1')

    expect(result).toEqual({ id: 'lead-1', title: 'Acme' })
    const [url, init] = lastFetchCall()
    expect(url).toBe('http://localhost:8080/api/leads/lead-1')
    expect(init?.credentials).toBe('include')
    expect(lastHeaders()['Content-Type']).toBe('application/json')
  })

  it('gets a new access token when it is missing or expired, then asks again', async () => {
    const refresh = jest
      .spyOn(authApi, 'refreshToken')
      .mockResolvedValue({ accessToken: 'new-token', refreshToken: '', expiresAt: '2030-01-01T00:00:00Z' })
    getFetchMock()
      .mockResolvedValueOnce(createMockResponse({ ok: false, status: 401 }))
      .mockResolvedValueOnce(createMockResponse({ ok: true, status: 200, jsonBody: { ok: true } }))

    await expect(apiRequest('/api/tasks/my-day')).resolves.toEqual({ ok: true })

    expect(lastHeaders()['Authorization']).toBe('Bearer new-token')
    expect(tokenUtils.getAccessToken()).toBe('new-token')
    refresh.mockRestore()
  })

  it('uses an absolute URL without prefixing the API base', async () => {
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: true, status: 200, jsonBody: { ok: true } })
    )

    await apiRequest('https://cdn.example.com/health')

    expect(lastFetchCall()[0]).toBe('https://cdn.example.com/health')
  })

  it('returns undefined for HTTP 204 No Content', async () => {
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 204 }))

    const result = await apiRequest<void>('/api/notifications/n-1/read', { method: 'PUT' })

    expect(result).toBeUndefined()
    expect(lastFetchCall()[1]?.method).toBe('PUT')
  })

  it('throws the response body when the request fails', async () => {
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: false, status: 400, textBody: 'Email is required' })
    )

    await expect(apiRequest('/api/leads')).rejects.toThrow('Email is required')
  })

  it('throws a status fallback when the error body is empty', async () => {
    getFetchMock().mockResolvedValue(createMockResponse({ ok: false, status: 503, textBody: '' }))

    await expect(apiRequest('/api/leads')).rejects.toThrow('API request failed: 503')
  })

  it('sends the Authorization header when an access token is present', async () => {
    tokenUtils.saveTokens({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: '2099-12-31T23:59:59Z',
      user: mockUser,
      organization: mockOrganization,
    })
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 200, jsonBody: {} }))

    await apiRequest('/api/users/me')

    expect(lastHeaders().Authorization).toBe('Bearer access-token')
  })

  it('sends X-Org-Id from stored organization JSON', async () => {
    localStorage.setItem('organization', JSON.stringify({ id: 'org-42', name: 'Acme' }))
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 200, jsonBody: {} }))

    await apiRequest('/api/organization')

    expect(lastHeaders()['X-Org-Id']).toBe('org-42')
  })

  it('continues the request when stored organization JSON is invalid', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation()
    localStorage.setItem('organization', '{not-json')
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: true, status: 200, jsonBody: { id: 'ok' } })
    )

    const result = await apiRequest<{ id: string }>('/api/organization')

    expect(result).toEqual({ id: 'ok' })
    expect(lastHeaders()['X-Org-Id']).toBeUndefined()
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to parse organization data:',
      expect.any(SyntaxError)
    )
    consoleError.mockRestore()
  })

  it('merges caller headers over the default JSON content type', async () => {
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 200, jsonBody: {} }))

    await apiRequest('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data', 'X-Trace': 'abc' },
      body: 'payload',
    })

    const headers = lastHeaders()
    expect(headers['Content-Type']).toBe('multipart/form-data')
    expect(headers['X-Trace']).toBe('abc')
    expect(lastFetchCall()[1]?.body).toBe('payload')
  })
})

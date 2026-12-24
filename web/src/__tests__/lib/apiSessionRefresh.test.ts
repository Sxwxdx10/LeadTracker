import { AxiosError, AxiosResponse } from 'axios'
import { mockUser } from '@/__tests__/mocks/handlers'

// jsdom has no Response
const rejectedRefresh = {
  ok: false,
  status: 401,
  statusText: 'Unauthorized',
  headers: {},
  text: async () => '{}',
} as unknown as Response

/** Real clients and interceptors, loaded fresh each time; only the network is replaced. */
async function requestLeadsWithRefresh(refresh: () => Promise<Response>) {
  // The refresh is sent with fetch
  const fetchMock = jest.fn(refresh)
  global.fetch = fetchMock

  // Every other call gets a 401. api.ts creates its client on import, so set the adapter first.
  jest.resetModules()
  const { default: freshAxios } = jest.requireActual<typeof import('axios')>('axios')
  freshAxios.defaults.adapter = (config) =>
    Promise.reject(
      new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
        status: 401,
        statusText: 'Unauthorized',
        data: {},
        headers: {},
        config,
      } as AxiosResponse)
    )
  const { leadsApi } = jest.requireActual<typeof import('@/lib/api')>('@/lib/api')

  await expect(leadsApi.getLeads()).rejects.toMatchObject({ isAxiosError: true })
  expect(fetchMock).toHaveBeenCalledTimes(1)
}

describe('session after a failed token refresh', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    localStorage.setItem('user', JSON.stringify(mockUser))
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.restoreAllMocks()
    localStorage.clear()
  })

  it.each([
    ['the page is left during the refresh', new DOMException('Aborted', 'AbortError')],
    ['the network is down', new TypeError('Failed to fetch')],
  ])('is kept when %s', async (_label, failure) => {
    await requestLeadsWithRefresh(() => Promise.reject(failure))
    expect(localStorage.getItem('user')).not.toBeNull()
  })

  it('is cleared when the API rejects the refresh', async () => {
    await requestLeadsWithRefresh(async () => rejectedRefresh)
    expect(localStorage.getItem('user')).toBeNull()
  })
})

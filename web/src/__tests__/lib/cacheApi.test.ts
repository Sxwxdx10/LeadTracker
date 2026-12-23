import axios from 'axios'
import { cacheUtils } from '@/hooks/useCache'
import cachedApi, {
  CACHE_DEPENDENCIES,
  CACHE_TAGS,
  cacheInvalidation,
  useAnalyticsApi,
  useLeadsApi,
  useTasksApi,
} from '@/lib/cacheApi'

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}))

const mockedAxios = {
  get: axios.get as jest.Mock,
  post: axios.post as jest.Mock,
  put: axios.put as jest.Mock,
  delete: axios.delete as jest.Mock,
}

describe('cachedApi', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    cacheUtils.clear()
    jest.spyOn(console, 'log').mockImplementation()
    jest.spyOn(console, 'error').mockImplementation()
  })

  afterEach(() => {
    cacheUtils.clear()
    jest.restoreAllMocks()
  })

  it('fetches on a cache miss and stores the response', async () => {
    mockedAxios.get.mockResolvedValue({ data: { items: [1] } })

    const first = await cachedApi.get<{ items: number[] }>('/api/leads')
    const second = await cachedApi.get<{ items: number[] }>('/api/leads')

    expect(first).toEqual({ items: [1] })
    expect(second).toEqual({ items: [1] })
    expect(mockedAxios.get).toHaveBeenCalledTimes(1)
    expect(mockedAxios.get).toHaveBeenCalledWith(
      'http://localhost:8080/api/leads',
      expect.objectContaining({
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      })
    )
  })

  it('returns cached data without calling the API', async () => {
    cacheUtils.set('GET:/api/users', { cached: true }, { ttl: 60_000 })

    const result = await cachedApi.get<{ cached: boolean }>('/api/users')

    expect(result).toEqual({ cached: true })
    expect(mockedAxios.get).not.toHaveBeenCalled()
  })

  it('bypasses cache when forceRefresh is set', async () => {
    cacheUtils.set('custom-key', { stale: true }, { ttl: 60_000 })
    mockedAxios.get.mockResolvedValue({ data: { stale: false } })

    const result = await cachedApi.get<{ stale: boolean }>('/api/users', {
      cache: { key: 'custom-key', forceRefresh: true, ttl: 1000, tags: ['users'], dependencies: ['user_auth'] },
      headers: { Authorization: 'Bearer abc' },
    })

    expect(result).toEqual({ stale: false })
    expect(mockedAxios.get).toHaveBeenCalledWith(
      'http://localhost:8080/api/users',
      expect.objectContaining({
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          Authorization: 'Bearer abc',
        }),
      })
    )
  })

  it('falls back to cached data when the GET request fails', async () => {
    cacheUtils.set('GET:/api/reports', { fromCache: true }, { ttl: 60_000, tags: ['reports'] })
    mockedAxios.get.mockRejectedValue(new Error('network down'))

    const result = await cachedApi.get<{ fromCache: boolean }>('/api/reports', {
      cache: { forceRefresh: true },
    })

    expect(result).toEqual({ fromCache: true })
  })

  it('rethrows GET errors when no cached fallback exists', async () => {
    mockedAxios.get.mockRejectedValue(new Error('network down'))

    await expect(cachedApi.get('/api/missing')).rejects.toThrow('network down')
  })

  it('posts data and invalidates tags and dependencies', async () => {
    cacheUtils.set('leads:list', { items: [] }, { ttl: 60_000, tags: [CACHE_TAGS.LEADS], dependencies: [CACHE_DEPENDENCIES.LEAD_STATUS] })
    mockedAxios.post.mockResolvedValue({ data: { id: 'lead-9' } })
    const invalidateTag = jest.spyOn(cacheUtils, 'invalidateByTag')
    const invalidateDep = jest.spyOn(cacheUtils, 'invalidateByDependency')

    const result = await cachedApi.post<{ id: string }>(
      '/api/leads',
      { title: 'New lead' },
      { cache: { tags: [CACHE_TAGS.LEADS], dependencies: [CACHE_DEPENDENCIES.LEAD_STATUS] } }
    )

    expect(result).toEqual({ id: 'lead-9' })
    expect(mockedAxios.post).toHaveBeenCalledWith(
      'http://localhost:8080/api/leads',
      { title: 'New lead' },
      expect.objectContaining({
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      })
    )
    expect(invalidateTag).toHaveBeenCalledWith(CACHE_TAGS.LEADS)
    expect(invalidateDep).toHaveBeenCalledWith(CACHE_DEPENDENCIES.LEAD_STATUS)
  })

  it('rethrows POST errors', async () => {
    mockedAxios.post.mockRejectedValue(new Error('create failed'))

    await expect(cachedApi.post('/api/leads', { title: 'x' })).rejects.toThrow('create failed')
  })

  it('puts data and invalidates related cache entries', async () => {
    mockedAxios.put.mockResolvedValue({ data: { id: 'lead-1', title: 'Updated' } })
    const invalidateTag = jest.spyOn(cacheUtils, 'invalidateByTag')

    const result = await cachedApi.put<{ title: string }>(
      '/api/leads/lead-1',
      { title: 'Updated' },
      { cache: { tags: [CACHE_TAGS.LEADS] } }
    )

    expect(result.title).toBe('Updated')
    expect(mockedAxios.put).toHaveBeenCalledWith(
      'http://localhost:8080/api/leads/lead-1',
      { title: 'Updated' },
      expect.any(Object)
    )
    expect(invalidateTag).toHaveBeenCalledWith(CACHE_TAGS.LEADS)
  })

  it('rethrows PUT errors', async () => {
    mockedAxios.put.mockRejectedValue(new Error('update failed'))

    await expect(cachedApi.put('/api/leads/1', { title: 'x' })).rejects.toThrow('update failed')
  })

  it('deletes a resource and invalidates tags', async () => {
    mockedAxios.delete.mockResolvedValue({ data: { deleted: true } })
    const invalidateDep = jest.spyOn(cacheUtils, 'invalidateByDependency')

    const result = await cachedApi.delete<{ deleted: boolean }>('/api/leads/lead-1', {
      cache: { dependencies: [CACHE_DEPENDENCIES.ORGANIZATION_DATA] },
    })

    expect(result).toEqual({ deleted: true })
    expect(mockedAxios.delete).toHaveBeenCalledWith(
      'http://localhost:8080/api/leads/lead-1',
      expect.any(Object)
    )
    expect(invalidateDep).toHaveBeenCalledWith(CACHE_DEPENDENCIES.ORGANIZATION_DATA)
  })

  it('rethrows DELETE errors', async () => {
    mockedAxios.delete.mockRejectedValue(new Error('delete failed'))

    await expect(cachedApi.delete('/api/leads/1')).rejects.toThrow('delete failed')
  })
})

describe('entity cache helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    cacheUtils.clear()
    jest.spyOn(console, 'log').mockImplementation()
    jest.spyOn(console, 'error').mockImplementation()
  })

  afterEach(() => {
    cacheUtils.clear()
    jest.restoreAllMocks()
  })

  it('loads, creates, updates, and deletes leads through useLeadsApi', async () => {
    const leadsApi = useLeadsApi()
    mockedAxios.get.mockResolvedValueOnce({ data: [{ id: '1' }] }).mockResolvedValueOnce({ data: { id: '1' } })
    mockedAxios.post.mockResolvedValue({ data: { id: '2' } })
    mockedAxios.put.mockResolvedValue({ data: { id: '1', title: 'Edited' } })
    mockedAxios.delete.mockResolvedValue({ data: undefined })

    await expect(leadsApi.getLeads()).resolves.toEqual([{ id: '1' }])
    await expect(leadsApi.getLead('1')).resolves.toEqual({ id: '1' })
    await expect(leadsApi.createLead({ title: 'New' })).resolves.toEqual({ id: '2' })
    await expect(leadsApi.updateLead('1', { title: 'Edited' })).resolves.toEqual({ id: '1', title: 'Edited' })
    await leadsApi.deleteLead('1')

    expect(mockedAxios.get).toHaveBeenNthCalledWith(1, 'http://localhost:8080/api/leads', expect.any(Object))
    expect(mockedAxios.get).toHaveBeenNthCalledWith(2, 'http://localhost:8080/api/leads/1', expect.any(Object))
    expect(mockedAxios.post).toHaveBeenCalledWith('http://localhost:8080/api/leads', { title: 'New' }, expect.any(Object))
    expect(mockedAxios.put).toHaveBeenCalledWith('http://localhost:8080/api/leads/1', { title: 'Edited' }, expect.any(Object))
    expect(mockedAxios.delete).toHaveBeenCalledWith('http://localhost:8080/api/leads/1', expect.any(Object))
  })

  it('loads analytics and reports through useAnalyticsApi', async () => {
    const analyticsApi = useAnalyticsApi()
    mockedAxios.get
      .mockResolvedValueOnce({ data: { conversionRate: 12 } })
      .mockResolvedValueOnce({ data: { total: 3 } })

    await expect(analyticsApi.getAnalytics()).resolves.toEqual({ conversionRate: 12 })
    await expect(analyticsApi.getReports()).resolves.toEqual({ total: 3 })
    expect(mockedAxios.get).toHaveBeenNthCalledWith(1, 'http://localhost:8080/api/analytics', expect.any(Object))
    expect(mockedAxios.get).toHaveBeenNthCalledWith(2, 'http://localhost:8080/api/reports', expect.any(Object))
  })

  it('loads, creates, updates, and deletes tasks through useTasksApi', async () => {
    const tasksApi = useTasksApi()
    mockedAxios.get.mockResolvedValueOnce({ data: [{ id: 't1' }] }).mockResolvedValueOnce({ data: { id: 't1' } })
    mockedAxios.post.mockResolvedValue({ data: { id: 't2' } })
    mockedAxios.put.mockResolvedValue({ data: { id: 't1', title: 'Done' } })
    mockedAxios.delete.mockResolvedValue({ data: undefined })

    await expect(tasksApi.getTasks()).resolves.toEqual([{ id: 't1' }])
    await expect(tasksApi.getTask('t1')).resolves.toEqual({ id: 't1' })
    await expect(tasksApi.createTask({ title: 'Call' })).resolves.toEqual({ id: 't2' })
    await expect(tasksApi.updateTask('t1', { title: 'Done' })).resolves.toEqual({ id: 't1', title: 'Done' })
    await tasksApi.deleteTask('t1')

    expect(mockedAxios.get).toHaveBeenNthCalledWith(1, 'http://localhost:8080/api/tasks', expect.any(Object))
    expect(mockedAxios.get).toHaveBeenNthCalledWith(2, 'http://localhost:8080/api/tasks/t1', expect.any(Object))
  })

  it('invalidates tagged caches and clears everything', () => {
    cacheUtils.set('leads:list', { items: [] }, { ttl: 60_000, tags: [CACHE_TAGS.LEADS] })
    cacheUtils.set('analytics:overview', { total: 1 }, { ttl: 60_000, tags: [CACHE_TAGS.ANALYTICS] })
    cacheUtils.set('reports:overview', { total: 1 }, { ttl: 60_000, tags: [CACHE_TAGS.REPORTS] })
    cacheUtils.set('tasks:list', { items: [] }, { ttl: 60_000, tags: [CACHE_TAGS.TASKS] })
    cacheUtils.set('auth:session', { user: '1' }, { ttl: 60_000, dependencies: [CACHE_DEPENDENCIES.USER_AUTH] })

    cacheInvalidation.invalidateLeads()
    expect(cacheUtils.get('leads:list')).toBeNull()

    cacheInvalidation.invalidateAnalytics()
    expect(cacheUtils.get('analytics:overview')).toBeNull()

    cacheInvalidation.invalidateReports()
    expect(cacheUtils.get('reports:overview')).toBeNull()

    cacheInvalidation.invalidateTasks()
    expect(cacheUtils.get('tasks:list')).toBeNull()

    cacheInvalidation.invalidateAuth()
    expect(cacheUtils.get('auth:session')).toBeNull()

    cacheUtils.set('leftover', { ok: true }, { ttl: 60_000 })
    cacheInvalidation.invalidateAll()
    expect(cacheUtils.get('leftover')).toBeNull()
  })
})

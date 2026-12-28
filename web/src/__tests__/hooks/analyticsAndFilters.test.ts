import React from 'react'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAnalytics } from '@/hooks/useAnalytics'
import { useFilterOptions } from '@/hooks/useFilterOptions'
import { useFilterPanel, FilterState, SavedFilter } from '@/hooks/useFilterPanel'
import { useSavedFilters } from '@/hooks/useSavedFilters'
import apiClient from '@/lib/api'
import { AnalyticsResponse } from '@/types/analytics'
import { Lead, Stage } from '@/types/lead'

const mockReplace = jest.fn()
let mockSearchParams = new URLSearchParams()

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    prefetch: jest.fn(),
    back: jest.fn(),
    pathname: '/',
    query: {},
    asPath: '/',
  }),
  usePathname: () => '/',
  useSearchParams: () => mockSearchParams,
  useParams: () => ({}),
}))

jest.mock('@/lib/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}))

const mockedGet = apiClient.get as jest.MockedFunction<typeof apiClient.get>
const mockedPost = apiClient.post as jest.MockedFunction<typeof apiClient.post>
const mockedPut = apiClient.put as jest.MockedFunction<typeof apiClient.put>
const mockedDelete = apiClient.delete as jest.MockedFunction<typeof apiClient.delete>

const savedFilterPayload = (overrides: Record<string, unknown> = {}) => ({
  id: '1',
  name: 'Leads qualifiés',
  description: JSON.stringify({ isFavorite: true, filters: { searchTerm: '', stageIds: [], ownerIds: [], statuses: [], companies: [], dateRange: {}, valueRange: {}, probabilityRange: {} } }),
  usageCount: 15,
  createdAt: '2024-01-15T10:00:00Z',
  updatedAt: '2024-01-20T14:30:00Z',
  ...overrides,
})

const analyticsPayload: AnalyticsResponse = {
  startDate: '2024-01-01',
  endDate: '2024-01-30',
  users: [],
  globalMetrics: {
    totalLeads: 10,
    totalConversions: 4,
    totalRevenue: 50000,
    avgConversionRate: 40,
  },
  conversionFunnel: [],
  sourceAnalysis: [],
  userPerformance: [],
  temporalTrends: [],
}

const createQueryWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children)
  return Wrapper
}

const baseLead = (overrides: Partial<Lead> = {}): Lead => ({
  id: 'lead-1',
  title: 'Deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  status: 'Open',
  stageId: 's1',
  organizationId: 'org',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-02T00:00:00Z',
  estimatedValue: 1000,
  probability: 40,
  company: 'Acme',
  assignedUserId: 'u1',
  ...overrides,
})

describe('useAnalytics', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('fetches analytics with the default 30d period', async () => {
    mockedGet.mockResolvedValue({ data: analyticsPayload })

    const { result } = renderHook(() => useAnalytics())

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(mockedGet).toHaveBeenCalledWith('/api/analytics?period=30d')
    expect(result.current.data).toEqual(analyticsPayload)
    expect(result.current.error).toBeNull()
  })

  it('appends custom dates and a specific user id', async () => {
    mockedGet.mockResolvedValue({ data: analyticsPayload })

    const { result } = renderHook(() =>
      useAnalytics({
        period: 'custom',
        startDate: '2024-01-01',
        endDate: '2024-01-31',
        userId: 'user-9',
      })
    )

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(mockedGet).toHaveBeenCalledWith(
      '/api/analytics?period=custom&startDate=2024-01-01&endDate=2024-01-31&userId=user-9'
    )
  })

  it('omits userId when the filter is all', async () => {
    mockedGet.mockResolvedValue({ data: analyticsPayload })

    const { result } = renderHook(() => useAnalytics({ period: '7d', userId: 'all' }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockedGet).toHaveBeenCalledWith('/api/analytics?period=7d')
  })

  it('explains a failed request in the language of the user, whatever the API says', async () => {
    mockedGet.mockRejectedValue({ response: { data: { message: 'Analytics unavailable' } } })

    const { result } = renderHook(() => useAnalytics({ period: '90d' }))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe("Les données n'ont pas pu être chargées")
    expect(result.current.data).toBeNull()
  })

  it('falls back to a generic error when the API omits a message', async () => {
    mockedGet.mockRejectedValue(new Error('network'))

    const { result } = renderHook(() => useAnalytics())

    await waitFor(() => expect(result.current.error).toBe("Les données n'ont pas pu être chargées"))
  })

  it('keeps the last choices when an earlier request answers late, and the old report until then', async () => {
    const answers: ((value: unknown) => void)[] = []
    mockedGet.mockImplementation(() => new Promise((resolve) => answers.push(resolve)) as never)
    const report = (totalLeads: number) => ({ data: { ...analyticsPayload, globalMetrics: { ...analyticsPayload.globalMetrics, totalLeads } } })

    const { result, rerender } = renderHook(({ period }) => useAnalytics({ period }), { initialProps: { period: '7d' as '7d' | '30d' | '1y' } })
    await act(async () => answers[0]!(report(7)))
    rerender({ period: '30d' })
    rerender({ period: '1y' })
    expect(result.current.data?.globalMetrics.totalLeads).toBe(7)
    expect(result.current.loading).toBe(true)

    await act(async () => answers[2]!(report(365)))
    await act(async () => answers[1]!(report(30)))
    expect(result.current.data?.globalMetrics.totalLeads).toBe(365)
    expect(result.current.loading).toBe(false)
  })

  it('refetches analytics and updates data', async () => {
    mockedGet
      .mockResolvedValueOnce({ data: analyticsPayload })
      .mockResolvedValueOnce({
        data: {
          ...analyticsPayload,
          globalMetrics: { ...analyticsPayload.globalMetrics, totalLeads: 22 },
        },
      })

    const { result } = renderHook(() => useAnalytics({ period: '1y' }))
    await waitFor(() => expect(result.current.data?.globalMetrics.totalLeads).toBe(10))

    let refetched: AnalyticsResponse | undefined
    await act(async () => {
      refetched = await result.current.refetch()
    })

    expect(refetched?.globalMetrics.totalLeads).toBe(22)
    expect(result.current.data?.globalMetrics.totalLeads).toBe(22)
  })
})

describe('useFilterOptions', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    localStorage.setItem('token', 'test-token')
    global.fetch = jest.fn()
  })

  afterEach(() => {
    global.fetch = originalFetch
    localStorage.clear()
  })

  it('maps stages, users, and static statuses', async () => {
    const fetchMock = global.fetch as jest.MockedFunction<typeof fetch>
    fetchMock
      .mockResolvedValueOnce({
        json: async () => [{ id: 's1', name: 'New' }],
      } as Response)
      .mockResolvedValueOnce({
        json: async () => ({
          data: [{ id: 'u1', firstName: 'Ada', lastName: 'Lovelace' }],
        }),
      } as Response)

    const { result } = renderHook(() => useFilterOptions(), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(fetchMock).toHaveBeenCalledWith('/api/stages', {
      headers: { Authorization: 'Bearer test-token' },
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/users?pageSize=100', {
      headers: { Authorization: 'Bearer test-token' },
    })
    expect(result.current.data?.stages).toEqual([{ value: 's1', label: 'New' }])
    expect(result.current.data?.users).toEqual([{ value: 'u1', label: 'Ada Lovelace' }])
    expect(result.current.data?.statuses.map((status) => status.value)).toEqual([
      'Open',
      'InProgress',
      'Qualified',
      'Won',
      'Lost',
      'Unqualified',
    ])
  })

  it('returns an empty user list when the users payload has no data', async () => {
    const fetchMock = global.fetch as jest.MockedFunction<typeof fetch>
    fetchMock
      .mockResolvedValueOnce({
        json: async () => [],
      } as Response)
      .mockResolvedValueOnce({
        json: async () => ({}),
      } as Response)

    const { result } = renderHook(() => useFilterOptions(), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.users).toEqual([])
    expect(result.current.data?.stages).toEqual([])
  })

  it('exposes an error when stage loading fails', async () => {
    const fetchMock = global.fetch as jest.MockedFunction<typeof fetch>
    fetchMock.mockRejectedValue(new Error('stages down'))

    const { result } = renderHook(() => useFilterOptions(), { wrapper: createQueryWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 4000 })
    expect(result.current.error).toBeInstanceOf(Error)
  })
})

describe('useFilterPanel', () => {
  beforeEach(() => {
    mockReplace.mockClear()
    mockSearchParams = new URLSearchParams()
  })

  it('initializes filters from URL search params', async () => {
    mockSearchParams = new URLSearchParams(
      'search=acme&stages=s1,s2&owners=u1&statuses=Open&companies=Acme&dateFrom=2024-01-01&dateTo=2024-02-01&valueMin=100&valueMax=900&probMin=10&probMax=80'
    )

    const { result } = renderHook(() => useFilterPanel())

    await waitFor(() => expect(result.current.filters.searchTerm).toBe('acme'))
    expect(result.current.filters.stageIds).toEqual(['s1', 's2'])
    expect(result.current.filters.ownerIds).toEqual(['u1'])
    expect(result.current.filters.statuses).toEqual(['Open'])
    expect(result.current.filters.companies).toEqual(['Acme'])
    expect(result.current.filters.dateRange).toEqual({ from: '2024-01-01', to: '2024-02-01' })
    expect(result.current.filters.valueRange).toEqual({ min: 100, max: 900 })
    expect(result.current.filters.probabilityRange).toEqual({ min: 10, max: 80 })
  })

  it('opens, toggles, and closes the panel', () => {
    const { result } = renderHook(() => useFilterPanel())

    act(() => {
      result.current.openPanel()
    })
    expect(result.current.isOpen).toBe(true)

    act(() => {
      result.current.togglePanel()
    })
    expect(result.current.isOpen).toBe(false)

    act(() => {
      result.current.togglePanel()
      result.current.closePanel()
    })
    expect(result.current.isOpen).toBe(false)
  })

  it('updates filters, tracks unsaved changes, and applies them to the URL', () => {
    const { result } = renderHook(() => useFilterPanel())

    act(() => {
      result.current.updateFilter('searchTerm', '  acme  ')
      result.current.updateFilter('stageIds', ['s1', 's2'])
      result.current.updateFilter('ownerIds', ['u1'])
      result.current.updateFilter('statuses', ['Open', 'Won'])
      result.current.updateFilter('companies', ['Acme'])
      result.current.updateFilter('dateRange', { from: '2024-01-01', to: '2024-01-31' })
      result.current.updateFilter('valueRange', { min: 50, max: 500 })
      result.current.updateFilter('probabilityRange', { min: 20, max: 90 })
      result.current.openPanel()
    })

    expect(result.current.hasUnsavedChanges).toBe(true)
    expect(result.current.hasActiveFilters).toBe(true)
    expect(result.current.getActiveFiltersCount).toBe(8)
    expect(result.current.toQueryParams()).toEqual({
      searchTerm: 'acme',
      stageIds: ['s1', 's2'],
      assignedUserIds: ['u1'],
      statuses: ['Open', 'Won'],
      companies: ['Acme'],
      createdFrom: new Date(2024, 0, 1).toISOString(),
      createdTo: new Date(2024, 0, 31, 23, 59, 59, 999).toISOString(),
      minValue: 50,
      maxValue: 500,
      minProbability: 20,
      maxProbability: 90,
    })

    act(() => {
      result.current.applyFilters()
    })

    expect(mockReplace).toHaveBeenCalled()
    const url = mockReplace.mock.calls[0]?.[0] as string
    expect(url).toContain('search=')
    expect(url).toContain('stages=s1')
    expect(url).toContain('owners=u1')
    expect(url).toContain('statuses=Open')
    expect(url).toContain('companies=Acme')
    expect(url).toContain('dateFrom=2024-01-01')
    expect(url).toContain('valueMin=50')
    expect(url).toContain('probMax=90')
    expect(result.current.isOpen).toBe(false)
    expect(result.current.hasUnsavedChanges).toBe(false)
  })

  it('adds and removes multi-select values without duplicating', () => {
    const { result } = renderHook(() => useFilterPanel())

    act(() => {
      result.current.addFilterValue('stageIds', 's1')
      result.current.addFilterValue('stageIds', 's1')
      result.current.addFilterValue('ownerIds', 'u1')
    })
    expect(result.current.filters.stageIds).toEqual(['s1'])
    expect(result.current.filters.ownerIds).toEqual(['u1'])

    act(() => {
      result.current.removeFilterValue('stageIds', 's1')
    })
    expect(result.current.filters.stageIds).toEqual([])
  })

  it('resets and clears filters', () => {
    const { result } = renderHook(() => useFilterPanel())

    act(() => {
      result.current.updateFilter('searchTerm', 'keep')
      result.current.openPanel()
      result.current.resetFilters()
    })
    expect(result.current.filters.searchTerm).toBe('')
    expect(result.current.hasUnsavedChanges).toBe(true)

    act(() => {
      result.current.updateFilter('searchTerm', 'gone')
      result.current.clearFilters()
    })
    expect(result.current.filters.searchTerm).toBe('')
    expect(result.current.isOpen).toBe(false)
    expect(mockReplace).toHaveBeenCalledWith('', { scroll: false })
  })

  it('keeps company names that have a comma in the URL, and ignores a date that does not exist', () => {
    mockSearchParams = new URLSearchParams('companies=Acme%2C+Inc.&companies=Beta&dateFrom=20261-01-01&dateTo=')
    const { result } = renderHook(() => useFilterPanel())
    expect(result.current.toQueryParams()).toEqual({ companies: ['Acme, Inc.', 'Beta'] })

    act(() => result.current.applyFilters())
    const url = mockReplace.mock.lastCall?.[0] as string
    expect(new URLSearchParams(url).getAll('companies')).toEqual(['Acme, Inc.', 'Beta'])
  })

  it('loads a saved filter and reports inactive defaults', () => {
    const { result } = renderHook(() => useFilterPanel())
    expect(result.current.hasActiveFilters).toBe(false)
    expect(result.current.getActiveFiltersCount).toBe(0)
    expect(result.current.toQueryParams()).toEqual({})

    const saved: SavedFilter = {
      id: 'f1',
      name: 'Hot',
      isFavorite: true,
      usageCount: 1,
      createdAt: '2024-01-01',
      updatedAt: '2024-01-02',
      filters: {
        searchTerm: 'vip',
        stageIds: [],
        ownerIds: [],
        statuses: [],
        companies: [],
        dateRange: {},
        valueRange: {},
        probabilityRange: {},
      },
    }

    act(() => {
      result.current.loadSavedFilter(saved)
    })
    expect(result.current.filters.searchTerm).toBe('vip')
    expect(result.current.hasUnsavedChanges).toBe(true)
  })

  it('applies client-side filters for stages, owners, statuses, companies, and ranges', () => {
    const { result } = renderHook(() => useFilterPanel())
    const stages: Stage[] = [
      { id: 's1', name: 'New', order: 1, organizationId: 'org' },
      { id: 'won', name: 'Won', order: 2, organizationId: 'org', isWonStage: true },
    ]
    const leads: Lead[] = [
      baseLead({ id: '1', stageId: 's1', status: 'Open', assignedUserId: 'u1', company: 'Acme', estimatedValue: 200, probability: 40 }),
      baseLead({ id: '2', stageId: 's1', status: 'Open', assignedUserId: 'u2', company: 'Beta', estimatedValue: 800, probability: 80 }),
      baseLead({ id: '3', stageId: 's1', status: 'Won', assignedUserId: 'u1', company: 'Acme', estimatedValue: 50, probability: 10 }),
    ]

    const singleStage = result.current.applyClientSideFilters(leads, stages, {
      searchTerm: '',
      stageIds: ['s1'],
      ownerIds: [],
      statuses: [],
      companies: [],
      dateRange: {},
      valueRange: {},
      probabilityRange: {},
    })
    expect(singleStage.map((lead) => lead.id)).toEqual(['1', '2'])

    const multi: FilterState = {
      searchTerm: '',
      stageIds: ['s1', 'won'],
      ownerIds: ['u1', 'u2'],
      statuses: ['Open', 'Won'],
      companies: ['Acme'],
      dateRange: {},
      valueRange: { min: 100, max: 500 },
      probabilityRange: { min: 20, max: 50 },
    }
    const filtered = result.current.applyClientSideFilters(leads, stages, multi)
    expect(filtered.map((lead) => lead.id)).toEqual(['1'])
  })

  it('keeps leads that sit inside open-ended value and probability ranges', () => {
    const { result } = renderHook(() => useFilterPanel())
    const leads = [
      baseLead({ id: 'low', estimatedValue: 10, probability: 5 }),
      baseLead({ id: 'high', estimatedValue: 900, probability: 95 }),
    ]

    const byMin = result.current.applyClientSideFilters(leads, [], {
      searchTerm: '',
      stageIds: [],
      ownerIds: [],
      statuses: [],
      companies: [],
      dateRange: {},
      valueRange: { min: 100 },
      probabilityRange: { min: 50 },
    })
    expect(byMin.map((lead) => lead.id)).toEqual(['high'])

    const byMax = result.current.applyClientSideFilters(leads, [], {
      searchTerm: '',
      stageIds: [],
      ownerIds: [],
      statuses: [],
      companies: [],
      dateRange: {},
      valueRange: { max: 100 },
      probabilityRange: { max: 50 },
    })
    expect(byMax.map((lead) => lead.id)).toEqual(['low'])
  })
})

describe('useSavedFilters', () => {
  it('loads saved filters and derives favorites and most-used lists', async () => {
    mockedGet.mockResolvedValueOnce({
      data: [
        savedFilterPayload(),
        savedFilterPayload({ id: '2', name: 'Mes leads', usageCount: 8, description: JSON.stringify({ isFavorite: false, filters: { searchTerm: '', stageIds: [], ownerIds: [], statuses: [], companies: [], dateRange: {}, valueRange: {}, probabilityRange: {} } }) }),
        savedFilterPayload({ id: '3', name: 'Fort potentiel', usageCount: 12 }),
      ],
    })
    const { result } = renderHook(() => useSavedFilters())

    await act(async () => {
      await result.current.loadSavedFilters()
    })

    expect(result.current.savedFilters).toHaveLength(3)
    expect(result.current.favoriteFilters.map((filter) => filter.id)).toEqual(['1', '3'])
    expect(result.current.mostUsedFilters[0]?.id).toBe('1')
    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('saves, updates usage, toggles favorite, updates, and deletes a filter', async () => {
    mockedGet.mockResolvedValueOnce({ data: [] })
    mockedPost.mockResolvedValueOnce({
      data: savedFilterPayload({ id: 'created', name: 'Mine', usageCount: 0 }),
    })
    mockedPost.mockResolvedValueOnce({ data: {} })
    mockedPut
      .mockResolvedValueOnce({
        data: savedFilterPayload({
          id: 'created',
          name: 'Mine',
          usageCount: 0,
          description: JSON.stringify({ isFavorite: false, filters: { searchTerm: 'x', stageIds: [], ownerIds: [], statuses: [], companies: [], dateRange: {}, valueRange: {}, probabilityRange: {} } }),
        }),
      })
      .mockResolvedValueOnce({
        data: savedFilterPayload({ id: 'created', name: 'Renamed', usageCount: 0 }),
      })
    mockedDelete.mockResolvedValueOnce({ data: {} })
    const { result } = renderHook(() => useSavedFilters())

    await act(async () => {
      await result.current.loadSavedFilters()
    })

    let createdId = ''
    await act(async () => {
      const created = await result.current.saveFilter('Mine', {
        searchTerm: 'x',
        stageIds: [],
        ownerIds: [],
        statuses: [],
        companies: [],
        dateRange: {},
        valueRange: {},
        probabilityRange: {},
      }, true)
      createdId = created.id
    })

    expect(result.current.savedFilters[0]?.name).toBe('Mine')
    expect(result.current.savedFilters[0]?.isFavorite).toBe(true)

    await act(async () => {
      await result.current.updateFilterUsage(createdId)
    })
    expect(result.current.savedFilters.find((filter) => filter.id === createdId)?.usageCount).toBe(1)

    await act(async () => {
      await result.current.toggleFavorite(createdId)
    })
    expect(result.current.savedFilters.find((filter) => filter.id === createdId)?.isFavorite).toBe(false)

    await act(async () => {
      await result.current.updateFilter(createdId, { name: 'Renamed' })
    })
    expect(result.current.savedFilters.find((filter) => filter.id === createdId)?.name).toBe('Renamed')

    await act(async () => {
      await result.current.deleteFilter(createdId)
    })
    expect(result.current.savedFilters.find((filter) => filter.id === createdId)).toBeUndefined()
  })

  it('keeps every filter, however many are chosen, and finds them again', async () => {
    const filters: FilterState = {
      searchTerm: 'vip',
      stageIds: Array.from({ length: 12 }, (_, index) => `00000000-0000-0000-0000-0000000000${10 + index}`),
      ownerIds: ['u1', 'u2'],
      statuses: ['Open', 'Won'],
      companies: ['Acme'],
      dateRange: { from: '2024-01-01', to: '2024-01-31' },
      valueRange: { min: 0, max: 500 },
      probabilityRange: { min: 20 },
    }
    // The API stores the criteria as they are, and gives the days back with a time
    mockedPost.mockImplementationOnce(async (_url, body) => {
      const sent = body as { description: string; searchCriteria: Record<string, unknown> }
      return {
        data: savedFilterPayload({
          description: sent.description,
          searchCriteria: { ...sent.searchCriteria, createdFrom: '2024-01-01T00:00:00', createdTo: '2024-01-31T00:00:00' },
        }),
      }
    })
    const { result } = renderHook(() => useSavedFilters())

    await act(async () => {
      await result.current.saveFilter('All of it', filters, true)
    })

    const sent = mockedPost.mock.lastCall?.[1] as { description: string; searchCriteria: Record<string, unknown> }
    expect(sent.description.length).toBeLessThanOrEqual(500) // The API refuses more
    expect(sent.searchCriteria).toMatchObject({ companies: ['Acme'], createdFrom: '2024-01-01', createdTo: '2024-01-31', minValue: 0, maxValue: 500, minProbability: 20 })
    expect(result.current.savedFilters[0]).toMatchObject({ isFavorite: true, filters })
  })

  it('does nothing when toggling a missing filter and can clear errors', async () => {
    const { result } = renderHook(() => useSavedFilters())

    await act(async () => {
      await result.current.toggleFavorite('missing')
    })
    expect(result.current.savedFilters).toEqual([])

    act(() => {
      result.current.clearError()
    })
    expect(result.current.error).toBeNull()
  })
})

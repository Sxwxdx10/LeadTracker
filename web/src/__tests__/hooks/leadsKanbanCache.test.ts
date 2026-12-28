import React from 'react'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  useLeads,
  useLead,
  useLeadStats,
  useStages,
  useCreateLead,
  useUpdateLead as useUpdateLeadRecord,
  useDeleteLead,
  leadKeys,
} from '@/hooks/useLeads'
import {
  useKanbanBoard,
  useKanbanStages,
  useKanbanMetrics,
  useMoveLead,
  useUpdateLead as useUpdateKanbanLead,
  useCreateStage,
  useUpdateStage,
  useDeleteStage,
  useReorderStages,
  createVirtualColumns,
  transformLeadToKanbanLead,
  transformStatsToKanbanMetrics,
  formatDays,
  getLeadsForStage,
  getStageById,
  kanbanKeys,
} from '@/hooks/useKanban'
import {
  useCache,
  useCachedQuery,
  useCachedMutation,
  useCacheStats,
  cacheUtils,
} from '@/hooks/useCache'
import { leadsApi, stagesApi } from '@/lib/api'
import apiClient from '@/lib/api'
import { Lead, LeadStats, Stage } from '@/types/lead'
import { toast } from '@/lib/toast'

jest.mock('@/lib/toast', () => {
  const toastMock = { success: jest.fn(), error: jest.fn() }
  return {
    toast: toastMock,
  }
})

jest.mock('@/lib/api', () => ({
  __esModule: true,
  default: {
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
    get: jest.fn(),
  },
  leadsApi: {
    getLeads: jest.fn(),
    getLead: jest.fn(),
    createLead: jest.fn(),
    updateLead: jest.fn(),
    deleteLead: jest.fn(),
    getLeadStats: jest.fn(),
  },
  stagesApi: {
    getStages: jest.fn(),
  },
}))

const mockedLeadsApi = leadsApi as jest.Mocked<typeof leadsApi>
const mockedStagesApi = stagesApi as jest.Mocked<typeof stagesApi>
const mockedApiClient = apiClient as jest.Mocked<typeof apiClient>
const mockedToast = toast as jest.Mocked<typeof toast>

const lead: Lead = {
  id: 'lead-1',
  title: 'Deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  phoneNumber: '+15145551212',
  website: 'https://example.com',
  company: 'Acme',
  jobTitle: 'Engineer',
  estimatedValue: 1500,
  probability: 40,
  expectedCloseDate: '2024-12-01',
  notes: 'Follow up',
  source: 'Web',
  status: 'Open',
  stageId: 's1',
  organizationId: 'org',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-02T00:00:00Z',
}

const stages: Stage[] = [
  { id: 's1', name: 'New', order: 1, organizationId: 'org', color: '#111', description: 'Inbox' },
  { id: 's2', name: 'Qualified', order: 2, organizationId: 'org' },
  { id: 'won', name: 'Won', order: 3, organizationId: 'org', isWonStage: true },
  { id: 'lost', name: 'Lost', order: 4, organizationId: 'org', isLostStage: true },
]

const stats: LeadStats = {
  totalLeads: 3,
  openLeads: 1,
  qualifiedLeads: 1,
  wonLeads: 1,
  lostLeads: 0,
  totalValue: 3000,
  inProgressLeads: 0,
  wonValue: 1000,
  potentialValue: 1500,
  averageDealSize: 1000,
  conversionRate: 33,
}

const paginated = {
  data: [lead],
  totalCount: 1,
  page: 1,
  pageSize: 20,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
}

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  })
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children)
  return { Wrapper, queryClient }
}

describe('useLeads hooks', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockedLeadsApi.getLeads.mockResolvedValue(paginated)
    mockedLeadsApi.getLead.mockResolvedValue(lead)
    mockedLeadsApi.getLeadStats.mockResolvedValue(stats)
    mockedStagesApi.getStages.mockResolvedValue(stages)
    mockedLeadsApi.createLead.mockResolvedValue({ ...lead, id: 'lead-2', title: 'New' })
    mockedLeadsApi.updateLead.mockResolvedValue({ ...lead, title: 'Updated' })
    mockedLeadsApi.deleteLead.mockResolvedValue(undefined)
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('loads the lead list, a single lead, stats, and stages', async () => {
    const { Wrapper } = createWrapper()
    const list = renderHook(() => useLeads({ page: 1 }), { wrapper: Wrapper })
    const detail = renderHook(() => useLead('lead-1'), { wrapper: Wrapper })
    const leadStats = renderHook(() => useLeadStats(), { wrapper: Wrapper })
    const stageList = renderHook(() => useStages(), { wrapper: Wrapper })

    await waitFor(() => expect(list.result.current.isSuccess).toBe(true))
    await waitFor(() => expect(detail.result.current.data?.id).toBe('lead-1'))
    await waitFor(() => expect(leadStats.result.current.data?.totalLeads).toBe(3))
    await waitFor(() => expect(stageList.result.current.data).toHaveLength(4))

    expect(mockedLeadsApi.getLeads).toHaveBeenCalledWith({ page: 1 })
    expect(leadKeys.detail('lead-1')).toEqual(['leads', 'detail', 'lead-1'])
  })

  it('does not fetch a lead when the id is empty', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useLead(''), { wrapper: Wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(mockedLeadsApi.getLead).not.toHaveBeenCalled()
  })

  it('creates a lead and toasts success', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useCreateLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ title: 'New', stageId: 's1' })
    })

    expect(mockedLeadsApi.createLead).toHaveBeenCalled()
    expect(mockedToast.success).toHaveBeenCalledWith('Lead créé avec succès')
  })

  it('toasts the API message when create fails', async () => {
    mockedLeadsApi.createLead.mockRejectedValue({ response: { data: { message: 'Duplicate' } } })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useCreateLead(), { wrapper: Wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync({ title: 'New', stageId: 's1' })).rejects.toBeTruthy()
    })
    expect(mockedToast.error).toHaveBeenCalledWith('Duplicate')
  })

  it('falls back to a generic create error', async () => {
    mockedLeadsApi.createLead.mockRejectedValue({})
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useCreateLead(), { wrapper: Wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync({ title: 'New', stageId: 's1' })).rejects.toBeTruthy()
    })
    expect(mockedToast.error).toHaveBeenCalledWith('Erreur lors de la création du lead')
  })

  it('updates a lead in the detail and list caches', async () => {
    const { Wrapper, queryClient } = createWrapper()
    queryClient.setQueryData(leadKeys.list(), paginated)
    const { result } = renderHook(() => useUpdateLeadRecord(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ id: 'lead-1', data: { title: 'Updated' } })
    })

    expect(queryClient.getQueryData(leadKeys.detail('lead-1'))).toEqual({ ...lead, title: 'Updated' })
    expect(mockedToast.success).toHaveBeenCalledWith('Lead mis à jour avec succès')
  })

  it('leaves list cache unchanged when the cached list has no data array', async () => {
    const { Wrapper, queryClient } = createWrapper()
    queryClient.setQueryData(leadKeys.list(), { totalCount: 0 })
    const { result } = renderHook(() => useUpdateLeadRecord(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ id: 'lead-1', data: { title: 'Updated' } })
    })

    expect(queryClient.getQueryData(leadKeys.list())).toEqual({ totalCount: 0 })
  })

  it('toasts update failures, and leaves delete failures to the dialog', async () => {
    mockedLeadsApi.updateLead.mockRejectedValue({ response: { data: { message: 'Bad update' } } })
    mockedLeadsApi.deleteLead.mockRejectedValue({})
    const { Wrapper } = createWrapper()
    const update = renderHook(() => useUpdateLeadRecord(), { wrapper: Wrapper })
    const remove = renderHook(() => useDeleteLead(), { wrapper: Wrapper })

    await act(async () => {
      await expect(update.result.current.mutateAsync({ id: 'lead-1', data: { title: 'x' } })).rejects.toBeTruthy()
    })
    expect(mockedToast.error).toHaveBeenCalledWith('Bad update')
    mockedToast.error.mockClear()

    await act(async () => {
      await expect(remove.result.current.mutateAsync({ id: 'lead-1' })).rejects.toBeTruthy()
    })
    expect(mockedToast.error).not.toHaveBeenCalled()
  })

  it('leaves it to the dialog when the lead still has tasks to confirm', async () => {
    mockedLeadsApi.deleteLead.mockRejectedValue({ response: { status: 409, data: { message: 'Has tasks', tasks: [] } } })
    mockedToast.error.mockClear()
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useDeleteLead(), { wrapper: Wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync({ id: 'lead-1' })).rejects.toBeTruthy()
    })
    expect(mockedToast.error).not.toHaveBeenCalled()
  })

  it('deletes a lead, forgets it, and leaves the message to the dialog', async () => {
    mockedToast.success.mockClear()
    const { Wrapper, queryClient } = createWrapper()
    queryClient.setQueryData(leadKeys.detail('lead-1'), lead)
    const { result } = renderHook(() => useDeleteLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ id: 'lead-1' })
    })
    expect(queryClient.getQueryData(leadKeys.detail('lead-1'))).toBeUndefined()
    expect(mockedToast.success).not.toHaveBeenCalled()
  })
})

describe('kanban helpers', () => {
  it('builds virtual columns for open, won, and lost stages', () => {
    const leads: Lead[] = [
      lead,
      { ...lead, id: 'q1', status: 'Qualified', stageId: 's2' },
      { ...lead, id: 'w1', status: 'Won', stageId: 's1' },
      { ...lead, id: 'l1', status: 'Lost', stageId: 's1' },
      { ...lead, id: 'skip', status: 'Open', stageId: 'other' },
    ]
    const columns = createVirtualColumns(leads, stages)
    const open = columns.find((column) => column.id === 's1')
    const won = columns.find((column) => column.id === 'won')
    const lost = columns.find((column) => column.id === 'lost')

    expect(open?.leadCount).toBe(1)
    expect(won?.leadCount).toBe(1)
    expect(lost?.leadCount).toBe(1)
    expect(won?.description).toBe('Leads gagnés')
    expect(lost?.description).toBe('Leads perdus')
  })

  it('counts every lead in one column, whatever its status', () => {
    const at = (id: string, status: Lead['status'], stageId: string, estimatedValue: number): Lead => ({ ...lead, id, status, stageId, estimatedValue, probability: 50 })
    const leads = [at('open', 'Open', 's1', 10), at('going', 'InProgress', 's1', 20), at('won', 'Won', 'won', 100)]
    const totals = (leads: Lead[], columnStages: Stage[]) =>
      createVirtualColumns(leads, columnStages).filter((column) => column.leadCount > 0).map((column) => [column.id, column.leadCount, column.totalValue, column.potentialValue])

    expect(totals(leads, stages)).toEqual([['s1', 2, 30, 15], ['won', 1, 100, 50]])
    // With two won stages, a sale is only counted in its own
    expect(totals(leads, [...stages, { id: 'won2', name: 'Signed', order: 9, organizationId: 'org', isWonStage: true }])).toEqual([['s1', 2, 30, 15], ['won', 1, 100, 50]])
    // Once the won stage is deleted, its sales stay visible where they went
    expect(totals([at('won', 'Won', 'unassigned', 100)], [{ id: 'unassigned', name: 'Non assigné', order: 7, organizationId: 'org' }])).toEqual([['unassigned', 1, 100, 50]])
  })

  it('transforms sparse leads and stats, and formats durations', () => {
    const {
      company: _company,
      phoneNumber: _phoneNumber,
      estimatedValue: _estimatedValue,
      probability: _probability,
      expectedCloseDate: _expectedCloseDate,
      ...sparseLead
    } = lead
    const sparse = transformLeadToKanbanLead({
      ...sparseLead,
      email: '',
      stage: { id: 's1', name: 'New', order: 1, organizationId: 'org' },
    })
    expect(sparse.company).toBe('')
    expect(sparse.estimatedValue).toBe(0)
    expect(sparse.stage?.name).toBe('New')

    const metrics = transformStatsToKanbanMetrics({
      totalLeads: 1,
      openLeads: 1,
      qualifiedLeads: 0,
      wonLeads: 0,
      inProgressLeads: 0,
      lostLeads: 0,
      totalValue: 100,
      wonValue: 0,
      potentialValue: 50,
      averageDealSize: 100,
      conversionRate: 0,
    })
    expect(metrics.lostLeads).toBe(0)
    expect(formatDays(0.2)).toBe('< 1 jour')
    expect(formatDays(1)).toBe('1 jour')
    expect(getLeadsForStage([], 's1')).toEqual([])
    expect(getStageById([], 's1')).toBeUndefined()
  })
})

describe('kanban query and mutation hooks', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockedLeadsApi.getLeads.mockResolvedValue(paginated)
    mockedLeadsApi.getLead.mockResolvedValue(lead)
    mockedLeadsApi.getLeadStats.mockResolvedValue(stats)
    mockedStagesApi.getStages.mockResolvedValue(stages)
    mockedLeadsApi.updateLead.mockResolvedValue({ ...lead, stageId: 's2' })
    mockedApiClient.post.mockResolvedValue({ data: { id: 's9', name: 'Proposal' } })
    mockedApiClient.put.mockResolvedValue({ data: { id: 's1', name: 'Renamed' } })
    mockedApiClient.delete.mockResolvedValue({ data: undefined })
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    jest.spyOn(console, 'log').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('loads the board, stages, and metrics', async () => {
    const { Wrapper } = createWrapper()
    const board = renderHook(() => useKanbanBoard(), { wrapper: Wrapper })
    const stageQuery = renderHook(() => useKanbanStages(), { wrapper: Wrapper })
    const metrics = renderHook(() => useKanbanMetrics(), { wrapper: Wrapper })

    await waitFor(() => expect(board.result.current.data?.leads).toHaveLength(1))
    await waitFor(() => expect(stageQuery.result.current.data?.length).toBeGreaterThan(0))
    await waitFor(() => expect(metrics.result.current.data?.totalLeads).toBe(3))
    expect(kanbanKeys.board()).toEqual(['kanban', 'board'])
  })

  it('moves a lead onto a won stage', async () => {
    mockedLeadsApi.updateLead.mockResolvedValue({ ...lead, status: 'Won', stageId: 'won' })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ leadId: 'lead-1', toStageId: 'won', newPosition: 0 })
    })

    expect(mockedLeadsApi.updateLead).toHaveBeenCalledWith(
      'lead-1',
      expect.objectContaining({ status: 'Won', stageId: 'won' })
    )
  })

  it('moves a lead onto a lost stage', async () => {
    mockedLeadsApi.updateLead.mockResolvedValue({ ...lead, status: 'Lost', stageId: 'lost' })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ leadId: 'lead-1', toStageId: 'lost', newPosition: 0 })
    })

    expect(mockedLeadsApi.updateLead).toHaveBeenCalledWith(
      'lead-1',
      expect.objectContaining({ status: 'Lost', stageId: 'lost' })
    )
  })

  it('reopens a won lead when moving it back to a normal stage', async () => {
    mockedLeadsApi.getLead.mockResolvedValue({ ...lead, status: 'Won', stageId: 'won' })
    mockedLeadsApi.updateLead.mockResolvedValue({ ...lead, status: 'Open', stageId: 's2' })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ leadId: 'lead-1', toStageId: 's2', newPosition: 0 })
    })

    expect(mockedLeadsApi.updateLead).toHaveBeenCalledWith(
      'lead-1',
      expect.objectContaining({ status: 'Open', stageId: 's2' })
    )
  })

  it('leaves a won lead in its own stage when it is dropped there', async () => {
    mockedLeadsApi.getLead.mockResolvedValue({ ...lead, status: 'Won', stageId: 's2' })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ leadId: 'lead-1', toStageId: 's2', newPosition: 0 })
    })

    // This call keeps the stage asked for, while saving the lead as open would send it to "Nouveau"
    expect(mockedApiClient.post).toHaveBeenCalledWith('/api/kanban/leads/move', { leadId: 'lead-1', toStageId: 's2' })
    expect(mockedLeadsApi.updateLead).not.toHaveBeenCalled()
  })

  it('preserves Qualified status when moving between open stages', async () => {
    mockedLeadsApi.getLead.mockResolvedValue({ ...lead, status: 'Qualified' })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ leadId: 'lead-1', toStageId: 's2', newPosition: 0 })
    })

    expect(mockedLeadsApi.updateLead).toHaveBeenCalledWith(
      'lead-1',
      expect.objectContaining({ status: 'Qualified' })
    )
  })

  it('rejects an unknown target stage and toasts the move error', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await expect(
        result.current.mutateAsync({ leadId: 'lead-1', toStageId: 'missing', newPosition: 0 })
      ).rejects.toThrow('Invalid stage ID: missing')
    })
    expect(mockedToast.error).toHaveBeenCalledWith('Erreur lors du déplacement du lead')
  })

  it('omits invalid optional fields and clamps probability when moving', async () => {
    mockedLeadsApi.getLead.mockResolvedValue({
      ...lead,
      title: '',
      email: 'not-an-email',
      phoneNumber: '123',
      website: 'not-a-url',
      probability: 140,
      firstName: '',
      lastName: '',
    })
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ leadId: 'lead-1', toStageId: 's2', newPosition: 0 })
    })

    const payload = mockedLeadsApi.updateLead.mock.calls[0]?.[1]
    expect(payload?.title).toBe('Untitled Lead')
    expect(payload?.email).toBeUndefined()
    expect(payload?.phoneNumber).toBeUndefined()
    expect(payload?.website).toBeUndefined()
    expect(payload?.probability).toBe(100)
  })

  it('still refreshes kanban queries when the follow-up lead fetch fails', async () => {
    mockedLeadsApi.getLead
      .mockResolvedValueOnce(lead)
      .mockRejectedValueOnce(new Error('gone'))
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useMoveLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ leadId: 'lead-1', toStageId: 's2', newPosition: 0 })
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('updates a kanban lead with only the provided fields', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useUpdateKanbanLead(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        leadId: 'lead-1',
        title: 'Renamed',
        estimatedValue: 9,
        probability: 12,
        expectedCloseDate: '2025-01-01',
      })
    })

    expect(mockedLeadsApi.updateLead).toHaveBeenCalledWith('lead-1', {
      title: 'Renamed',
      estimatedValue: 9,
      probability: 12,
      expectedCloseDate: '2025-01-01',
    })
  })

  it('creates, updates, deletes, and reorders stages', async () => {
    const { Wrapper } = createWrapper()
    const create = renderHook(() => useCreateStage(), { wrapper: Wrapper })
    const update = renderHook(() => useUpdateStage(), { wrapper: Wrapper })
    const remove = renderHook(() => useDeleteStage(), { wrapper: Wrapper })
    const reorder = renderHook(() => useReorderStages(), { wrapper: Wrapper })

    await act(async () => {
      await create.result.current.mutateAsync({
        name: 'Proposal',
        color: '#000',
        isWonStage: false,
        isLostStage: false,
      })
      await update.result.current.mutateAsync({
        id: 's1',
        name: 'Renamed',
        color: '#000',
        isActive: true,
        isWonStage: false,
        isLostStage: false,
      })
      await remove.result.current.mutateAsync({ id: 's1' })
      await reorder.result.current.mutateAsync(['s2', 's1'])
    })

    expect(mockedApiClient.post).toHaveBeenCalledWith('/api/kanban/stages', expect.any(Object))
    expect(mockedApiClient.put).toHaveBeenCalledWith('/api/kanban/stages', expect.any(Object))
    expect(mockedApiClient.delete).toHaveBeenCalledWith('/api/kanban/stages/s1')

    const confirmation = { confirmedLeadIds: ['lead-1'], confirmedTwice: true }
    await act(async () => {
      await remove.result.current.mutateAsync({ id: 's2', confirmation })
    })
    expect(mockedApiClient.delete).toHaveBeenLastCalledWith('/api/kanban/stages/s2', { data: confirmation })
    expect(mockedApiClient.post).toHaveBeenCalledWith('/api/kanban/stages/reorder', { stageIds: ['s2', 's1'] })
  })

  it('logs mutation errors for stage and lead updates', async () => {
    mockedLeadsApi.updateLead.mockRejectedValue(new Error('update failed'))
    mockedApiClient.post.mockRejectedValue(new Error('create failed'))
    mockedApiClient.put.mockRejectedValue(new Error('stage update failed'))
    mockedApiClient.delete.mockRejectedValue(new Error('delete failed'))
    const { Wrapper } = createWrapper()
    const updateLead = renderHook(() => useUpdateKanbanLead(), { wrapper: Wrapper })
    const create = renderHook(() => useCreateStage(), { wrapper: Wrapper })
    const update = renderHook(() => useUpdateStage(), { wrapper: Wrapper })
    const remove = renderHook(() => useDeleteStage(), { wrapper: Wrapper })
    const reorder = renderHook(() => useReorderStages(), { wrapper: Wrapper })

    await act(async () => {
      await expect(updateLead.result.current.mutateAsync({ leadId: 'lead-1', title: 'x' })).rejects.toBeTruthy()
      await expect(
        create.result.current.mutateAsync({ name: 'x', color: '#000', isWonStage: false, isLostStage: false })
      ).rejects.toBeTruthy()
      await expect(
        update.result.current.mutateAsync({
          id: 's1',
          name: 'x',
          color: '#000',
          isActive: true,
          isWonStage: false,
          isLostStage: false,
        })
      ).rejects.toBeTruthy()
      await expect(remove.result.current.mutateAsync({ id: 's1' })).rejects.toBeTruthy()
      mockedApiClient.post.mockRejectedValue(new Error('reorder failed'))
      await expect(reorder.result.current.mutateAsync(['s1'])).rejects.toBeTruthy()
    })
  })
})

describe('useCache hooks', () => {
  beforeEach(() => {
    cacheUtils.clear()
    localStorage.clear()
  })

  afterEach(() => {
    cacheUtils.clear()
  })

  it('fetches, caches, refreshes, mutates, and invalidates', async () => {
    const fetcher = jest.fn().mockResolvedValue({ value: 1 })
    const options = { ttl: 60_000, tags: ['leads'], dependencies: ['org'] }
    const { result } = renderHook(() => useCache('cache-key', fetcher, options))

    await waitFor(() => expect(result.current.data).toEqual({ value: 1 }))
    expect(fetcher).toHaveBeenCalledTimes(1)

    const cached = renderHook(() => useCache('cache-key', fetcher, options))
    await waitFor(() => expect(cached.result.current.data).toEqual({ value: 1 }))
    expect(fetcher).toHaveBeenCalledTimes(1)

    fetcher.mockResolvedValueOnce({ value: 2 })
    await act(async () => {
      await result.current.refresh()
    })
    await waitFor(() => expect(result.current.data).toEqual({ value: 2 }))

    act(() => {
      result.current.mutate({ value: 3 })
    })
    await waitFor(() => expect(result.current.data).toEqual({ value: 3 }))

    act(() => {
      result.current.invalidate()
    })
    await waitFor(() => expect(result.current.data).toBeNull())
  })

  it('does nothing when no fetcher is provided', async () => {
    const { result } = renderHook(() => useCache('no-fetcher'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toBeNull()
  })

  it('keeps stale cached data when a forced refresh fails', async () => {
    cacheUtils.set('stale-key', { value: 'cached' })
    const fetcher = jest.fn().mockRejectedValue(new Error('offline'))
    const options = { forceRefresh: true }
    const { result } = renderHook(() => useCache('stale-key', fetcher, options))

    await waitFor(() => expect(result.current.error?.message).toBe('offline'))
    expect(result.current.data).toEqual({ value: 'cached' })
    expect(result.current.isStale).toBe(true)
  })

  it('wraps unknown thrown values as Error', async () => {
    const fetcher = jest.fn().mockRejectedValue('nope')
    const options = { forceRefresh: true }
    const { result } = renderHook(() => useCachedQuery('unknown-error', fetcher, options))
    await waitFor(() => expect(result.current.error?.message).toBe('Unknown error'))
  })

  it('invalidates related cache entries after a mutation', async () => {
    cacheUtils.set('mut-key', { ok: true }, { tags: ['t1'], dependencies: ['d1'] })
    cacheUtils.set('tag-key', { ok: true }, { tags: ['t1'] })
    cacheUtils.set('dep-key', { ok: true }, { dependencies: ['d1'] })

    const mutationFn = jest.fn().mockResolvedValue({ saved: true })
    const mutationOptions = {
      invalidateKeys: ['mut-key'],
      invalidateTags: ['t1'],
      invalidateDependencies: ['d1'],
    }
    const { result } = renderHook(() => useCachedMutation(mutationFn, mutationOptions))

    await act(async () => {
      await result.current.mutate({ id: 1 })
    })

    expect(cacheUtils.get('mut-key')).toBeNull()
    expect(cacheUtils.get('tag-key')).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it('records mutation errors and rethrows them', async () => {
    const mutationFn = jest.fn().mockRejectedValue('bad')
    const { result } = renderHook(() => useCachedMutation(mutationFn))

    await act(async () => {
      await expect(result.current.mutate({})).rejects.toThrow('Unknown error')
    })
    expect(result.current.error?.message).toBe('Unknown error')
  })

  it('tracks cache stats and can clear the cache', async () => {
    cacheUtils.set('stats-key', { n: 1 })
    cacheUtils.get('stats-key')
    cacheUtils.get('missing')
    const { result } = renderHook(() => useCacheStats())

    await waitFor(() => expect(result.current.stats.size).toBeGreaterThan(0))
    expect(result.current.stats.hits).toBeGreaterThan(0)
    expect(cacheUtils.invalidate('missing')).toBe(false)
    expect(cacheUtils.invalidateByTag('none')).toBe(0)
    expect(cacheUtils.invalidateByDependency('none')).toBe(0)

    act(() => {
      result.current.clearCache()
    })
    expect(result.current.stats.size).toBe(0)
    expect(cacheUtils.getStats().size).toBe(0)
  })
})

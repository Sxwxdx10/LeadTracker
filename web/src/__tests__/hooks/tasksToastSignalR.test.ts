import React from 'react'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useTasks, useTasksByLead } from '@/hooks/useTasks'
import { useToast, useAsyncToast, useToastState } from '@/hooks/useToast'
import { ToastProvider } from '@/components/ui/toast'
import { useSignalR } from '@/hooks/useSignalR'
import { tasksApi } from '@/lib/tasksApi'
import { Task, PaginatedTasksResponse } from '@/types/task'
import { kanbanKeys } from '@/hooks/useKanban'
import { KanbanLead, KanbanColumn, KanbanMetrics } from '@/types/kanban'
import { toast } from '@/lib/toast'
import { HubConnectionBuilder } from '@microsoft/signalr'

const mockUseAuth = jest.fn()

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))

jest.mock('@/lib/tasksApi', () => ({
  tasksApi: {
    getTasks: jest.fn(),
    getTasksByLead: jest.fn(),
    createTask: jest.fn(),
    updateTask: jest.fn(),
    deleteTask: jest.fn(),
    completeTask: jest.fn(),
  },
}))

jest.mock('@/lib/auth', () => ({
  tokenUtils: {
    getAccessToken: jest.fn(() => 'token-1'),
  },
}))

jest.mock('@/lib/toast', () => ({
  ...jest.requireActual('@/lib/toast'),
  toast: { success: jest.fn(), error: jest.fn() },
}))

type HubHandler = (...args: unknown[]) => void

const hubHandlers: Record<string, HubHandler> = {}
const mockConnection = {
  on: jest.fn((event: string, handler: HubHandler) => {
    hubHandlers[event] = handler
  }),
  onreconnecting: jest.fn(),
  onreconnected: jest.fn(),
  onclose: jest.fn(),
  start: jest.fn(),
  invoke: jest.fn(),
  stop: jest.fn(),
  state: 'Connected',
}

const mockBuilder = {
  withUrl: jest.fn(),
  withAutomaticReconnect: jest.fn(),
  configureLogging: jest.fn(),
  build: jest.fn(() => mockConnection),
}

jest.mock('@microsoft/signalr', () => ({
  HubConnectionBuilder: jest.fn(() => mockBuilder),
  LogLevel: { Debug: 1, Information: 2, Warning: 3, Error: 4 },
}))

const mockedTasksApi = tasksApi as jest.Mocked<typeof tasksApi>
const mockedToast = toast as jest.Mocked<typeof toast>

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1',
  title: 'Call Ada',
  type: 'Call',
  status: 'Pending',
  dueDate: '2099-01-01T00:00:00Z',
  priority: 'High',
  assignedUserId: 'u1',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  hasReminder: false,
  reminderSent: false,
  isRecurring: false,
  isOverdue: false,
  isCompleted: false,
  isToday: false,
  ...overrides,
})

const pageResponse = (tasks: Task[], extras: Partial<PaginatedTasksResponse> = {}): PaginatedTasksResponse => ({
  data: tasks,
  totalCount: tasks.length,
  page: 1,
  pageSize: 100,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  ...extras,
})

const toastWrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(ToastProvider, null, children)

describe('useTasks', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUseAuth.mockReturnValue({ user: { id: 'u1' } })
    mockedTasksApi.getTasks.mockResolvedValue(pageResponse([makeTask()]))
    mockedTasksApi.createTask.mockResolvedValue(makeTask({ id: 'task-2', title: 'New' }))
    mockedTasksApi.updateTask.mockResolvedValue(makeTask({ title: 'Updated' }))
    mockedTasksApi.deleteTask.mockResolvedValue(undefined)
    mockedTasksApi.completeTask.mockResolvedValue(makeTask({ status: 'Completed', isCompleted: true }))
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('loads tasks and computes pending, overdue, today, and completed stats', async () => {
    jest.useFakeTimers()
    // Freeze at local noon so the 18:00 fixture is later today on every wall clock.
    jest.setSystemTime(new Date(2026, 5, 15, 12, 0, 0))

    try {
      const now = new Date()
      const todayDue = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18, 0, 0).toISOString()
      const overdueDue = new Date(now.getTime() - 86_400_000).toISOString()
      const futureDue = new Date(now.getTime() + 7 * 86_400_000).toISOString()

      mockedTasksApi.getTasks.mockResolvedValue(
        pageResponse([
          makeTask({ id: 'c', status: 'Completed', dueDate: futureDue }),
          makeTask({ id: 't', status: 'Pending', dueDate: todayDue }),
          makeTask({ id: 'o', status: 'Pending', dueDate: overdueDue }),
          makeTask({ id: 'f', status: 'Pending', dueDate: futureDue }),
        ])
      )

      const { result } = renderHook(() => useTasks())
      await waitFor(() => expect(result.current.tasks).toHaveLength(4))
      expect(result.current.stats).toEqual({
        total: 4,
        completed: 1,
        inProgress: 1,
        overdue: 1,
        today: 1,
      })
    } finally {
      jest.useRealTimers()
    }
  })

  it('aggregates every page of tasks', async () => {
    mockedTasksApi.getTasks
      .mockResolvedValueOnce(pageResponse([makeTask({ id: 'p1' })], { hasNextPage: true, page: 1, totalPages: 2, totalCount: 2 }))
      .mockResolvedValueOnce(pageResponse([makeTask({ id: 'p2' })], { hasNextPage: false, page: 2, totalPages: 2, totalCount: 2 }))

    const { result } = renderHook(() => useTasks())
    await waitFor(() => expect(result.current.tasks.map((task) => task.id)).toEqual(['p1', 'p2']))
    expect(mockedTasksApi.getTasks).toHaveBeenCalledTimes(2)
  })

  it('does not auto-load when autoLoad is false or the user is missing', async () => {
    mockUseAuth.mockReturnValue({ user: null })
    const missingUser = renderHook(() => useTasks())
    expect(mockedTasksApi.getTasks).not.toHaveBeenCalled()
    missingUser.unmount()

    mockUseAuth.mockReturnValue({ user: { id: 'u1' } })
    renderHook(() => useTasks({ autoLoad: false }))
    expect(mockedTasksApi.getTasks).not.toHaveBeenCalled()
  })

  it('caps page size and records fetch errors', async () => {
    mockedTasksApi.getTasks.mockRejectedValue({ response: { data: { message: 'Tasks down' } } })
    const { result } = renderHook(() => useTasks({ autoLoad: false }))

    await act(async () => {
      await result.current.fetchTasks({ pageSize: 5000 })
    })

    expect(mockedTasksApi.getTasks).toHaveBeenCalledWith(expect.objectContaining({ pageSize: 1000 }))
    expect(result.current.error).toBe('Tasks down')
  })

  it('says it in words when the API gives no reason', async () => {
    mockedTasksApi.getTasks.mockRejectedValue(new Error('network'))
    const { result } = renderHook(() => useTasks({ autoLoad: false }))
    await act(async () => {
      await result.current.fetchTasks()
    })
    expect(result.current.error).toBe('Échec du chargement des tâches')
  })

  it('creates, updates, completes, deletes, and refreshes tasks', async () => {
    const { result } = renderHook(() => useTasks())
    await waitFor(() => expect(result.current.tasks).toHaveLength(1))

    await act(async () => {
      const created = await result.current.createTask({
        title: 'New',
        type: 'Call',
        dueDate: '2099-01-01',
        assignedUserId: 'u1',
      })
      expect(created?.id).toBe('task-2')
    })

    mockedTasksApi.getTasks.mockResolvedValue(pageResponse([makeTask(), makeTask({ id: 'task-2', title: 'New' })]))
    await act(async () => {
      await result.current.refreshTasks()
    })
    await waitFor(() => expect(result.current.tasks.length).toBeGreaterThan(0))

    await act(async () => {
      const updated = await result.current.updateTask('task-1', { title: 'Updated' })
      expect(updated?.title).toBe('Updated')
    })

    await act(async () => {
      const completed = await result.current.completeTask('task-1')
      expect(completed?.status).toBe('Completed')
    })

    await act(async () => {
      const deleted = await result.current.deleteTask('task-1')
      expect(deleted).toBe(true)
    })
  })

  it('returns null or false when task mutations fail', async () => {
    mockedTasksApi.createTask.mockRejectedValue({ response: { data: { message: 'no create' } } })
    mockedTasksApi.updateTask.mockRejectedValue(new Error('no update'))
    mockedTasksApi.deleteTask.mockRejectedValue({})
    mockedTasksApi.completeTask.mockRejectedValue({ message: 'no complete' })

    const { result } = renderHook(() => useTasks({ autoLoad: false }))

    await act(async () => {
      expect(await result.current.createTask({ title: 'x', type: 'Call', dueDate: '2099-01-01', assignedUserId: 'u1' })).toBeNull()
    })
    expect(result.current.error).toBe('no create')

    await act(async () => {
      expect(await result.current.updateTask('task-1', { title: 'x' })).toBeNull()
    })
    expect(result.current.error).toBe('Impossible de modifier la tâche.')

    await act(async () => {
      expect(await result.current.deleteTask('task-1')).toBe(false)
    })
    expect(result.current.error).toBe('Impossible de supprimer la tâche.')

    await act(async () => {
      expect(await result.current.completeTask('task-1')).toBeNull()
    })
    expect(result.current.error).toBe('Impossible de terminer la tâche.')
  })

  it('updates page and filters', async () => {
    const { result } = renderHook(() => useTasks({ autoLoad: false, initialFilters: { status: 'Pending' } }))

    act(() => {
      result.current.setPage(3)
      result.current.setFilters({ priority: 'High' })
    })

    expect(result.current.pagination.page).toBe(1)
  })
})

describe('useTasksByLead', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockedTasksApi.getTasksByLead.mockResolvedValue([makeTask({ leadId: 'lead-1' })])
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('loads tasks for a lead and can refresh them', async () => {
    const { result } = renderHook(() => useTasksByLead('lead-1'))
    await waitFor(() => expect(result.current.tasks).toHaveLength(1))

    mockedTasksApi.getTasksByLead.mockResolvedValue([])
    await act(async () => {
      await result.current.refreshTasks()
    })
    expect(result.current.tasks).toEqual([])
  })

  it('skips fetching when leadId is empty', async () => {
    const { result } = renderHook(() => useTasksByLead(''))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(mockedTasksApi.getTasksByLead).not.toHaveBeenCalled()
  })

  it('records an error when lead tasks fail to load', async () => {
    mockedTasksApi.getTasksByLead.mockRejectedValue({ response: { data: { message: 'Lead tasks down' } } })
    const { result } = renderHook(() => useTasksByLead('lead-1'))
    await waitFor(() => expect(result.current.error).toBe('Lead tasks down'))
  })
})

describe('useToast helpers', () => {
  it('adds typed toasts and can dismiss them', () => {
    const { result } = renderHook(() => useToast(), { wrapper: toastWrapper })

    let successId = ''
    act(() => {
      successId = result.current.success('Saved', 'All good')
      result.current.error('Failed')
      result.current.warning('Careful', 'Irreversible', { duration: 1000 })
      result.current.info('FYI')
      result.current.custom('info', 'Custom', 'Details')
      result.current.setPosition('bottom-left')
    })

    expect(successId).toBeTruthy()
    expect(result.current.position).toBe('bottom-left')

    act(() => {
      result.current.dismiss(successId)
      result.current.dismissAll()
    })
  })

  it('resolves async promises with loading, success, and error toasts', async () => {
    const { result } = renderHook(() => useAsyncToast(), { wrapper: toastWrapper })

    await act(async () => {
      const value = await result.current.promise(() => Promise.resolve(7), {
        loading: 'Working',
        success: (data) => `Got ${data}`,
        duration: 1000,
      })
      expect(value).toBe(7)
    })

    await act(async () => {
      await expect(
        result.current.promise(Promise.reject(new Error('fail')), {
          loading: 'Working',
          error: (error: Error) => error.message,
        })
      ).rejects.toThrow('fail')
    })

    await act(async () => {
      const value = await result.current.promise(Promise.resolve('ok'), {
        success: 'Done',
        error: 'Nope',
      })
      expect(value).toBe('ok')
    })
  })

  it('submits form actions with default and custom messages', async () => {
    const { result } = renderHook(() => useToastState(), { wrapper: toastWrapper })

    await act(async () => {
      const value = await result.current.handleSubmit(async () => 'created')
      expect(value).toBe('created')
    })

    await act(async () => {
      const value = await result.current.handleSubmit(async () => 3, {
        successMessage: (data) => `Saved ${data}`,
      })
      expect(value).toBe(3)
    })

    await act(async () => {
      await expect(
        result.current.handleSubmit(async () => {
          throw new Error('bad')
        }, { errorMessage: (error: Error) => error.message })
      ).rejects.toThrow('bad')
    })
  })
})

describe('useSignalR', () => {
  const createWrapper = () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const Wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children)
    return { Wrapper, queryClient }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    Object.keys(hubHandlers).forEach((key) => {
      delete hubHandlers[key]
    })
    mockBuilder.withUrl.mockReturnValue(mockBuilder)
    mockBuilder.withAutomaticReconnect.mockReturnValue(mockBuilder)
    mockBuilder.configureLogging.mockReturnValue(mockBuilder)
    mockBuilder.build.mockReturnValue(mockConnection)
    mockConnection.start.mockResolvedValue(undefined)
    mockConnection.invoke.mockResolvedValue(undefined)
    mockConnection.stop.mockResolvedValue(undefined)
    mockConnection.state = 'Connected'
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      organization: { id: 'org-1' },
    })
    jest.spyOn(console, 'log').mockImplementation(() => undefined)
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('does not connect when the user is unauthenticated', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, organization: { id: 'org-1' } })
    const { Wrapper } = createWrapper()
    renderHook(() => useSignalR(), { wrapper: Wrapper })
    expect(HubConnectionBuilder).not.toHaveBeenCalled()
  })

  it('does not connect without an organization id', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true, organization: null })
    const { Wrapper } = createWrapper()
    renderHook(() => useSignalR(), { wrapper: Wrapper })
    expect(HubConnectionBuilder).not.toHaveBeenCalled()
  })

  it('stops a connection that is still starting when the page closes', () => {
    mockConnection.start.mockReturnValue(new Promise(() => undefined))
    const { Wrapper } = createWrapper()
    const { unmount } = renderHook(() => useSignalR(), { wrapper: Wrapper })
    expect(mockConnection.start).toHaveBeenCalled()

    unmount()
    expect(mockConnection.stop).toHaveBeenCalled()
  })

  it('logs connection errors, except the ones caused by leaving the page', () => {
    mockConnection.start.mockReturnValue(new Promise(() => undefined))
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    jest.spyOn(console, 'info').mockImplementation(() => undefined)
    const { Wrapper } = createWrapper()
    const { unmount } = renderHook(() => useSignalR(), { wrapper: Wrapper })
    const logger = mockBuilder.configureLogging.mock.calls[0]?.[0] as { log: (level: number, message: string) => void }

    logger.log(1, 'details')
    logger.log(2, 'connected')
    logger.log(3, 'slow')
    logger.log(4, 'hub down')
    expect(console.info).toHaveBeenCalledTimes(1)
    expect(console.warn).toHaveBeenCalledWith('[SignalR] slow')
    expect(console.error).toHaveBeenCalledWith('[SignalR] hub down')

    unmount()
    logger.log(4, 'The connection was stopped during negotiation.')
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('connects, joins the tenant room, and handles hub events', async () => {
    const { Wrapper, queryClient } = createWrapper()
    const existingLead: KanbanLead = {
      id: 'lead-1',
      title: 'Old',
      probability: 10,
      status: 'Open',
      stageId: 's1',
      taskCount: 0,
      completedTaskCount: 0,
      createdAt: '2024-01-01',
      stageEnteredAt: '2024-01-01',
      isOverdue: false,
    }
    queryClient.setQueryData(kanbanKeys.board(), { leads: [existingLead], columns: [], metrics: {} })

    const { result, unmount } = renderHook(() => useSignalR(), { wrapper: Wrapper })

    await waitFor(() => expect(mockConnection.start).toHaveBeenCalled())
    expect(mockConnection.invoke).toHaveBeenCalledWith('JoinKanbanRoom', 'org-1')
    expect(mockBuilder.withUrl).toHaveBeenCalled()
    const urlArgs = mockBuilder.withUrl.mock.calls[0]
    const tokenFactory = urlArgs?.[1]?.accessTokenFactory as (() => string) | undefined
    expect(tokenFactory?.()).toBe('token-1')

    const moved: KanbanLead = { ...existingLead, title: 'Moved', status: 'Qualified' }
    act(() => {
      hubHandlers.LeadMoved?.(moved)
      hubHandlers.LeadUpdated?.({ ...moved, title: 'Updated' })
    })
    expect(mockedToast.success).toHaveBeenCalled()
    const board = queryClient.getQueryData<{ leads: KanbanLead[] }>(kanbanKeys.board())
    expect(board?.leads[0]?.title).toBe('Updated')

    const stage: KanbanColumn = {
      id: 's9',
      name: 'Proposal',
      color: '#000',
      order: 2,
      isActive: true,
      isWonStage: false,
      isLostStage: false,
      leadCount: 0,
      totalValue: 0,
      potentialValue: 0,
      averageTimeInStageDays: 0,
    }
    const metrics: KanbanMetrics = {
      totalLeads: 1,
      openLeads: 1,
      qualifiedLeads: 0,
      inProgressLeads: 0,
      wonLeads: 0,
      lostLeads: 0,
      totalValue: 0,
      wonValue: 0,
      potentialValue: 0,
      overallConversionRate: 0,
      averageDealSize: 0,
    }

    act(() => {
      hubHandlers.StageCreated?.(stage)
      hubHandlers.StageUpdated?.(stage)
      hubHandlers.StageDeleted?.('s9')
      hubHandlers.StagesReordered?.([stage])
      hubHandlers.MetricsUpdated?.(metrics)
    })

    expect(queryClient.getQueryData(kanbanKeys.stages())).toEqual([stage])
    expect(queryClient.getQueryData(kanbanKeys.metrics())).toEqual(metrics)

    unmount()
    expect(mockConnection.stop).toHaveBeenCalled()
    expect(result.current.connection === null || result.current.connection?.stop === mockConnection.stop).toBe(true)
  })

  it('leaves board cache unchanged when LeadMoved fires with empty cache', async () => {
    const { Wrapper, queryClient } = createWrapper()
    renderHook(() => useSignalR(), { wrapper: Wrapper })
    await waitFor(() => expect(hubHandlers.LeadMoved).toBeDefined())

    act(() => {
      hubHandlers.LeadMoved?.({
        id: 'lead-1',
        title: 'Moved',
        probability: 1,
        status: 'Open',
        stageId: 's1',
        taskCount: 0,
        completedTaskCount: 0,
        createdAt: '2024-01-01',
        stageEnteredAt: '2024-01-01',
        isOverdue: false,
      })
      hubHandlers.LeadUpdated?.({
        id: 'lead-1',
        title: 'Updated',
        probability: 1,
        status: 'Open',
        stageId: 's1',
        taskCount: 0,
        completedTaskCount: 0,
        createdAt: '2024-01-01',
        stageEnteredAt: '2024-01-01',
        isOverdue: false,
      })
    })

    expect(queryClient.getQueryData(kanbanKeys.board())).toBeUndefined()
  })

  it('loads the leads and the stages again, once, after a burst of changes by others', async () => {
    const { Wrapper, queryClient } = createWrapper()
    const { unmount } = renderHook(() => useSignalR(), { wrapper: Wrapper })
    await waitFor(() => expect(mockConnection.start).toHaveBeenCalled())
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries')

    jest.useFakeTimers()
    try {
      hubHandlers.BoardChanged?.()
      hubHandlers.BoardChanged?.()
      expect(invalidate).not.toHaveBeenCalled()
      jest.advanceTimersByTime(300)
      expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([['leads'], ['stages'], ['kanban']])

      act(() => mockConnection.onreconnected.mock.calls[0]?.[0]())
      jest.advanceTimersByTime(300)
      expect(invalidate).toHaveBeenCalledTimes(6)

      hubHandlers.BoardChanged?.()
      unmount()
      jest.advanceTimersByTime(300)
      expect(invalidate).toHaveBeenCalledTimes(6)
    } finally {
      jest.useRealTimers()
    }
  })

  it('follows the state of the connection', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useSignalR(), { wrapper: Wrapper })
    expect(result.current.isConnected).toBe(false)
    await waitFor(() => expect(result.current.isConnected).toBe(true))

    act(() => mockConnection.onreconnecting.mock.calls[0]?.[0]())
    expect(result.current.isConnected).toBe(false)
    act(() => mockConnection.onreconnected.mock.calls[0]?.[0]())
    expect(result.current.isConnected).toBe(true)
    act(() => mockConnection.onclose.mock.calls[0]?.[0]())
    expect(result.current.isConnected).toBe(false)
  })

  it('toasts when the hub connection fails', async () => {
    mockConnection.start.mockRejectedValue(new Error('hub down'))
    const { Wrapper } = createWrapper()
    renderHook(() => useSignalR(), { wrapper: Wrapper })

    await waitFor(() => expect(mockedToast.error).toHaveBeenCalledWith('Erreur de connexion temps réel'))
  })

  it('uses an empty access token when none is stored', async () => {
    const auth = jest.requireMock('@/lib/auth') as { tokenUtils: { getAccessToken: jest.Mock } }
    auth.tokenUtils.getAccessToken.mockReturnValue(null)
    const { Wrapper } = createWrapper()
    renderHook(() => useSignalR(), { wrapper: Wrapper })
    await waitFor(() => expect(mockBuilder.withUrl).toHaveBeenCalled())
    const tokenFactory = mockBuilder.withUrl.mock.calls[0]?.[1]?.accessTokenFactory as (() => string) | undefined
    expect(tokenFactory?.()).toBe('')
  })
})

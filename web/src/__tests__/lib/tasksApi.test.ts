import axios from 'axios'
import { tokenUtils } from '@/lib/auth'
import { tasksApi } from '@/lib/tasksApi'
import { mockOrganization, mockUser } from '@/__tests__/mocks/handlers'
import type { Comment, CreateTaskDto, Task } from '@/types/task'

type MockAxiosInstance = {
  get: jest.Mock
  post: jest.Mock
  put: jest.Mock
  delete: jest.Mock
  interceptors: {
    request: { use: jest.Mock; eject: jest.Mock }
    response: { use: jest.Mock; eject: jest.Mock }
  }
}

jest.mock('axios', () => {
  const instance: MockAxiosInstance = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
    interceptors: {
      request: { use: jest.fn(), eject: jest.fn() },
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
const createdClient = mockedAxios.create.mock.results[0]?.value as MockAxiosInstance | undefined
if (!createdClient) {
  throw new Error('axios.create mock did not return a tasks client')
}
const mockAxiosInstance = createdClient

const requestInterceptor = mockAxiosInstance.interceptors.request.use.mock.calls[0]?.[0] as
  | ((config: { headers: Record<string, string> }) => { headers: Record<string, string> })
  | undefined
const requestErrorInterceptor = mockAxiosInstance.interceptors.request.use.mock.calls[0]?.[1] as
  | ((error: Error) => Promise<never>)
  | undefined

const task: Task = {
  id: 'task-1',
  title: 'Follow up',
  type: 'Call',
  status: 'Pending',
  dueDate: '2024-12-31T00:00:00Z',
  priority: 'High',
  assignedUserId: '1',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  hasReminder: false,
  reminderSent: false,
  isRecurring: false,
  isOverdue: false,
  isCompleted: false,
  isToday: false,
}

const comment: Comment = {
  id: 'c-1',
  content: 'Called the lead',
  leadId: 'lead-1',
  userId: '1',
  userName: 'Test User',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  replies: [],
}

describe('tasksApi', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    tokenUtils.clearTokens()
    localStorage.clear()
  })

  it('adds auth and organization headers in the request interceptor', () => {
    if (!requestInterceptor) {
      throw new Error('request interceptor was not registered')
    }

    tokenUtils.saveTokens({
      accessToken: 'task-token',
      refreshToken: 'refresh-token',
      expiresAt: '2099-12-31T23:59:59Z',
      user: mockUser,
      organization: mockOrganization,
    })
    localStorage.setItem('organization', JSON.stringify({ id: 'org-1' }))

    const config = requestInterceptor({ headers: {} })

    expect(config.headers.Authorization).toBe('Bearer task-token')
    expect(config.headers['X-Org-Id']).toBe('org-1')
  })

  it('leaves headers unchanged when no token or organization is stored', () => {
    if (!requestInterceptor) {
      throw new Error('request interceptor was not registered')
    }

    const config = requestInterceptor({ headers: { Accept: 'application/json' } })

    expect(config.headers.Authorization).toBeUndefined()
    expect(config.headers['X-Org-Id']).toBeUndefined()
    expect(config.headers.Accept).toBe('application/json')
  })

  it('rejects interceptor errors', async () => {
    if (!requestErrorInterceptor) {
      throw new Error('request error interceptor was not registered')
    }

    await expect(requestErrorInterceptor(new Error('bad config'))).rejects.toThrow('bad config')
  })

  it('throws when stored organization JSON is invalid', () => {
    if (!requestInterceptor) {
      throw new Error('request interceptor was not registered')
    }

    localStorage.setItem('organization', '{broken')

    expect(() => requestInterceptor({ headers: {} })).toThrow(SyntaxError)
  })

  it('serializes task query parameters', async () => {
    mockAxiosInstance.get.mockResolvedValue({
      data: { data: [task], totalCount: 1, page: 2, pageSize: 10, totalPages: 1, hasNextPage: false, hasPreviousPage: true },
    })

    const result = await tasksApi.getTasks({
      page: 2,
      pageSize: 10,
      leadId: 'lead-1',
      status: 'Pending',
      priority: 'High',
      type: 'Call',
      assignedUserId: '1',
      sortBy: 'dueDate',
      sortDirection: 'asc',
    })

    expect(result.data).toEqual([task])
    const url = mockAxiosInstance.get.mock.calls[0]?.[0] as string
    expect(url).toContain('/api/tasks?')
    expect(url).toContain('pageNumber=2')
    expect(url).toContain('pageSize=10')
    expect(url).toContain('leadId=lead-1')
    expect(url).toContain('status=Pending')
    expect(url).toContain('priority=High')
    expect(url).toContain('type=Call')
    expect(url).toContain('assignedUserId=1')
    expect(url).toContain('sortBy=dueDate')
    expect(url).toContain('sortDirection=asc')
  })

  it('fetches tasks without query params', async () => {
    mockAxiosInstance.get.mockResolvedValue({
      data: { data: [], totalCount: 0, page: 1, pageSize: 20, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    })

    await tasksApi.getTasks()

    expect(mockAxiosInstance.get).toHaveBeenCalledWith('/api/tasks?')
  })

  it('loads a task, tasks by lead, and completes a task', async () => {
    mockAxiosInstance.get
      .mockResolvedValueOnce({ data: [task] })
      .mockResolvedValueOnce({ data: task })
    mockAxiosInstance.post.mockResolvedValue({ data: { ...task, status: 'Completed', isCompleted: true } })

    await expect(tasksApi.getTasksByLead('lead-1')).resolves.toEqual([task])
    await expect(tasksApi.getTask('task-1')).resolves.toEqual(task)
    await expect(tasksApi.completeTask('task-1')).resolves.toMatchObject({ status: 'Completed' })

    expect(mockAxiosInstance.get).toHaveBeenNthCalledWith(1, '/api/tasks/lead/lead-1')
    expect(mockAxiosInstance.get).toHaveBeenNthCalledWith(2, '/api/tasks/task-1')
    expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/tasks/task-1/complete')
  })

  it('creates, updates, and deletes a task', async () => {
    const payload: CreateTaskDto = {
      title: 'Follow up',
      type: 'Call',
      dueDate: '2024-12-31T00:00:00Z',
      assignedUserId: '1',
      leadId: 'lead-1',
    }
    mockAxiosInstance.post.mockResolvedValue({ data: task })
    mockAxiosInstance.get.mockResolvedValue({ data: task })
    mockAxiosInstance.put.mockResolvedValue({ data: { ...task, title: 'Updated' } })
    mockAxiosInstance.delete.mockResolvedValue({})

    await expect(tasksApi.createTask(payload)).resolves.toEqual(task)
    await expect(tasksApi.updateTask('task-1', { title: 'Updated' })).resolves.toMatchObject({
      title: 'Updated',
    })
    await tasksApi.deleteTask('task-1')

    expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/tasks', payload)
    expect(mockAxiosInstance.put).toHaveBeenCalledWith('/api/tasks/task-1', { ...task, title: 'Updated' })
    expect(mockAxiosInstance.delete).toHaveBeenCalledWith('/api/tasks/task-1')
  })

  describe('updating a task with a reminder', () => {
    const stored = {
      ...task,
      status: 'Completed',
      isRecurring: true,
      recurrencePattern: 'Weekly',
      hasReminder: true,
      reminderMinutesBefore: 60,
      reminderAt: '2024-12-30T23:00:00Z',
      reminderSent: true,
    }
    const { reminderAt, ...kept } = stored

    it.each([
      ['another due date', stored, { dueDate: '2025-01-05T00:00:00Z' }, {}],
      ['another delay', stored, { reminderMinutesBefore: 15 }, {}],
      ['a reminder turned back on', { ...stored, hasReminder: false }, { hasReminder: true }, {}],
      ['only the notes', stored, { notes: 'Edited' }, { reminderAt }],
      [
        'the same due date written another way',
        { ...stored, dueDate: '2024-12-31T00:00:00Z' },
        { dueDate: '2024-12-31T00:00:00.000Z' },
        { reminderAt },
      ],
    ])('%s: keeps the rest, and only a change of reminder has its time worked out again', async (_change, current, changes, reminder) => {
      mockAxiosInstance.get.mockResolvedValue({ data: current })
      mockAxiosInstance.put.mockResolvedValue({ data: current })

      await tasksApi.updateTask('task-1', changes)

      expect(mockAxiosInstance.put).toHaveBeenCalledWith('/api/tasks/task-1', {
        ...kept,
        dueDate: current.dueDate,
        ...changes,
        ...reminder,
      })
    })
  })

  it('loads activities and comments, then mutates comments', async () => {
    mockAxiosInstance.get
      .mockResolvedValueOnce({ data: [{ id: 'act-1' }] })
      .mockResolvedValueOnce({ data: [comment] })
    mockAxiosInstance.post.mockResolvedValue({ data: comment })
    mockAxiosInstance.put.mockResolvedValue({ data: { ...comment, content: 'Updated' } })
    mockAxiosInstance.delete.mockResolvedValue({})

    await expect(tasksApi.getActivities('lead-1')).resolves.toEqual([{ id: 'act-1' }])
    await expect(tasksApi.getComments('lead-1')).resolves.toEqual([comment])
    await expect(tasksApi.createComment({ content: 'Called the lead', leadId: 'lead-1' })).resolves.toEqual(comment)
    await expect(tasksApi.updateComment('c-1', { content: 'Updated' })).resolves.toMatchObject({
      content: 'Updated',
    })
    await tasksApi.deleteComment('c-1')

    expect(mockAxiosInstance.get).toHaveBeenNthCalledWith(1, '/api/activities/lead/lead-1')
    expect(mockAxiosInstance.get).toHaveBeenNthCalledWith(2, '/api/comments/lead/lead-1')
    expect(mockAxiosInstance.post).toHaveBeenCalledWith('/api/comments', {
      content: 'Called the lead',
      leadId: 'lead-1',
    })
    expect(mockAxiosInstance.put).toHaveBeenCalledWith('/api/comments/c-1', { content: 'Updated' })
    expect(mockAxiosInstance.delete).toHaveBeenCalledWith('/api/comments/c-1')
  })

  it('creates, completes and deletes activities', async () => {
    mockAxiosInstance.post.mockResolvedValue({ data: { id: 'act-1' } })
    mockAxiosInstance.delete.mockResolvedValue({})
    const activity = { title: 'Call Ada', type: 'Call' as const, leadId: 'lead-1' }

    await expect(tasksApi.createActivity(activity)).resolves.toEqual({ id: 'act-1' })
    await expect(tasksApi.completeActivity('act-1', { outcome: 'Signed', durationMinutes: 5 })).resolves.toEqual({ id: 'act-1' })
    await tasksApi.deleteActivity('act-1')

    expect(mockAxiosInstance.post).toHaveBeenNthCalledWith(1, '/api/activities', activity)
    expect(mockAxiosInstance.post).toHaveBeenNthCalledWith(2, '/api/activities/act-1/complete', { outcome: 'Signed', durationMinutes: 5 })
    expect(mockAxiosInstance.delete).toHaveBeenCalledWith('/api/activities/act-1')
  })

  it('downloads the content of an attachment', async () => {
    const content = new Blob(['hello'])
    mockAxiosInstance.get.mockResolvedValue({ data: content })

    await expect(tasksApi.downloadAttachment('att-1')).resolves.toBe(content)

    expect(mockAxiosInstance.get).toHaveBeenCalledWith('/api/attachments/att-1/download', { responseType: 'blob' })
  })

  it('uploads and deletes attachments', async () => {
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' })
    const attachment = {
      id: 'att-1',
      originalFileName: 'note.txt',
      fileSize: 5,
      contentType: 'text/plain',
      uploadedByUserName: 'Test User',
      createdAt: '2024-01-01T00:00:00Z',
    }
    mockAxiosInstance.get.mockResolvedValue({ data: [attachment] })
    mockAxiosInstance.post.mockResolvedValue({ data: attachment })
    mockAxiosInstance.delete.mockResolvedValue({})

    await expect(tasksApi.getAttachments('lead-1')).resolves.toEqual([attachment])
    await expect(
      tasksApi.uploadAttachment({ file, leadId: 'lead-1', description: 'Call notes' })
    ).resolves.toEqual(attachment)
    await tasksApi.deleteAttachment('att-1')

    expect(mockAxiosInstance.get).toHaveBeenCalledWith('/api/attachments/lead/lead-1')
    const formData = mockAxiosInstance.post.mock.calls[0]?.[1] as FormData
    expect(formData.get('file')).toBe(file)
    expect(formData.get('leadId')).toBe('lead-1')
    expect(formData.get('description')).toBe('Call notes')
    expect(mockAxiosInstance.post.mock.calls[0]?.[2]).toEqual({
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    expect(mockAxiosInstance.delete).toHaveBeenCalledWith('/api/attachments/att-1')
  })

  it('uploads an attachment without a description', async () => {
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' })
    mockAxiosInstance.post.mockResolvedValue({ data: { id: 'att-2' } })

    await tasksApi.uploadAttachment({ file, leadId: 'lead-1' })

    const formData = mockAxiosInstance.post.mock.calls[0]?.[1] as FormData
    expect(formData.get('description')).toBeNull()
  })
})

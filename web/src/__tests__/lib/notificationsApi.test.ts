import { notificationsApi } from '@/lib/notificationsApi'
import { tokenUtils } from '@/lib/auth'
import { mockOrganization, mockUser } from '@/__tests__/mocks/handlers'
import type { Notification, PaginatedNotificationsResponse } from '@/types/notification'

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

function lastUrl(): string {
  const call = getFetchMock().mock.calls.at(-1)
  if (!call) {
    throw new Error('fetch was not called')
  }
  return String(call[0])
}

function lastInit(): RequestInit {
  const call = getFetchMock().mock.calls.at(-1)
  if (!call?.[1]) {
    throw new Error('fetch init was missing')
  }
  return call[1]
}

const notification: Notification = {
  id: 'n-1',
  userId: '1',
  type: 'TaskAssigned',
  title: 'New task',
  message: 'You were assigned a follow-up',
  relatedTaskId: 'task-1',
  isRead: false,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  organizationId: 'org-1',
}

const paginated: PaginatedNotificationsResponse = {
  data: [notification],
  totalCount: 1,
  page: 1,
  pageSize: 20,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
  unreadCount: 1,
}

describe('notificationsApi', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    tokenUtils.clearTokens()
    localStorage.clear()
    global.fetch = jest.fn()
    tokenUtils.saveTokens({
      accessToken: 'notify-token',
      refreshToken: 'refresh-token',
      expiresAt: '2099-12-31T23:59:59Z',
      user: mockUser,
      organization: mockOrganization,
    })
    localStorage.setItem('organization', JSON.stringify({ id: 'org-1' }))
  })

  afterEach(() => {
    tokenUtils.clearTokens()
    localStorage.clear()
    global.fetch = originalFetch
  })

  it('fetches notifications without query params', async () => {
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 200, jsonBody: paginated }))

    const result = await notificationsApi.getNotifications()

    expect(result).toEqual(paginated)
    expect(lastUrl()).toBe('http://localhost:8080/api/notifications')
    expect(lastInit().credentials).toBe('include')
    const headers = lastInit().headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer notify-token')
    expect(headers['X-Org-Id']).toBe('org-1')
  })

  it('serializes unread, type, and pagination filters', async () => {
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 200, jsonBody: paginated }))

    await notificationsApi.getNotifications({
      unreadOnly: true,
      type: 'TaskOverdue',
      pageNumber: 2,
      pageSize: 10,
    })

    const url = lastUrl()
    expect(url).toContain('/api/notifications?')
    expect(url).toContain('unreadOnly=true')
    expect(url).toContain('type=TaskOverdue')
    expect(url).toContain('pageNumber=2')
    expect(url).toContain('pageSize=10')
  })

  it('fetches a notification by id', async () => {
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: true, status: 200, jsonBody: notification })
    )

    const result = await notificationsApi.getNotificationById('n-1')

    expect(result).toEqual(notification)
    expect(lastUrl()).toBe('http://localhost:8080/api/notifications/n-1')
  })

  it('fetches the unread count', async () => {
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: true, status: 200, jsonBody: { count: 4 } })
    )

    const result = await notificationsApi.getUnreadCount()

    expect(result).toEqual({ count: 4 })
    expect(lastUrl()).toBe('http://localhost:8080/api/notifications/unread-count')
  })

  it('marks a notification as read with PUT and accepts 204', async () => {
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 204 }))

    await expect(notificationsApi.markAsRead('n-1')).resolves.toBeUndefined()
    expect(lastUrl()).toBe('http://localhost:8080/api/notifications/n-1/read')
    expect(lastInit().method).toBe('PUT')
  })

  it('marks all notifications as read', async () => {
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: true, status: 200, jsonBody: { markedCount: 7 } })
    )

    const result = await notificationsApi.markAllAsRead()

    expect(result).toEqual({ markedCount: 7 })
    expect(lastUrl()).toBe('http://localhost:8080/api/notifications/mark-all-read')
    expect(lastInit().method).toBe('PUT')
  })

  it('deletes a notification', async () => {
    getFetchMock().mockResolvedValue(createMockResponse({ ok: true, status: 204 }))

    await expect(notificationsApi.deleteNotification('n-1')).resolves.toBeUndefined()
    expect(lastUrl()).toBe('http://localhost:8080/api/notifications/n-1')
    expect(lastInit().method).toBe('DELETE')
  })

  it('surfaces API errors from notification requests', async () => {
    getFetchMock().mockResolvedValue(
      createMockResponse({ ok: false, status: 404, textBody: 'Notification not found' })
    )

    await expect(notificationsApi.getNotificationById('missing')).rejects.toThrow(
      'Notification not found'
    )
  })
})

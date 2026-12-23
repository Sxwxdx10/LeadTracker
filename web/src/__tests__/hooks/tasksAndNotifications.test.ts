import { renderHook, waitFor, act } from '@testing-library/react'
import { useTasks } from '@/hooks/useTasks'
import { useNotifications } from '@/hooks/useNotifications'
import { useSavedFilters } from '@/hooks/useSavedFilters'

jest.mock('@/lib/tasksApi', () => ({
  tasksApi: {
    getTasks: jest.fn().mockResolvedValue({
      data: [{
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
      }],
      totalCount: 1,
      page: 1,
      pageSize: 100,
      totalPages: 1,
    }),
    createTask: jest.fn(),
    updateTask: jest.fn(),
    deleteTask: jest.fn().mockResolvedValue(undefined),
    completeTask: jest.fn(),
  },
}))

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
}))

jest.mock('@/lib/notificationsApi', () => ({
  notificationsApi: {
    getNotifications: jest.fn().mockResolvedValue({
      data: [{ id: 'n1', title: 'Lead updated', message: 'Ada moved', isRead: false, createdAt: '2024-01-01', type: 'LeadUpdated' }],
      totalCount: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
      unreadCount: 1,
    }),
    getUnreadCount: jest.fn().mockResolvedValue({ count: 1 }),
    markAsRead: jest.fn().mockResolvedValue(undefined),
    markAllAsRead: jest.fn().mockResolvedValue(undefined),
    deleteNotification: jest.fn().mockResolvedValue(undefined),
  },
}))

describe('tasks, notifications, and saved filters', () => {
  it('loads tasks and computes stats', async () => {
    const { result } = renderHook(() => useTasks())
    await waitFor(() => expect(result.current.tasks).toHaveLength(1))
    expect(result.current.stats.total).toBe(1)
  })

  it('loads notifications without auto refresh', async () => {
    const { result } = renderHook(() => useNotifications({ autoRefresh: false }))
    await waitFor(() => expect(result.current.notifications).toHaveLength(1))
    expect(result.current.unreadCount).toBe(1)
    expect(result.current.totalCount).toBe(1)
  })

  it('loads saved filters', async () => {
    const { result } = renderHook(() => useSavedFilters())
    await act(async () => {
      await result.current.loadSavedFilters()
    })
    expect(Array.isArray(result.current.savedFilters)).toBe(true)
  })
})

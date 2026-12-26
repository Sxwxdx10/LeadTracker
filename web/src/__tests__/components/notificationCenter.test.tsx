import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NotificationCenter } from '@/components/notifications/NotificationCenter'

const mockPush = jest.fn()
const mockMarkAsRead = jest.fn()
const mockGetNotifications = jest.fn()

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/lib/notificationsApi', () => ({
  notificationsApi: {
    getNotifications: () => mockGetNotifications(),
    markAsRead: (id: string) => mockMarkAsRead(id),
  },
}))

const list = (...data: object[]) => ({ data, unreadCount: data.length, totalCount: data.length })

const reminder = {
  id: 'n1',
  type: 'TaskReminder',
  title: 'Rappel: Appeler Ada',
  message: 'Votre tâche est due le 10/03/2027 à 09:00',
  isRead: false,
  createdAt: '2027-03-10T13:00:00Z',
  relatedTaskId: 'task-1',
}

describe('NotificationCenter', () => {
  beforeEach(() => jest.clearAllMocks())

  it.each([
    ['of a task alone opens the tasks', reminder, '/tasks'],
    ["of a lead's task opens the lead", { ...reminder, relatedLeadId: 'lead-1' }, '/leads/lead-1'],
  ])('a reminder %s', async (_case, notification, page) => {
    mockGetNotifications.mockResolvedValue(list(notification))
    render(<NotificationCenter />)
    await userEvent.click(screen.getByRole('button', { name: 'Notifications' }))

    await userEvent.click(await screen.findByText('Rappel: Appeler Ada'))

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(page))
    expect(mockMarkAsRead).toHaveBeenCalledWith('n1')
    expect(screen.queryByText('Rappel: Appeler Ada')).not.toBeInTheDocument()
  })

  it('shows a reminder that arrived after the page was loaded', async () => {
    mockGetNotifications.mockResolvedValueOnce(list()).mockResolvedValue(list(reminder))
    render(<NotificationCenter />)
    await waitFor(() => expect(mockGetNotifications).toHaveBeenCalledTimes(1))

    await userEvent.click(screen.getByRole('button', { name: 'Notifications' }))

    expect(await screen.findByText('Rappel: Appeler Ada')).toBeInTheDocument()
  })
})

import apiClient from '@/lib/api'
import usersApiDefault, { usersApi } from '@/lib/users-api'
import { usersApi as simpleUsersApi } from '@/lib/usersApi'
import type { User } from '@/types/user'

jest.mock('@/lib/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}))

const mockedApi = {
  get: apiClient.get as jest.Mock,
  post: apiClient.post as jest.Mock,
  put: apiClient.put as jest.Mock,
  patch: apiClient.patch as jest.Mock,
  delete: apiClient.delete as jest.Mock,
}

const user: User = {
  id: 'user-1',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  isActive: true,
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-02T00:00:00Z',
  fullName: 'Ada Lovelace',
  roles: ['admin'],
}

describe('users-api', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('exports the same client as the default export', () => {
    expect(usersApiDefault).toBe(usersApi)
  })

  it('maps a data payload and pagination flags', async () => {
    mockedApi.get.mockResolvedValue({
      data: {
        data: [user],
        totalCount: 21,
        page: 2,
        pageSize: 10,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: true,
      },
    })

    const result = await usersApi.getUsers({ page: 2, pageSize: 10, searchTerm: 'ada' })

    expect(mockedApi.get).toHaveBeenCalledWith('/api/users', {
      params: { page: 2, pageSize: 10, searchTerm: 'ada' },
    })
    expect(result).toEqual({
      data: [user],
      totalCount: 21,
      page: 2,
      pageSize: 10,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    })
  })

  it('maps a users/count payload and computes missing pagination fields', async () => {
    mockedApi.get.mockResolvedValue({
      data: {
        users: [user, { ...user, id: 'user-2' }],
        count: 2,
      },
    })

    const result = await usersApi.getUsers()

    expect(result.data).toHaveLength(2)
    expect(result.totalCount).toBe(2)
    expect(result.page).toBe(1)
    expect(result.pageSize).toBe(2)
    expect(result.totalPages).toBe(1)
    expect(result.hasNextPage).toBe(false)
    expect(result.hasPreviousPage).toBe(false)
  })

  it('treats a missing or non-array users payload as an empty list', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: null })
    const empty = await usersApi.getUsers({ page: 3, pageSize: 5 })
    expect(empty.data).toEqual([])
    expect(empty.page).toBe(3)
    expect(empty.pageSize).toBe(5)
    expect(empty.totalCount).toBe(0)

    mockedApi.get.mockResolvedValueOnce({ data: { users: { id: 'nope' } } })
    const invalid = await usersApi.getUsers()
    expect(invalid.data).toEqual([])
    expect(invalid.pageSize).toBe(1)
  })

  it('loads, creates, updates, and deletes a user', async () => {
    mockedApi.get.mockResolvedValue({ data: user })
    mockedApi.post.mockResolvedValue({ data: user })
    mockedApi.put.mockResolvedValue({ data: { ...user, firstName: 'Augusta' } })
    mockedApi.delete.mockResolvedValue({})

    await expect(usersApi.getUser('user-1')).resolves.toEqual(user)
    await expect(
      usersApi.createUser({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        roles: ['admin'],
      })
    ).resolves.toEqual(user)
    await expect(usersApi.updateUser('user-1', { firstName: 'Augusta' })).resolves.toMatchObject({
      firstName: 'Augusta',
    })
    await usersApi.deleteUser('user-1')

    expect(mockedApi.get).toHaveBeenCalledWith('/api/users/user-1')
    expect(mockedApi.post).toHaveBeenCalledWith('/api/users', {
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      roles: ['admin'],
    })
    expect(mockedApi.put).toHaveBeenCalledWith('/api/users/user-1', { firstName: 'Augusta' })
    expect(mockedApi.delete).toHaveBeenCalledWith('/api/users/user-1')
  })

  it('invites a user and returns a structured error body', async () => {
    mockedApi.post.mockResolvedValueOnce({
      data: { success: true, message: 'Invitation sent', invitationId: 'inv-1' },
    })

    await expect(
      usersApi.inviteUser({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        role: 'manager',
      })
    ).resolves.toEqual({ success: true, message: 'Invitation sent', invitationId: 'inv-1' })

    mockedApi.post.mockRejectedValueOnce({
      response: { data: { success: false, message: 'Already invited' } },
    })
    await expect(
      usersApi.inviteUser({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        role: 'manager',
      })
    ).resolves.toEqual({ success: false, message: 'Already invited' })
  })

  it('throws invite errors that include a message or error field', async () => {
    mockedApi.post.mockRejectedValueOnce({
      response: { data: { message: 'Email already exists' } },
    })
    await expect(
      usersApi.inviteUser({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        role: 'manager',
      })
    ).rejects.toThrow('Email already exists')

    mockedApi.post.mockRejectedValueOnce({
      response: { data: { error: 'Quota exceeded' } },
    })
    await expect(
      usersApi.inviteUser({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        role: 'manager',
      })
    ).rejects.toThrow('Quota exceeded')

    mockedApi.post.mockRejectedValueOnce({
      response: { data: {} },
    })
    await expect(
      usersApi.inviteUser({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        role: 'manager',
      })
    ).rejects.toThrow("Erreur lors de l'invitation")
  })

  it('rethrows invite errors that have no response body', async () => {
    const networkError = new Error('network down')
    mockedApi.post.mockRejectedValue(networkError)

    await expect(
      usersApi.inviteUser({
        firstName: 'Grace',
        lastName: 'Hopper',
        email: 'grace@example.com',
        role: 'manager',
      })
    ).rejects.toThrow('network down')
  })

  it('manages invitations, profile, status, stats, and roles', async () => {
    mockedApi.get
      .mockResolvedValueOnce({ data: [{ id: 'inv-1', email: 'grace@example.com' }] })
      .mockResolvedValueOnce({
        data: { totalUsers: 4, activeUsers: 3, inactiveUsers: 1, pendingInvitations: 1 },
      })
      .mockResolvedValueOnce({
        data: [{ id: 'admin', name: 'admin', displayName: 'Administrateur', permissions: ['users.write'] }],
      })
    mockedApi.delete.mockResolvedValue({ data: { message: 'Invitation cancelled' } })
    mockedApi.post.mockResolvedValue({ data: { message: 'Invitation resent' } })
    mockedApi.put.mockResolvedValue({
      data: { id: 'user-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', fullName: 'Ada Lovelace', roles: ['admin'] },
    })
    mockedApi.patch
      .mockResolvedValueOnce({ data: { ...user, isActive: false } })
      .mockResolvedValueOnce({ data: { ...user, roles: ['viewer'] } })

    await expect(usersApi.getPendingInvitations()).resolves.toEqual([
      { id: 'inv-1', email: 'grace@example.com' },
    ])
    await expect(usersApi.cancelInvitation('inv-1')).resolves.toEqual({ message: 'Invitation cancelled' })
    await expect(usersApi.resendInvitation('inv-1')).resolves.toEqual({ message: 'Invitation resent' })
    await expect(usersApi.updateCurrentUser({ firstName: 'Ada' })).resolves.toMatchObject({
      firstName: 'Ada',
    })
    await expect(usersApi.toggleUserStatus('user-1', false)).resolves.toMatchObject({ isActive: false })
    await expect(usersApi.getUserStats()).resolves.toEqual({
      totalUsers: 4,
      activeUsers: 3,
      inactiveUsers: 1,
      pendingInvitations: 1,
    })
    await expect(usersApi.getRoles()).resolves.toEqual([
      { id: 'admin', name: 'admin', displayName: 'Administrateur', permissions: ['users.write'] },
    ])
    await expect(usersApi.updateUserRoles('user-1', ['viewer'])).resolves.toMatchObject({
      roles: ['viewer'],
    })

    expect(mockedApi.get).toHaveBeenCalledWith('/api/users/invitations')
    expect(mockedApi.delete).toHaveBeenCalledWith('/api/users/invitations/inv-1')
    expect(mockedApi.post).toHaveBeenCalledWith('/api/users/invitations/inv-1/resend')
    expect(mockedApi.put).toHaveBeenCalledWith('/api/users/me', { firstName: 'Ada' })
    expect(mockedApi.patch).toHaveBeenCalledWith('/api/users/user-1/status', { isActive: false })
    expect(mockedApi.patch).toHaveBeenCalledWith('/api/users/user-1/roles', { roles: ['viewer'] })
  })

  it('falls back to default stats and roles when those endpoints fail', async () => {
    mockedApi.get.mockRejectedValue(new Error('missing'))

    await expect(usersApi.getUserStats()).resolves.toEqual({
      totalUsers: 0,
      activeUsers: 0,
      inactiveUsers: 0,
      pendingInvitations: 0,
    })
    const roles = await usersApi.getRoles()
    expect(roles.map((role) => role.name)).toEqual(['admin', 'manager', 'sales_rep', 'viewer'])
  })
})

describe('usersApi simple client', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('loads the simple user list used for assignment', async () => {
    const simpleUsers = [
      {
        id: 'user-1',
        firstName: 'Ada',
        lastName: 'Lovelace',
        fullName: 'Ada Lovelace',
        email: 'ada@example.com',
      },
    ]
    mockedApi.get.mockResolvedValue({ data: simpleUsers })

    await expect(simpleUsersApi.getSimpleUsers()).resolves.toEqual(simpleUsers)
    expect(mockedApi.get).toHaveBeenCalledWith('/api/users/simple')
  })
})

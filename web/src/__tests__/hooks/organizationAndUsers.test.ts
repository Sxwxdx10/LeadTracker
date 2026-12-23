import { renderHook, waitFor } from '@testing-library/react'
import { useOrganization } from '@/hooks/useOrganization'
import { useUsers } from '@/hooks/useUsers'

jest.mock('@/lib/organization-api', () => ({
  organizationApi: {
    getOrganization: jest.fn().mockResolvedValue({
      id: 'org-1',
      name: 'Acme',
      domain: 'acme',
      isActive: true,
      createdAt: '2024-01-01',
      updatedAt: '2024-01-01',
    }),
    getDomainSettings: jest.fn().mockResolvedValue({}),
    getBillingSettings: jest.fn().mockResolvedValue({}),
    getIntegrations: jest.fn().mockResolvedValue([]),
    getAvailableIntegrations: jest.fn().mockResolvedValue([]),
    getWebhooks: jest.fn().mockResolvedValue([]),
    getInvoices: jest.fn().mockResolvedValue([]),
  },
}))

jest.mock('@/lib/users-api', () => ({
  usersApi: {
    getUsers: jest.fn().mockResolvedValue({
      data: [{ id: 'u1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', isActive: true, createdAt: '2024-01-01', updatedAt: '2024-01-01', fullName: 'Ada Lovelace', roles: ['Admin'], organizationId: 'org-1' }],
      totalCount: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    }),
    getUserStats: jest.fn().mockResolvedValue({ totalUsers: 1, activeUsers: 1, inactiveUsers: 0 }),
    getRoles: jest.fn().mockResolvedValue([{ id: 'r1', name: 'Admin', displayName: 'Admin', permissions: [] }]),
  },
}))

describe('organization and users hooks', () => {
  it('loads the current organization', async () => {
    const { result } = renderHook(() => useOrganization())
    await waitFor(() => expect(result.current.organization?.name).toBe('Acme'))
  })

  it('loads users and roles', async () => {
    const { result } = renderHook(() => useUsers())
    await waitFor(() => expect(result.current.users).toHaveLength(1))
    expect(result.current.users[0]?.email).toBe('ada@example.com')
  })
})

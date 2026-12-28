import { render, screen, waitFor } from '@/__tests__/utils/test-utils'
import userEvent from '@testing-library/user-event'
import { AppHeader as LayoutAppHeader } from '@/components/layout/AppHeader'
import { SettingsNav } from '@/components/layout/SettingsNav'
import { MainLayout } from '@/components/layout/MainLayout'
import { AppHeader as NavigationAppHeader } from '@/components/navigation/AppHeader'
import { UserMenu as NavigationUserMenu } from '@/components/navigation/UserMenu'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import RoleGuard from '@/components/auth/RoleGuard'
import AuthUserMenu from '@/components/auth/UserMenu'
import { useAuth } from '@/contexts/AuthContext'
import type { AuthContextType, OrganizationInfo, UserInfo } from '@/types/auth'

const mockPush = jest.fn()
const mockPathname = { current: '/leads' }

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    prefetch: jest.fn(),
    back: jest.fn(),
    pathname: mockPathname.current,
    query: {},
    asPath: mockPathname.current,
  }),
  usePathname: () => mockPathname.current,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}))

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}))

jest.mock('@/lib/notificationsApi', () => ({
  notificationsApi: {
    getNotifications: jest.fn().mockResolvedValue({
      data: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 20,
      unreadCount: 0,
    }),
    getUnreadCount: jest.fn().mockResolvedValue({ count: 0 }),
    markAsRead: jest.fn(),
    markAllAsRead: jest.fn(),
    deleteNotification: jest.fn(),
  },
}))

const mockedUseAuth = jest.mocked(useAuth)

const memberUser: UserInfo = {
  id: 'user-1',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  fullName: 'Ada Lovelace',
  jobTitle: 'Analyste',
  roles: ['user'],
}

const adminUser: UserInfo = {
  ...memberUser,
  roles: ['admin'],
}

const organization: OrganizationInfo = {
  id: 'org-1',
  name: 'Analytical Engines',
  domain: 'engines.test',
}

function authValue(overrides: Partial<AuthContextType> = {}): AuthContextType {
  return {
    user: memberUser,
    organization,
    accessToken: 'token',
    refreshToken: 'refresh',
    isAuthenticated: true,
    isLoading: false,
    error: null,
    login: jest.fn(),
    register: jest.fn(),
    registerWithInvitation: jest.fn(),
    logout: jest.fn().mockResolvedValue(undefined),
    refreshAuth: jest.fn(),
    clearError: jest.fn(),
    updateUser: jest.fn(),
    ...overrides,
  }
}

describe('layout AppHeader', () => {
  beforeEach(() => {
    mockPush.mockClear()
    mockPathname.current = '/leads'
    mockedUseAuth.mockReturnValue(authValue())
  })

  it('hides itself when the user is not authenticated', () => {
    mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, user: null }))
    const { container } = render(<LayoutAppHeader />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the pages of a member, marks the current one, and hides admin links', () => {
    render(<LayoutAppHeader />)

    expect(screen.getByText('Relansly')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ma Journée' })).toHaveAttribute('href', '/my-day')
    expect(screen.getByRole('link', { name: 'Tâches' })).toHaveAttribute('href', '/tasks')
    expect(screen.getByRole('link', { name: 'Leads' })).toHaveAttribute('href', '/leads')
    expect(screen.getByRole('link', { name: 'Leads' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Statistiques' })).toHaveAttribute('href', '/analytics')
    expect(screen.queryByRole('link', { name: 'Paramètres' })).not.toBeInTheDocument()
  })

  it('shows admin navigation for administrators', () => {
    mockedUseAuth.mockReturnValue(authValue({ user: { ...adminUser, roles: ['Admin'] } }))
    render(<LayoutAppHeader />)

    expect(screen.getByRole('link', { name: 'Paramètres' })).toHaveAttribute('href', '/settings/organization')
  })

  it('puts the four settings pages side by side for administrators only', () => {
    mockPathname.current = '/users'
    const { container, rerender } = render(<SettingsNav />)
    expect(container).toBeEmptyDOMElement()

    mockedUseAuth.mockReturnValue(authValue({ user: { ...adminUser, roles: ['Admin'] } }))
    rerender(<SettingsNav />)
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/settings/organization', '/settings/stages', '/users', '/settings/assistants',
    ])
    expect(screen.getByRole('link', { name: 'Équipe' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('MainLayout', () => {
  beforeEach(() => {
    mockPathname.current = '/leads'
    mockedUseAuth.mockReturnValue(authValue())
  })

  it('shows children first, under the place of the header, then the header after mount for authenticated app pages', async () => {
    render(
      <MainLayout>
        <p>Contenu principal</p>
      </MainLayout>
    )

    expect(screen.getByText('Contenu principal')).toBeInTheDocument()
    expect(screen.getByTestId('header-placeholder')).toBeInTheDocument()
    expect(await screen.findByText('Relansly')).toBeInTheDocument()
    expect(screen.queryByTestId('header-placeholder')).not.toBeInTheDocument()
  })

  it('omits the header on authentication pages', async () => {
    mockPathname.current = '/login'
    render(
      <MainLayout>
        <p>Formulaire de connexion</p>
      </MainLayout>
    )

    expect(screen.getByText('Formulaire de connexion')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('Relansly')).not.toBeInTheDocument()
    })
  })

  it('omits the header when the visitor is not authenticated', async () => {
    mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, user: null }))
    render(
      <MainLayout>
        <p>Page publique</p>
      </MainLayout>
    )

    expect(screen.getByText('Page publique')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('Relansly')).not.toBeInTheDocument()
    })
  })

  it('keeps the place of the header until the session is known', () => {
    mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, isLoading: true, user: null }))
    render(<MainLayout><p>Mes leads</p></MainLayout>)

    expect(screen.getByText('Mes leads')).toBeInTheDocument()
    expect(screen.getByTestId('header-placeholder')).toBeInTheDocument()
  })

  it.each(['/', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email'])(
    'keeps no place for a header on %s, which has none',
    (path) => {
      mockPathname.current = path
      mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, isLoading: true, user: null }))
      render(<MainLayout><p>Page publique</p></MainLayout>)

      expect(screen.queryByTestId('header-placeholder')).not.toBeInTheDocument()
    }
  )
})

describe('navigation AppHeader', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue(authValue())
  })

  it('returns nothing when signed out', () => {
    mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, user: null }))
    const { container } = render(<NavigationAppHeader title="Kanban" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders brand, links, title, subtitle, and user menu', () => {
    render(<NavigationAppHeader title="Kanban" subtitle="Vue tableau" />)

    expect(screen.getByText('Relansly')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Leads' })).toHaveAttribute('href', '/leads')
    expect(screen.getByRole('link', { name: 'Kanban' })).toHaveAttribute('href', '/kanban')
    expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute('href', '/analytics')
    expect(screen.getByRole('heading', { name: 'Kanban' })).toBeInTheDocument()
    expect(screen.getByText('Vue tableau')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })

  it('can hide the user menu', () => {
    render(<NavigationAppHeader title="Rapports" showUserMenu={false} />)
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
  })
})

describe('navigation UserMenu', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue(authValue())
  })

  it('returns nothing without a user', () => {
    mockedUseAuth.mockReturnValue(authValue({ user: null }))
    const { container } = render(<NavigationUserMenu />)
    expect(container).toBeEmptyDOMElement()
  })

  it('opens the menu, shows profile details, and logs out', async () => {
    const user = userEvent.setup()
    const logout = jest.fn().mockResolvedValue(undefined)
    mockedUseAuth.mockReturnValue(authValue({ logout }))

    render(<NavigationUserMenu />)

    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Menu utilisateur' }))
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('Analyste')).toBeInTheDocument()
    expect(screen.getAllByText('Analytical Engines').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Paramètres/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Se déconnecter/ }))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('closes when clicking outside', async () => {
    const user = userEvent.setup()
    render(
      <div>
        <NavigationUserMenu />
        <button type="button">Ailleurs</button>
      </div>
    )

    await user.click(screen.getByRole('button', { name: 'Menu utilisateur' }))
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ailleurs' }))
    expect(screen.queryByText('ada@example.com')).not.toBeInTheDocument()
  })
})

describe('auth UserMenu', () => {
  beforeEach(() => {
    mockPush.mockClear()
    mockedUseAuth.mockReturnValue(authValue())
  })

  it('returns nothing without a user', () => {
    mockedUseAuth.mockReturnValue(authValue({ user: null }))
    const { container } = render(<AuthUserMenu />)
    expect(container).toBeEmptyDOMElement()
  })

  it('navigates to profile and organization settings', async () => {
    const user = userEvent.setup()
    render(<AuthUserMenu />)

    await user.click(screen.getByRole('button', { name: 'Menu utilisateur' }))
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Mon profil/ }))
    expect(mockPush).toHaveBeenCalledWith('/profile')

    await user.click(screen.getByRole('button', { name: 'Menu utilisateur' }))
    await user.click(screen.getByRole('button', { name: /Paramètres de l'organisation/ }))
    expect(mockPush).toHaveBeenCalledWith('/settings/organization')
  })

  it('logs out and leaves the redirect to the auth context', async () => {
    const user = userEvent.setup()
    const logout = jest.fn().mockResolvedValue(undefined)
    mockedUseAuth.mockReturnValue(authValue({ logout }))

    render(<AuthUserMenu />)
    await user.click(screen.getByRole('button', { name: 'Menu utilisateur' }))
    await user.click(screen.getByRole('button', { name: /Se déconnecter/ }))

    expect(logout).toHaveBeenCalledTimes(1)
    expect(mockPush).not.toHaveBeenCalled()
  })
})

describe('ProtectedRoute', () => {
  beforeEach(() => {
    mockPush.mockClear()
  })

  it('shows a loading state while auth is unresolved', () => {
    mockedUseAuth.mockReturnValue(authValue({ isLoading: true }))
    render(
      <ProtectedRoute>
        <p>Secret</p>
      </ProtectedRoute>
    )

    expect(screen.queryByText('Secret')).not.toBeInTheDocument()
  })

  it('renders children for an authenticated user', () => {
    mockedUseAuth.mockReturnValue(authValue())
    render(
      <ProtectedRoute>
        <p>Secret</p>
      </ProtectedRoute>
    )

    expect(screen.getByText('Secret')).toBeInTheDocument()
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('redirects anonymous visitors to login', async () => {
    mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, user: null }))
    render(
      <ProtectedRoute>
        <p>Secret</p>
      </ProtectedRoute>
    )

    expect(screen.queryByText('Secret')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/login')
    })
  })

  it('redirects authenticated users away from guest-only routes', async () => {
    mockedUseAuth.mockReturnValue(authValue())
    render(
      <ProtectedRoute requireAuth={false} redirectTo="/login">
        <p>Connexion</p>
      </ProtectedRoute>
    )

    expect(screen.queryByText('Connexion')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/my-day')
    })
  })

  it('renders guest content for anonymous visitors', () => {
    mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, user: null }))
    render(
      <ProtectedRoute requireAuth={false}>
        <p>Connexion</p>
      </ProtectedRoute>
    )

    expect(screen.getByText('Connexion')).toBeInTheDocument()
  })
})

describe('RoleGuard', () => {
  it('renders children when the user has a required role', () => {
    mockedUseAuth.mockReturnValue(authValue({ user: adminUser }))
    render(
      <RoleGuard requiredRoles={['admin']}>
        <p>Zone admin</p>
      </RoleGuard>
    )

    expect(screen.getByText('Zone admin')).toBeInTheDocument()
  })

  it('renders the fallback when the role is missing', () => {
    mockedUseAuth.mockReturnValue(authValue())
    render(
      <RoleGuard requiredRoles={['admin']} fallback={<p>Accès refusé</p>}>
        <p>Zone admin</p>
      </RoleGuard>
    )

    expect(screen.getByText('Accès refusé')).toBeInTheDocument()
    expect(screen.queryByText('Zone admin')).not.toBeInTheDocument()
  })

  it('renders the fallback when nobody is signed in', () => {
    mockedUseAuth.mockReturnValue(authValue({ isAuthenticated: false, user: null }))
    render(
      <RoleGuard requiredRoles={['admin']} fallback={<p>Connectez-vous</p>}>
        <p>Zone admin</p>
      </RoleGuard>
    )

    expect(screen.getByText('Connectez-vous')).toBeInTheDocument()
  })
})

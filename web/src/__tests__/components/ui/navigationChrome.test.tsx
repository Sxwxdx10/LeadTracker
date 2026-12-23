import { render, screen } from '@/__tests__/utils/test-utils'
import userEvent from '@testing-library/user-event'
import { Navbar, NavbarNotifications, NavbarUserMenu } from '@/components/ui/navbar'
import { Sidebar } from '@/components/ui/sidebar'
import {
  Breadcrumb,
  Navbar as BarrelNavbar,
  Sidebar as BarrelSidebar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/navigation'

describe('Navbar', () => {
  it('renders logo, items, and right-side actions', () => {
    render(
      <Navbar
        logo={<span>LeadTracker</span>}
        items={[
          { id: 'leads', label: 'Leads', href: '/leads', active: true },
          { id: 'tasks', label: 'Tâches', href: '/tasks' },
        ]}
        rightItems={<button type="button">Profil</button>}
      />
    )

    expect(screen.getByText('LeadTracker')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Leads' })).toHaveAttribute('href', '/leads')
    expect(screen.getByRole('link', { name: 'Tâches' })).toHaveAttribute('href', '/tasks')
    expect(screen.getByRole('button', { name: 'Profil' })).toBeInTheDocument()
  })

  it('opens a dropdown, follows a child link, and fires the child click handler', async () => {
    const user = userEvent.setup()
    const onChildClick = jest.fn()

    render(
      <Navbar
        items={[
          {
            id: 'reports',
            label: 'Rapports',
            children: [
              { id: 'sales', label: 'Ventes', href: '/reports/sales', onClick: onChildClick },
            ],
          },
        ]}
      />
    )

    expect(screen.queryByRole('link', { name: 'Ventes' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Rapports/ }))
    expect(screen.getByRole('link', { name: 'Ventes' })).toHaveAttribute('href', '/reports/sales')

    await user.click(screen.getByRole('link', { name: 'Ventes' }))
    expect(onChildClick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link', { name: 'Ventes' })).not.toBeInTheDocument()
  })

  it('submits a search query and invokes the menu button', async () => {
    const user = userEvent.setup()
    const onSearch = jest.fn()
    const onMenuClick = jest.fn()

    render(
      <Navbar
        showSearch
        searchPlaceholder="Rechercher un lead"
        onSearch={onSearch}
        onMenuClick={onMenuClick}
      />
    )

    await user.type(screen.getByPlaceholderText('Rechercher un lead'), 'Ada')
    await user.keyboard('{Enter}')
    expect(onSearch).toHaveBeenCalledWith('Ada')

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(onMenuClick).toHaveBeenCalledTimes(1)
  })

  it('shows mobile items when the mobile menu is requested', () => {
    render(
      <Navbar
        showMobileMenu
        variant="dark"
        items={[{ id: 'home', label: 'Accueil', href: '/' }]}
      />
    )

    expect(screen.getByRole('link', { name: 'Accueil' })).toBeInTheDocument()
  })

  it('renders notification counts including the overflow badge', () => {
    const { rerender } = render(<NavbarNotifications count={3} />)
    expect(screen.getByText('3')).toBeInTheDocument()

    rerender(<NavbarNotifications count={120} />)
    expect(screen.getByText('99+')).toBeInTheDocument()
  })

  it('opens the user menu and runs an item action', async () => {
    const user = userEvent.setup()
    const onLogout = jest.fn()

    render(
      <NavbarUserMenu
        name="Ada Lovelace"
        items={[{ label: 'Se déconnecter', onClick: onLogout }]}
      />
    )

    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Se déconnecter' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Ada Lovelace/ }))
    await user.click(screen.getByRole('button', { name: 'Se déconnecter' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})

describe('Sidebar', () => {
  it('renders items, badges, and fires item clicks', async () => {
    const user = userEvent.setup()
    const onLeads = jest.fn()

    render(
      <Sidebar
        title="Navigation"
        items={[
          { id: 'leads', label: 'Leads', badge: 4, active: true, onClick: onLeads },
          { id: 'tasks', label: 'Tâches', href: '/tasks' },
        ]}
      />
    )

    expect(screen.getByRole('heading', { name: 'Navigation' })).toBeInTheDocument()
    expect(screen.getByText('Leads')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('Tâches')).toBeInTheDocument()

    await user.click(screen.getByText('Leads'))
    expect(onLeads).toHaveBeenCalledTimes(1)
  })

  it('expands nested items and collapses them again', async () => {
    const user = userEvent.setup()
    const onChild = jest.fn()

    render(
      <Sidebar
        items={[
          {
            id: 'settings',
            label: 'Paramètres',
            children: [{ id: 'org', label: 'Organisation', onClick: onChild }],
          },
        ]}
      />
    )

    expect(screen.queryByText('Organisation')).not.toBeInTheDocument()
    await user.click(screen.getByText('Paramètres'))
    expect(screen.getByText('Organisation')).toBeInTheDocument()

    await user.click(screen.getByText('Organisation'))
    expect(onChild).toHaveBeenCalledTimes(1)

    await user.click(screen.getByText('Paramètres'))
    expect(screen.queryByText('Organisation')).not.toBeInTheDocument()
  })

  it('closes from the close button and the overlay', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()
    const onToggle = jest.fn()

    const { container } = render(
      <Sidebar
        title="Menu"
        overlay
        isOpen
        onClose={onClose}
        onToggle={onToggle}
        items={[{ id: 'home', label: 'Accueil' }]}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Close sidebar' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Toggle sidebar' }))
    expect(onToggle).toHaveBeenCalledTimes(1)

    const overlay = container.querySelector('.fixed.inset-0')
    expect(overlay).not.toBeNull()
    if (overlay) {
      await user.click(overlay)
    }
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('hides completely when closed with overlay enabled', () => {
    render(
      <Sidebar
        isOpen={false}
        overlay
        title="Caché"
        items={[{ id: 'home', label: 'Accueil' }]}
      />
    )

    expect(screen.queryByText('Caché')).not.toBeInTheDocument()
    expect(screen.queryByText('Accueil')).not.toBeInTheDocument()
  })

  it('keeps a collapsed sidebar in the document when overlay is off', () => {
    render(
      <Sidebar
        isOpen={false}
        overlay={false}
        position="right"
        width="lg"
        title="Toujours là"
        items={[{ id: 'home', label: 'Accueil' }]}
      />
    )

    expect(screen.getByText('Toujours là')).toBeInTheDocument()
    expect(screen.getByText('Accueil')).toBeInTheDocument()
  })
})

describe('navigation barrel exports', () => {
  it('renders breadcrumb, tabs, navbar, and sidebar from the barrel', async () => {
    const user = userEvent.setup()

    render(
      <>
        <Breadcrumb items={[{ label: 'Leads', href: '/leads' }, { label: 'Ada' }]} />
        <BarrelNavbar items={[{ id: 'home', label: 'Tableau de bord', href: '/dashboard' }]} />
        <BarrelSidebar items={[{ id: 'inbox', label: 'Boîte de réception' }]} />
        <Tabs defaultValue="open">
          <TabsList>
            <TabsTrigger value="open">Ouverts</TabsTrigger>
            <TabsTrigger value="won">Gagnés</TabsTrigger>
          </TabsList>
          <TabsContent value="open">Leads ouverts</TabsContent>
          <TabsContent value="won">Leads gagnés</TabsContent>
        </Tabs>
      </>
    )

    expect(screen.getByText('Leads')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tableau de bord' })).toHaveAttribute('href', '/dashboard')
    expect(screen.getByText('Boîte de réception')).toBeInTheDocument()
    expect(screen.getByText('Leads ouverts')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Gagnés' }))
    expect(screen.getByText('Leads gagnés')).toBeInTheDocument()
  })
})

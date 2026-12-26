import type { ReactNode } from 'react'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@/__tests__/utils/test-utils'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { ToastProvider } from '@/components/ui/toast'
import AnalyticsCharts from '@/app/analytics/components/AnalyticsCharts'
import AnalyticsTable from '@/app/analytics/components/AnalyticsTable'
import ExportConfiguration from '@/app/export/components/ExportConfiguration'
import ExportPreview from '@/app/export/components/ExportPreview'
import ImportWizard from '@/app/import/components/ImportWizard'
import ImportReport from '@/app/import/components/ImportReport'
import ReportsCharts from '@/app/reports/components/ReportsCharts'
import ReportsMetrics from '@/app/reports/components/ReportsMetrics'
import BundleAnalysis from '@/app/optimization/components/BundleAnalysis'
import OptimizationDemo from '@/app/optimization/components/OptimizationDemo'
import PerformanceMetrics from '@/app/optimization/components/PerformanceMetrics'
import TasksDashboard from '@/app/tasks/components/TasksDashboard'
import TasksList from '@/app/tasks/components/TasksList'
import TaskFormModal from '@/app/tasks/components/TaskFormModal'
import UsersSimplePage from '@/app/users/page-simple'
import LazyAnalyticsPage from '@/app/analytics/lazy'
import LazyExportPage from '@/app/export/lazy'
import LazyImportPage from '@/app/import/lazy'
import LazyReportsPage from '@/app/reports/lazy'
import LazyTasksPage from '@/app/tasks/lazy'
import { Task } from '@/types/task'
import { leadsApi } from '@/lib/api'

jest.mock('@/lib/auth', () => ({
  authApi: {
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    refreshToken: jest.fn(),
  },
  tokenUtils: {
    getAccessToken: jest.fn(() => 'access-token'),
    getRefreshToken: jest.fn(() => null),
    getUser: jest.fn(() => ({
      id: 'u1',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      fullName: 'Ada Lovelace',
      roles: ['admin'],
      organizationId: 'org-1',
    })),
    getOrganization: jest.fn(() => ({
      id: 'org-1',
      name: 'Test Organization',
      domain: 'test-org',
    })),
    isTokenExpired: jest.fn(() => false),
    saveTokens: jest.fn(),
    clearTokens: jest.fn(),
  },
}))

jest.mock('@/lib/api', () => ({
  leadsApi: {
    getLeads: jest.fn().mockResolvedValue({
      data: [
        {
          id: 'lead-1',
          title: 'Enterprise deal',
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.com',
          company: 'Acme',
          status: 'Open',
          stageId: 's1',
          organizationId: 'org-1',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      ],
      totalCount: 1,
    }),
  },
  stagesApi: { getStages: jest.fn().mockResolvedValue([]) },
}))

jest.mock('@/lib/usersApi', () => ({
  usersApi: {
    getSimpleUsers: jest.fn().mockResolvedValue([
      { id: 'u1', firstName: 'Ada', lastName: 'Lovelace', fullName: 'Ada Lovelace', email: 'ada@example.com' },
    ]),
  },
}))

jest.mock('@/lib/notificationsApi', () => ({
  notificationsApi: {
    getNotifications: jest.fn().mockResolvedValue({ data: [], totalCount: 0, pageNumber: 1, pageSize: 20 }),
    getUnreadCount: jest.fn().mockResolvedValue({ count: 0 }),
    markAsRead: jest.fn(),
    markAllAsRead: jest.fn(),
    deleteNotification: jest.fn(),
  },
}))

jest.mock('@/hooks/useTasks', () => ({
  useTasks: () => ({
    tasks: [
      {
        id: 'task-1',
        title: 'Call Ada',
        type: 'Call',
        status: 'Pending',
        dueDate: new Date().toISOString(),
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
        isToday: true,
      },
    ],
    stats: { total: 1, completed: 0, inProgress: 0, overdue: 0, today: 1 },
    loading: false,
    completeTask: jest.fn(),
    deleteTask: jest.fn(),
  }),
}))

const todayTask: Task = {
  id: 'task-1',
  title: 'Call Ada',
  description: 'Discuss pricing',
  type: 'Call',
  status: 'Pending',
  dueDate: new Date().toISOString(),
  priority: 'High',
  assignedUserId: 'u1',
  assignedUserName: 'Ada Lovelace',
  leadTitle: 'Enterprise deal',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  hasReminder: true,
  reminderSent: false,
  isRecurring: false,
  isOverdue: false,
  isCompleted: false,
  isToday: true,
  durationMinutes: 30,
}

function AuthReady() {
  const { isLoading, isAuthenticated } = useAuth()
  if (isLoading) {
    return <div>auth-loading</div>
  }
  return <div>{isAuthenticated ? 'auth-ready' : 'auth-anonymous'}</div>
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
    </AuthProvider>
  )
}

describe('analytics components', () => {
  it('renders charts, switches views, and shows the performance table', async () => {
    const user = userEvent.setup()
    render(
      <>
        <AnalyticsCharts />
        <AnalyticsTable />
      </>
    )
    expect(screen.getByText('Période')).toBeInTheDocument()
    expect(screen.getByText('Funnel de conversion détaillé')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Analyse des sources' }))
    expect(screen.getByText('Analyse des sources de leads')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Performance utilisateurs' }))
    expect(screen.getByText('Performance par utilisateur')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Tendances temporelles' }))
    expect(screen.getAllByText('Tendances temporelles').length).toBeGreaterThan(1)
    expect(screen.getByText('Tableau de performance détaillé')).toBeInTheDocument()
    expect(screen.getByText('Jean Dupont')).toBeInTheDocument()
    expect(screen.getByText('26.7%')).toBeInTheDocument()
    expect(screen.getByText('15 000 $')).toBeInTheDocument()
  })
})

describe('export components', () => {
  it('toggles fields, custom filters, and export', async () => {
    const user = userEvent.setup()
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    render(<ExportConfiguration />)
    expect(screen.getByText('Configuration')).toBeInTheDocument()
    expect(screen.getByText("Format d'export")).toBeInTheDocument()
    expect(screen.getByText('4 / 10')).toBeInTheDocument()
    const phoneRow = screen.getByText('Téléphone').closest('div')
    if (!phoneRow) {
      throw new Error('Expected phone field row')
    }
    const phoneCheckbox = phoneRow.querySelector('input[type="checkbox"]')
    if (!(phoneCheckbox instanceof HTMLInputElement)) {
      throw new Error('Expected phone checkbox')
    }
    await user.click(phoneCheckbox)
    expect(screen.getByText('5 / 10')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Filtres' }))
    expect(screen.getByText('Sélectionnez "Filtre personnalisé" pour ajouter des filtres avancés')).toBeInTheDocument()
    const filterComboboxes = screen.getAllByRole('combobox')
    const customFilter = filterComboboxes[1]
    if (!customFilter) {
      throw new Error('Expected a custom filter combobox')
    }
    await user.click(customFilter)
    await user.click(screen.getByRole('option', { name: 'Filtre personnalisé' }))
    await user.click(screen.getByRole('tab', { name: 'Filtres' }))
    await user.click(screen.getByRole('button', { name: 'Ajouter un filtre' }))
    expect(screen.getByPlaceholderText('Valeur...')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Valeur...'), 'Acme')
    await user.click(screen.getByRole('button', { name: 'Exporter les données' }))
    expect(alertSpy).toHaveBeenCalled()
    alertSpy.mockRestore()
  })

  it('switches preview modes and generates a preview', async () => {
    const user = userEvent.setup()
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    render(<ExportPreview />)
    expect(screen.getByText("Aperçu de l'export")).toBeInTheDocument()
    expect(screen.getByText('Jean')).toBeInTheDocument()
    expect(screen.getByText('Enregistrements')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'CSV' }))
    expect(screen.getByText('firstName,lastName,email,phone,company,status')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'JSON' }))
    expect(screen.getByText(/"firstName": "Jean"/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tableau' }))
    await user.click(screen.getByRole('button', { name: "Générer l'aperçu" }))
    expect(screen.getByRole('button', { name: 'Génération...' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: "Générer l'aperçu" })).toBeInTheDocument()
    }, { timeout: 3000 })
    await user.click(screen.getByRole('button', { name: 'Télécharger CSV' }))
    expect(alertSpy).toHaveBeenCalled()
    alertSpy.mockRestore()
  })
})

describe('import components', () => {
  it('walks through the import wizard', async () => {
    const user = userEvent.setup()
    render(<ImportWizard />)
    expect(screen.getByText('1. Sélectionner le fichier CSV')).toBeInTheDocument()
    const input = document.getElementById('file-upload')
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('Expected file upload input')
    }
    const file = new File(['nom,email'], 'leads.csv', { type: 'text/csv' })
    await user.upload(input, file)
    expect(await screen.findByText('2. Mapper les colonnes')).toBeInTheDocument()
    expect(screen.getByText('Colonnes du fichier CSV')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: "Générer l'aperçu" }))
    expect(screen.getByText('3. Aperçu des données')).toBeInTheDocument()
    expect(screen.getByText('jean@example.com')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Importer les données' }))
    expect(await screen.findByText('Import réussi !', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('2 enregistrements importés avec succès')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Nouvel import' }))
    expect(screen.getByText('1. Sélectionner le fichier CSV')).toBeInTheDocument()
  })

  it('renders the import report summary and details', () => {
    render(<ImportReport />)
    expect(screen.getByText("Rapport d'import")).toBeInTheDocument()
    expect(screen.getByText('Succès')).toBeInTheDocument()
    expect(screen.getByText('Erreurs')).toBeInTheDocument()
    expect(screen.getByText('Jean Dupont importé avec succès')).toBeInTheDocument()
    expect(screen.getByText('Marie Martin importée avec succès')).toBeInTheDocument()
    expect(screen.getByText('jean@example.com')).toBeInTheDocument()
  })
})

describe('reports components', () => {
  it('renders metrics and switches chart tabs', async () => {
    const user = userEvent.setup()
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    render(
      <>
        <ReportsMetrics />
        <ReportsCharts />
      </>
    )
    expect(screen.getByText('Total Leads')).toBeInTheDocument()
    expect(screen.getByText('1,234')).toBeInTheDocument()
    expect(screen.getByText('24.5%')).toBeInTheDocument()
    expect(screen.getByText('Évolution des leads et conversions')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Conversion' }))
    expect(screen.getByText('Funnel de conversion')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Performance' }))
    expect(screen.getByText('Performance trimestrielle')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Revenus' }))
    expect(screen.getByText('Revenus vs Objectifs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'PDF' }))
    expect(alertSpy).toHaveBeenCalled()
    alertSpy.mockRestore()
  })
})

describe('optimization components', () => {
  it('switches bundle analysis views', async () => {
    const user = userEvent.setup()
    render(<BundleAnalysis />)
    expect(screen.getByText('Analyse des Bundles')).toBeInTheDocument()
    expect(screen.getByText('React')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Modules' }))
    expect(screen.getByText('Analyse par Module')).toBeInTheDocument()
    expect(screen.getByText('pages/analytics')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Optimisation' }))
    expect(screen.getByText("Étapes d'Optimisation")).toBeInTheDocument()
    expect(screen.getByText('Tree shaking')).toBeInTheDocument()
    expect(screen.getByText("Commandes d'Analyse")).toBeInTheDocument()
  })

  it('shows optimization metrics and toggles the comparison chart', async () => {
    const user = userEvent.setup()
    render(<OptimizationDemo />)
    expect(screen.getByText('Taille du Bundle')).toBeInTheDocument()
    expect(screen.getByText('1.2 MB')).toBeInTheDocument()
    expect(screen.getByText("Fonctionnalités d'Optimisation")).toBeInTheDocument()
    expect(screen.getByText('Lazy Loading')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Afficher le graphique' }))
    expect(screen.getByRole('button', { name: 'Masquer le graphique' })).toBeInTheDocument()
  })

  it('loads performance metrics after the simulated delay', async () => {
    const user = userEvent.setup()
    render(<PerformanceMetrics />)
    expect(await screen.findByText('Core Web Vitals', {}, { timeout: 2500 })).toBeInTheDocument()
    expect(screen.getByText('First Contentful Paint')).toBeInTheDocument()
    expect(screen.getByText('1.2s')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Impact' }))
    expect(screen.getByText('Impact des Optimisations')).toBeInTheDocument()
    expect(screen.getByText('Bundle Size')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Bundle' }))
    await user.click(screen.getByRole('button', { name: "Vue d'ensemble" }))
    expect(screen.getByText("Recommandations d'Optimisation")).toBeInTheDocument()
  })
})

describe('tasks components', () => {
  it('renders dashboard stats and a loading placeholder', () => {
    const { rerender } = render(
      <TasksDashboard stats={{ total: 4, completed: 1, inProgress: 2, overdue: 1, today: 1 }} />
    )
    expect(screen.getByText('Total')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('Terminées')).toBeInTheDocument()
    expect(screen.getByText('En retard')).toBeInTheDocument()
    rerender(
      <TasksDashboard stats={{ total: 4, completed: 1, inProgress: 2, overdue: 1, today: 1 }} loading />
    )
    expect(screen.queryByText('4')).not.toBeInTheDocument()
  })

  it('filters, searches, and acts on today tasks', async () => {
    const user = userEvent.setup()
    const onEdit = jest.fn()
    const onDelete = jest.fn()
    const onComplete = jest.fn()
    render(
      <TasksList
        tasks={[todayTask]}
        onEdit={onEdit}
        onDelete={onDelete}
        onComplete={onComplete}
      />
    )
    expect(screen.getByPlaceholderText('Rechercher une tâche...')).toBeInTheDocument()
    expect(screen.getByText('Call Ada')).toBeInTheDocument()
    expect(screen.getByText('Discuss pricing')).toBeInTheDocument()
    expect(screen.getByText('Élevée')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('30 min')).toBeInTheDocument()
    expect(screen.getByText('Rappel')).toBeInTheDocument()
    expect(screen.getByText('Enterprise deal')).toBeInTheDocument()
    await user.click(screen.getByTitle('Marquer comme terminée'))
    expect(onComplete).toHaveBeenCalledWith('task-1')
    await user.click(screen.getByTitle('Modifier'))
    expect(onEdit).toHaveBeenCalledWith(todayTask)
    await user.click(screen.getByTitle('Supprimer'))
    expect(onDelete).toHaveBeenCalledWith('task-1')
    await user.type(screen.getByPlaceholderText('Rechercher une tâche...'), 'missing')
    expect(screen.getByText("Aucune tâche pour aujourd'hui")).toBeInTheDocument()
  })

  it('shows loading and empty tab states', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <TasksList tasks={[]} loading onEdit={jest.fn()} onDelete={jest.fn()} onComplete={jest.fn()} />
    )
    expect(document.querySelector('.animate-spin')).toBeInTheDocument()
    rerender(
      <TasksList tasks={[]} onEdit={jest.fn()} onDelete={jest.fn()} onComplete={jest.fn()} />
    )
    expect(screen.getByText("Aucune tâche pour aujourd'hui")).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /En retard/ }))
    expect(screen.getByText('Aucune tâche en retard')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /À venir/ }))
    expect(screen.getByText('Aucune tâche à venir')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Terminées/ }))
    expect(screen.getByText('Aucune tâche terminée')).toBeInTheDocument()
  })

  it('validates and submits the task form', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn().mockResolvedValue(undefined)
    const onClose = jest.fn()
    const { rerender } = render(
      <Providers>
        <AuthReady />
        <TaskFormModal isOpen={false} onClose={onClose} onSubmit={onSubmit} mode="create" />
      </Providers>
    )
    expect(await screen.findByText('auth-ready')).toBeInTheDocument()
    rerender(
      <Providers>
        <AuthReady />
        <TaskFormModal isOpen onClose={onClose} onSubmit={onSubmit} mode="create" />
      </Providers>
    )
    expect(await screen.findByText('Nouvelle tâche')).toBeInTheDocument()
    expect(await screen.findByText('1 leads disponibles')).toBeInTheDocument()
    expect(await screen.findByText('1 utilisateur(s) disponible(s)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Créer' }))
    expect(screen.getByText('Le titre est requis')).toBeInTheDocument()
    expect(screen.getByText('Le lead est requis')).toBeInTheDocument()
    const leadSelect = document.getElementById('leadId-native')
    if (!(leadSelect instanceof HTMLSelectElement)) {
      throw new Error('Expected native lead select')
    }
    await user.selectOptions(leadSelect, 'lead-1')
    await user.type(screen.getByLabelText(/Titre/), 'Follow up')
    await user.click(screen.getByLabelText('Activer le rappel'))
    expect(screen.getByLabelText("Minutes avant l'échéance")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Créer' }))
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalled()
    })
    expect(onClose).toHaveBeenCalled()
    expect(leadsApi.getLeads).toHaveBeenCalled()
  })
})

describe('users simple page', () => {
  it('renders stats and opens the invite modal when authenticated', async () => {
    const user = userEvent.setup()
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    render(
      <Providers>
        <UsersSimplePage />
      </Providers>
    )
    expect(await screen.findByText('Gestion des utilisateurs')).toBeInTheDocument()
    expect(screen.getByText('Page de test fonctionnelle !')).toBeInTheDocument()
    expect(screen.getByText('Total')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('Actifs')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Inviter un utilisateur' }))
    expect(screen.getByText('Test Modal')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByText('Test Modal')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: "Tester l'ouverture de modal" }))
    expect(alertSpy).toHaveBeenCalledWith('Test - Modal ouverte!')
    alertSpy.mockRestore()
  })
})

describe('lazy feature pages', () => {
  it('renders the lazy analytics page', async () => {
    render(<LazyAnalyticsPage />)
    expect(await screen.findByText('Analytics Avancés', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByText('Analysez les performances de vos leads')).toBeInTheDocument()
  })

  it('renders the lazy export page', async () => {
    render(<LazyExportPage />)
    expect(await screen.findByText('Export de Données', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('renders the lazy import page', async () => {
    render(<LazyImportPage />)
    expect(await screen.findByText('Import de Données', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('renders the lazy reports page', async () => {
    render(<LazyReportsPage />)
    expect(await screen.findByText('Dashboard des Rapports', {}, { timeout: 4000 })).toBeInTheDocument()
  })

  it('renders the lazy tasks page', async () => {
    render(
      <Providers>
        <LazyTasksPage />
      </Providers>
    )
    expect(await screen.findByText('Gestion des Tâches', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(await screen.findByText('Call Ada')).toBeInTheDocument()
  })
})

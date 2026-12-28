import type { ReactNode } from 'react'
import { render, screen } from '@/__tests__/utils/test-utils'
import { AuthProvider } from '@/contexts/AuthContext'
import { ToastProvider } from '@/components/ui/toast'
import { MondayTableView } from '@/components/views/MondayTableView'
import { CalendarView } from '@/components/views/CalendarView'
import LeadsTable from '@/components/leads/LeadsTable'
import TasksList from '@/app/tasks/components/TasksList'
import TasksDashboard from '@/app/tasks/components/TasksDashboard'
import { TaskList } from '@/components/lead/TaskList'
import { InviteUserModal } from '@/components/users/InviteUserModal'
import { KanbanFilters } from '@/components/kanban/KanbanFilters'
import { LeadFiltersPanel } from '@/components/leads/LeadFiltersPanel'
import { TaskFormModal } from '@/components/tasks/TaskFormModal'
import { Lead } from '@/types/lead'
import { Task } from '@/types/task'
import { KanbanLead } from '@/types/kanban'

jest.mock('@/lib/api', () => ({
  leadsApi: {
    getLeads: jest.fn().mockResolvedValue({ data: [], totalCount: 0 }),
    deleteLead: jest.fn(),
  },
  stagesApi: { getStages: jest.fn().mockResolvedValue([]) },
}))

jest.mock('@/lib/usersApi', () => ({
  usersApi: { getSimpleUsers: jest.fn().mockResolvedValue([]) },
}))

const lead: Lead = {
  id: 'lead-1',
  title: 'Enterprise deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  status: 'Open',
  stageId: 'stage-1',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  company: 'Acme',
  estimatedValue: 1000,
}

const task: Task = {
  id: 'task-1',
  title: 'Call Ada',
  type: 'Call',
  status: 'Pending',
  dueDate: '2024-02-01T00:00:00Z',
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
}

const kanbanLead: KanbanLead = {
  id: 'lead-1',
  title: 'Enterprise deal',
  status: 'Open',
  stageId: 'stage-1',
  createdAt: '2024-01-01T00:00:00Z',
  stageEnteredAt: '2024-01-01T00:00:00Z',
  probability: 40,
  taskCount: 0,
  completedTaskCount: 0,
  isOverdue: false,
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
    </AuthProvider>
  )
}

describe('feature views', () => {
  it('renders table, calendar, and leads table data', () => {
    render(
      <Providers>
        <MondayTableView leads={[lead]} totalCount={1} />
        <CalendarView leads={[lead]} />
        <LeadsTable leads={[lead]} totalCount={1} />
      </Providers>
    )
    expect(screen.getAllByText('Enterprise deal').length).toBeGreaterThan(0)
  })

  it('renders task lists and dashboard stats', () => {
    render(
      <Providers>
        <TasksDashboard stats={{ total: 1, completed: 0, inProgress: 1, overdue: 0, today: 1 }} />
        <TasksList tasks={[task]} onEdit={() => undefined} onDelete={() => undefined} onComplete={() => undefined} />
        <TaskList tasks={[task]} onCreate={jest.fn()} onComplete={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()} />
      </Providers>
    )
    expect(screen.getAllByText('Call Ada').length).toBeGreaterThan(0)
    expect(screen.getByText('Total')).toBeInTheDocument()
  })

  it('renders invite, kanban filters, lead filters, and task form', () => {
    render(
      <Providers>
        <InviteUserModal isOpen onClose={() => undefined} onInvite={async () => undefined} roles={[]} />
        <KanbanFilters leads={[kanbanLead]} onFilterChange={() => undefined} />
        <LeadFiltersPanel
          isOpen
          onClose={() => undefined}
          filters={{
            searchTerm: '',
            stageIds: [],
            ownerIds: [],
            statuses: [],
            companies: [],
            dateRange: {},
            valueRange: {},
            probabilityRange: {},
          }}
          onFiltersChange={() => undefined}
          onApply={() => undefined}
          onReset={() => undefined}
          leads={[lead]}
        />
        <TaskFormModal
          isOpen
          onClose={() => undefined}
          onSubmit={async () => undefined}
        />
      </Providers>
    )
    expect(screen.getByText('Inviter un utilisateur')).toBeInTheDocument()
  })
})

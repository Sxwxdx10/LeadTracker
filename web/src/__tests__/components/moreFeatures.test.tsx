import { render, screen } from '@/__tests__/utils/test-utils'
import { AuthProvider } from '@/contexts/AuthContext'
import { ToastProvider } from '@/components/ui/toast'
import { AttachmentSection } from '@/components/lead/AttachmentSection'
import { FileUpload } from '@/components/ui/file-upload'
import { ManualCreateForm } from '@/components/leads/import/ManualCreateForm'
import { CsvImportForm } from '@/components/leads/import/CsvImportForm'
import { GoogleSheetsImportForm } from '@/components/leads/import/GoogleSheetsImportForm'
import { TaskCreationForm } from '@/components/forms/TaskCreationForm'
import ExportConfiguration from '@/app/export/components/ExportConfiguration'
import ErrorBoundary from '@/components/ErrorBoundary'
import { SimpleToastContainer } from '@/components/ui/simple-toast'
import { NotificationCenter } from '@/components/notifications/NotificationCenter'

jest.mock('@/lib/api', () => ({
  leadsApi: {
    createLead: jest.fn(),
    getLeads: jest.fn().mockResolvedValue({ data: [], totalCount: 0 }),
  },
  stagesApi: { getStages: jest.fn().mockResolvedValue([{ id: 's1', name: 'New', order: 1, organizationId: 'org' }]) },
}))

jest.mock('@/lib/usersApi', () => ({
  usersApi: { getSimpleUsers: jest.fn().mockResolvedValue([]) },
}))

jest.mock('@/hooks/useLeads', () => ({
  useStages: () => ({ data: [{ id: 's1', name: 'New', order: 1, organizationId: 'org' }] }),
  useDeleteLead: () => ({ mutateAsync: jest.fn() }),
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

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
    </AuthProvider>
  )
}

function Boom(): never {
  throw new Error('boom')
}

describe('more feature components', () => {
  it('renders attachments, upload, and import forms', () => {
    render(
      <Providers>
        <AttachmentSection
          leadId="lead-1"
          attachments={[{
            id: 'a1',
            fileName: 'notes.pdf',
            originalFileName: 'notes.pdf',
            fileSize: 2048,
            mimeType: 'application/pdf',
            filePath: '/notes.pdf',
            leadId: 'lead-1',
            uploadedBy: 'u1',
            uploadedByUserName: 'Ada',
            createdAt: '2024-01-01T00:00:00Z',
          }]}
        />
        <FileUpload placeholder="Drop files" />
        <ManualCreateForm onSuccess={() => undefined} onCancel={() => undefined} />
        <CsvImportForm onSuccess={() => undefined} onCancel={() => undefined} />
        <GoogleSheetsImportForm onSuccess={() => undefined} onCancel={() => undefined} />
      </Providers>
    )
    expect(screen.getByText('notes.pdf')).toBeInTheDocument()
    expect(screen.getByText('Drop files')).toBeInTheDocument()
  })

  it('renders task creation, export configuration, notifications, and toasts', () => {
    render(
      <Providers>
        <TaskCreationForm leadId="lead-1" onSubmit={async () => undefined} onCancel={() => undefined} />
        <ExportConfiguration />
        <NotificationCenter />
        <SimpleToastContainer />
      </Providers>
    )
    expect(screen.getByText("Format d'export")).toBeInTheDocument()
  })

  it('shows the error boundary fallback', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    )
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recharger la page' })).toBeInTheDocument()
    expect(screen.getByText('Oups ! Une erreur est survenue')).toBeInTheDocument()
    spy.mockRestore()
  })
})

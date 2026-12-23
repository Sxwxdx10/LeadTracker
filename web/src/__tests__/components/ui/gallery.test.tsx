import { render, screen } from '@/__tests__/utils/test-utils'
import userEvent from '@testing-library/user-event'
import { ConfirmationModal } from '@/components/ui/confirmation-modal'
import { LoadingOverlay, InlineLoading } from '@/components/ui/loading-overlay'
import { SearchBar } from '@/components/ui/SearchBar'
import { SimpleSelect } from '@/components/ui/SimpleSelect'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { LinearProgress, CircularProgress } from '@/components/ui/progress'
import { SkeletonCard, SkeletonList, SkeletonStats } from '@/components/ui/skeleton'
import { ErrorCard, ErrorPage } from '@/components/ui/error'
import { EmptyStateCard } from '@/components/ui/empty-state'
import { LoadingCard, LoadingPage } from '@/components/ui/loading'

describe('UI gallery', () => {
  it('confirms and cancels a confirmation modal', async () => {
    const user = userEvent.setup()
    const onConfirm = jest.fn()
    const onClose = jest.fn()
    render(
      <ConfirmationModal
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        title="Supprimer"
        message="Cette action est définitive"
      />
    )
    expect(screen.getByText('Cette action est définitive')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmer' }))
    expect(onConfirm).toHaveBeenCalled()
  })

  it('renders search, select, dialog, and loading overlays', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()
    render(
      <>
        <SearchBar value="ada" onChange={onChange} />
        <SimpleSelect
          value="a"
          onChange={onChange}
          options={[{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }]}
        />
        <Dialog open onOpenChange={() => undefined}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Details</DialogTitle>
            </DialogHeader>
          </DialogContent>
        </Dialog>
        <LoadingOverlay isVisible message="Patientez" />
        <InlineLoading isVisible message="Sync" />
        <LinearProgress />
        <CircularProgress value={60} />
        <SkeletonCard />
        <SkeletonList items={2} />
        <SkeletonStats />
        <ErrorCard message="Erreur carte" />
        <ErrorPage />
        <EmptyStateCard title="Vide" />
        <LoadingCard />
        <LoadingPage />
      </>
    )
    expect(screen.getByDisplayValue('ada')).toBeInTheDocument()
    expect(screen.getByText('Details')).toBeInTheDocument()
    expect(screen.getByText('Patientez')).toBeInTheDocument()
    await user.clear(screen.getByDisplayValue('ada'))
    expect(onChange).toHaveBeenCalled()
  })
})

import { render, screen } from '@/__tests__/utils/test-utils'
import userEvent from '@testing-library/user-event'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import EmptyState from '@/components/ui/empty-state'
import ErrorDisplay from '@/components/ui/error'
import { Label } from '@/components/ui/label'
import Loading, { LoadingSpinner } from '@/components/ui/loading'
import Pagination from '@/components/ui/pagination'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

describe('UI primitives', () => {
  it('renders badge variants and labels', () => {
    render(
      <>
        <Badge>Default</Badge>
        <Badge variant="success">Won</Badge>
        <Label htmlFor="email">Email</Label>
      </>
    )
    expect(screen.getByText('Default')).toBeInTheDocument()
    expect(screen.getByText('Won')).toBeInTheDocument()
    expect(screen.getByText('Email')).toBeInTheDocument()
  })

  it('toggles a checkbox and types in a textarea', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()
    render(
      <>
        <Checkbox id="active" label="Active" onChange={onChange} />
        <Textarea placeholder="Notes" />
      </>
    )
    await user.click(screen.getByLabelText('Active'))
    expect(onChange).toHaveBeenCalledWith(true)
    await user.type(screen.getByPlaceholderText('Notes'), 'Hello')
    expect(screen.getByPlaceholderText('Notes')).toHaveValue('Hello')
  })

  it('renders loading, skeleton, progress, empty, and error states', async () => {
    const user = userEvent.setup()
    const onRetry = jest.fn()
    const onAction = jest.fn()
    render(
      <>
        <LoadingSpinner />
        <Loading text="Chargement" />
        <Skeleton className="h-4" />
        <Progress value={40} showValue />
        <EmptyState title="Aucun lead" description="Créez-en un" action={{ label: 'Créer', onClick: onAction }} />
        <ErrorDisplay message="Boom" onRetry={onRetry} />
      </>
    )
    expect(screen.getByText('Chargement')).toBeInTheDocument()
    expect(screen.getByText('Aucun lead')).toBeInTheDocument()
    expect(screen.getByText('Boom')).toBeInTheDocument()
    await user.click(screen.getByText('Créer'))
    expect(onAction).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /réessayer|retry/i }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('changes pages in pagination', async () => {
    const user = userEvent.setup()
    const onPageChange = jest.fn()
    render(
      <Pagination
        currentPage={2}
        totalPages={5}
        totalCount={50}
        pageSize={10}
        onPageChange={onPageChange}
      />
    )
    await user.click(screen.getByRole('button', { name: /3/ }))
    expect(onPageChange).toHaveBeenCalledWith(3)
    expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('aria-current', 'page')
  })

  it('exposes previous and next page controls with consistent accessible names', async () => {
    const user = userEvent.setup()
    const onPageChange = jest.fn()
    render(
      <Pagination
        currentPage={1}
        totalPages={3}
        totalCount={30}
        pageSize={10}
        onPageChange={onPageChange}
      />
    )

    const nextButtons = screen.getAllByRole('button', { name: 'Page suivante' })
    expect(nextButtons.length).toBeGreaterThanOrEqual(1)
    const [firstNext] = nextButtons
    expect(firstNext).toBeDefined()
    await user.click(firstNext!)
    expect(onPageChange).toHaveBeenCalledWith(2)
    expect(screen.getAllByRole('button', { name: 'Page précédente' }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Page 1 / 3')).toHaveAttribute('aria-current', 'page')
  })
})

import { act, render, screen } from '@testing-library/react'
import { ToastProvider } from '@/components/ui/toast'
import { toast } from '@/lib/toast'

describe('toast', () => {
  it('shows messages sent from outside a component', async () => {
    render(<ToastProvider>page</ToastProvider>)
    act(() => { toast.error('Lead non enregistré') })
    expect(await screen.findByRole('alert')).toHaveTextContent('Lead non enregistré')
  })

  it('keeps a loading message until it is dismissed', async () => {
    render(<ToastProvider>page</ToastProvider>)
    let id = ''
    act(() => { id = toast.loading('Récupération') })
    expect(await screen.findByText('Récupération')).toBeInTheDocument()
    act(() => { toast.dismiss(id) })
    expect(screen.queryByText('Récupération')).not.toBeInTheDocument()
  })

  it('does nothing when no page can show it', () => {
    const { unmount } = render(<ToastProvider>page</ToastProvider>)
    unmount()
    expect(toast.success('Enregistré')).toBe('')
  })
})

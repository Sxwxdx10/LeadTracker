import { render, screen, waitFor } from '@/__tests__/utils/test-utils'
import userEvent from '@testing-library/user-event'
import {
  LanguageSelector,
  LanguageSelectorCompact,
  LanguageSelectorMobile,
} from '@/components/LanguageSelector'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { setCurrentLanguage } from '@/lib/i18n'
import LoadingSpinner, { PageLoading, withLazyLoading } from '@/components/LazyPage'
import { ClientOnly } from '@/components/ClientOnly'
import { Providers } from '@/components/providers'
import ErrorBoundaryDemo from '@/components/ErrorBoundaryDemo'
import {
  ChartLoadingSkeleton,
  LazyIcons,
  LazyLoadWrapper,
  LazyRecharts,
} from '@/components/OptimizedImports'
import { useToast } from '@/components/ui/toast'

function ToastProbe() {
  const { addToast } = useToast()
  return (
    <button
      type="button"
      onClick={() => addToast({ type: 'success', title: 'Provider prêt', duration: 0 })}
    >
      Notifier
    </button>
  )
}

function VisiblePage({ label }: { label: string }) {
  return <p>{label}</p>
}

function BrokenPage(): never {
  throw new Error('lazy failure')
}

describe('LanguageSelector', () => {
  beforeEach(() => {
    setCurrentLanguage('fr')
    localStorage.clear()
    localStorage.setItem('leadtracker-language', 'fr')
  })

  it('opens the dropdown and switches language', async () => {
    const user = userEvent.setup()
    render(
      <LanguageProvider defaultLanguage="fr">
        <LanguageSelector />
      </LanguageProvider>
    )

    expect(await screen.findByRole('button', { name: 'Choisir la langue' })).toHaveTextContent('Français')
    await user.click(screen.getByRole('button', { name: 'Choisir la langue' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /English/ })).toBeInTheDocument()

    await user.click(screen.getByRole('menuitem', { name: /English/ }))
    expect(screen.getByRole('button', { name: 'Select language' })).toHaveTextContent('English')
    expect(localStorage.getItem('leadtracker-language')).toBe('en')
  })

  it('closes the dropdown with Escape and outside clicks', async () => {
    const user = userEvent.setup()
    render(
      <LanguageProvider defaultLanguage="fr">
        <LanguageSelector />
        <button type="button">Ailleurs</button>
      </LanguageProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Choisir la langue' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Choisir la langue' }))
    await user.click(screen.getByRole('button', { name: 'Ailleurs' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('switches language from the inline, compact, and mobile variants', async () => {
    const user = userEvent.setup()
    render(
      <LanguageProvider defaultLanguage="fr">
        <LanguageSelector variant="inline" />
        <LanguageSelectorCompact />
        <LanguageSelectorMobile />
      </LanguageProvider>
    )

    const englishButtons = screen.getAllByRole('button', { name: 'Switch to English' })
    expect(englishButtons.length).toBeGreaterThan(0)
    const firstEnglish = englishButtons[0]
    if (firstEnglish) {
      await user.click(firstEnglish)
    }
    const englishSwitch = screen.getAllByRole('button', { name: 'Switch to English' })[0]
    if (!englishSwitch) {
      throw new Error('Expected an English language switch')
    }
    expect(englishSwitch).toHaveAttribute(
      'aria-current',
      'true'
    )

    await user.click(screen.getByRole('button', { name: /Current language:/ }))
    expect(screen.getByRole('button', { name: /Current language: Français/ })).toBeInTheDocument()
  })

  it('supports keyboard selection on the dropdown trigger', async () => {
    const user = userEvent.setup()
    localStorage.setItem('leadtracker-language', 'en')
    render(
      <LanguageProvider defaultLanguage="en">
        <LanguageSelector showFlag={false} />
      </LanguageProvider>
    )

    const trigger = await screen.findByRole('button', { name: 'Select language' })
    expect(trigger).toHaveTextContent('English')
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menu')).toBeInTheDocument()

    const frenchItem = screen.getByRole('menuitem', { name: /Français/ })
    frenchItem.focus()
    await user.keyboard(' ')
    expect(screen.getByRole('button', { name: 'Choisir la langue' })).toHaveTextContent('Français')
  })
})

describe('LazyPage helpers', () => {
  it('renders the default loading spinner and page skeleton', () => {
    render(
      <>
        <LoadingSpinner />
        <PageLoading message="Préparation du tableau" />
      </>
    )

    expect(screen.getByText('Chargement en cours...')).toBeInTheDocument()
    expect(screen.getByText('Préparation du tableau')).toBeInTheDocument()
  })

  it('loads a wrapped page component', async () => {
    const LazyVisible = withLazyLoading(VisiblePage)
    render(<LazyVisible label="Page chargée" />)

    expect(await screen.findByText('Page chargée')).toBeInTheDocument()
  })

  it('shows the error boundary UI when a lazy page throws', async () => {
    const user = userEvent.setup()
    const reload = jest.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload },
    })
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)

    const LazyBroken = withLazyLoading(BrokenPage)
    render(<LazyBroken />)

    expect(await screen.findByText('Erreur de chargement')).toBeInTheDocument()
    expect(
      screen.getByText("Une erreur s'est produite lors du chargement de la page.")
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Recharger la page' }))
    expect(reload).toHaveBeenCalled()
    consoleError.mockRestore()
  })
})

describe('ClientOnly', () => {
  it('shows the fallback first, then the client children', async () => {
    render(
      <ClientOnly fallback={<p>Chargement client</p>}>
        <p>Contenu client</p>
      </ClientOnly>
    )

    expect(await screen.findByText('Contenu client')).toBeInTheDocument()
    expect(screen.queryByText('Chargement client')).not.toBeInTheDocument()
  })
})

describe('Providers', () => {
  it('renders children and exposes the toast context', async () => {
    const user = userEvent.setup()
    render(
      <Providers>
        <p>Application</p>
        <ToastProbe />
      </Providers>
    )

    expect(screen.getByText('Application')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Notifier' }))
    expect(await screen.findByText('Provider prêt')).toBeInTheDocument()
  })
})

describe('ErrorBoundaryDemo', () => {
  const originalEnv = process.env.NODE_ENV

  afterEach(() => {
    Object.defineProperty(process.env, 'NODE_ENV', { configurable: true, value: originalEnv })
    jest.useRealTimers()
  })

  it('stays hidden outside development', () => {
    Object.defineProperty(process.env, 'NODE_ENV', { configurable: true, value: 'test' })
    const { container } = render(<ErrorBoundaryDemo />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders demo actions in development and increments the conditional counter', async () => {
    const user = userEvent.setup()
    Object.defineProperty(process.env, 'NODE_ENV', { configurable: true, value: 'development' })

    render(<ErrorBoundaryDemo />)

    expect(screen.getByText('🧪 ErrorBoundary Demo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Erreur synchrone' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Erreur asynchrone' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Erreur réseau' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Erreur parsing JSON' })).toBeInTheDocument()
    expect(screen.getByText("Composant de test pour l'ErrorBoundary (dev uniquement)")).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Erreur conditionnelle/ }))
    expect(screen.getByRole('button', { name: 'Erreur conditionnelle (1)' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Erreur conditionnelle/ }))
    await user.click(screen.getByRole('button', { name: /Erreur conditionnelle/ }))
    expect(screen.getByRole('button', { name: 'Erreur conditionnelle (3)' })).toBeInTheDocument()
  })
})

describe('OptimizedImports', () => {
  it('renders the chart skeleton and lazy-load fallback', () => {
    render(
      <>
        <ChartLoadingSkeleton height={180} />
        <LazyLoadWrapper>
          <p>Graphique visible</p>
        </LazyLoadWrapper>
      </>
    )

    expect(screen.getAllByText('Chargement du graphique...').length).toBeGreaterThan(0)
    expect(screen.queryByText('Graphique visible')).not.toBeInTheDocument()
  })

  it('reveals lazy content after the intersection observer fires', async () => {
    const observers: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = []
    const originalObserver = global.IntersectionObserver

    global.IntersectionObserver = class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        observers.push(callback)
      }
      disconnect() {}
      observe() {}
      takeRecords() {
        return []
      }
      unobserve() {}
    } as unknown as typeof IntersectionObserver

    render(
      <LazyLoadWrapper fallback={<p>En attente</p>}>
        <p>Graphique visible</p>
      </LazyLoadWrapper>
    )

    expect(screen.getByText('En attente')).toBeInTheDocument()
    observers.forEach((callback) => callback([{ isIntersecting: true }]))
    expect(await screen.findByText('Graphique visible')).toBeInTheDocument()

    global.IntersectionObserver = originalObserver
  })

  it('renders a lazily loaded icon', async () => {
    render(<LazyIcons.CheckCircleIcon className="h-5 w-5" data-testid="lazy-check" />)
    expect(await screen.findByTestId('lazy-check')).toBeInTheDocument()
  })

  it('renders a lazily loaded chart container', async () => {
    render(
      <LazyRecharts.ResponsiveContainer width={200} height={120}>
        <LazyRecharts.LineChart data={[{ name: 'Jan', value: 4 }]}>
          <LazyRecharts.Line dataKey="value" />
        </LazyRecharts.LineChart>
      </LazyRecharts.ResponsiveContainer>
    )

    await waitFor(() => {
      expect(document.querySelector('.recharts-responsive-container')).toBeTruthy()
    })
  })
})

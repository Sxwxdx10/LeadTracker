import {
  aria,
  formatDateForScreenReader,
  getAccessibleLabel,
  getAnimationDuration,
  initAccessibility,
  isVisibleToScreenReader,
  KeyboardNavigator,
  liveRegion,
  prefersReducedMotion,
  safeFocus,
  setFocusWithAnnouncement,
  trapFocus,
} from '@/utils/accessibility'
import {
  batchUpdates,
  debounce,
  isBrowser,
  lazyLoad,
  memoize,
  PerformanceMonitor,
  performanceMonitor,
  prefetchImage,
  prefetchImages,
  requestAnimationFrame as raf,
  requestIdleCallback as ric,
  throttle,
} from '@/utils/performance'

function makeButton(label: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  document.body.appendChild(button)
  return button
}

function mockRect(element: HTMLElement, width: number, height: number) {
  jest.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: height,
    right: width,
    width,
    height,
    toJSON: () => ({}),
  })
}

describe('utils/accessibility', () => {
  afterEach(() => {
    liveRegion.destroy()
    document.body.innerHTML = ''
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  describe('LiveRegion', () => {
    it('creates a polite live region and announces then clears the message', () => {
      jest.useFakeTimers()
      liveRegion.init()

      const region = document.querySelector('[role="status"]')
      expect(region).not.toBeNull()
      expect(region).toHaveAttribute('aria-live', 'polite')
      expect(region).toHaveAttribute('aria-atomic', 'true')

      liveRegion.announce('Lead déplacé', 'assertive')
      expect(region).toHaveAttribute('aria-live', 'assertive')
      expect(region).toHaveTextContent('Lead déplacé')

      jest.advanceTimersByTime(1000)
      expect(region).toHaveTextContent('')
    })

    it('initializes lazily on first announce and can be destroyed', () => {
      liveRegion.destroy()
      liveRegion.announce('Première annonce')
      expect(document.querySelector('[role="status"]')).toHaveTextContent('Première annonce')

      liveRegion.destroy()
      expect(document.querySelector('[role="status"]')).toBeNull()
    })
  })

  describe('KeyboardNavigator', () => {
    it('moves focus forward, backward, first, and last with wrap-around', () => {
      const first = makeButton('A')
      const second = makeButton('B')
      const third = makeButton('C')
      const onNavigate = jest.fn()
      const navigator = new KeyboardNavigator([first, second, third], onNavigate)

      navigator.navigate('next')
      expect(navigator.getCurrentIndex()).toBe(0)
      expect(document.activeElement).toBe(first)

      navigator.navigate('next')
      expect(navigator.getCurrentIndex()).toBe(1)
      expect(document.activeElement).toBe(second)

      navigator.navigate('last')
      expect(navigator.getCurrentIndex()).toBe(2)
      expect(document.activeElement).toBe(third)

      navigator.navigate('next')
      expect(navigator.getCurrentIndex()).toBe(0)

      navigator.navigate('prev')
      expect(navigator.getCurrentIndex()).toBe(2)

      navigator.navigate('first')
      expect(navigator.getCurrentIndex()).toBe(0)
      expect(onNavigate).toHaveBeenCalled()
    })

    it('resets the index when elements are replaced and handles an empty list', () => {
      const button = makeButton('Only')
      const navigator = new KeyboardNavigator([button])
      navigator.navigate('next')
      expect(navigator.getCurrentIndex()).toBe(0)

      navigator.setElements([])
      expect(navigator.getCurrentIndex()).toBe(-1)
      navigator.navigate('last')
      expect(navigator.getCurrentIndex()).toBe(0)
      navigator.navigate('prev')
      expect(navigator.getCurrentIndex()).toBe(-1)
    })
  })

  describe('trapFocus', () => {
    it('wraps Tab and Shift+Tab inside the container and cleans up the listener', () => {
      const container = document.createElement('div')
      const first = document.createElement('button')
      first.textContent = 'First'
      const last = document.createElement('button')
      last.textContent = 'Last'
      container.append(first, last)
      document.body.appendChild(container)

      const cleanup = trapFocus(container)
      expect(document.activeElement).toBe(first)

      last.focus()
      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      expect(document.activeElement).toBe(first)

      first.focus()
      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
      expect(document.activeElement).toBe(last)

      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(document.activeElement).toBe(last)

      cleanup()
      last.focus()
      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      expect(document.activeElement).toBe(last)
    })

    it('does nothing when the container has no focusable elements', () => {
      const container = document.createElement('div')
      document.body.appendChild(container)
      const cleanup = trapFocus(container)
      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
      cleanup()
      expect(container.querySelectorAll('button')).toHaveLength(0)
    })
  })

  it('builds French accessible labels with optional context', () => {
    expect(getAccessibleLabel('EDIT')).toBe('Modifier')
    expect(getAccessibleLabel('delete', 'le lead')).toBe('Supprimer le lead')
    expect(getAccessibleLabel('archive')).toBe('archive')
    expect(getAccessibleLabel('archive', 'ce dossier')).toBe('archive ce dossier')
  })

  it('formats dates for French screen readers', () => {
    const formatted = formatDateForScreenReader(new Date('2024-06-15T14:30:00Z'))
    expect(formatted).toMatch(/2024/)
    expect(formatDateForScreenReader('2024-01-15T08:00:00Z')).toMatch(/2024/)
  })

  it('detects whether an element is visible to screen readers', () => {
    const visible = document.createElement('div')
    visible.textContent = 'Visible'
    document.body.appendChild(visible)
    mockRect(visible, 40, 20)
    expect(isVisibleToScreenReader(visible)).toBe(true)

    const hidden = document.createElement('div')
    hidden.style.display = 'none'
    document.body.appendChild(hidden)
    mockRect(hidden, 40, 20)
    expect(isVisibleToScreenReader(hidden)).toBe(false)

    const invisible = document.createElement('div')
    invisible.style.visibility = 'hidden'
    document.body.appendChild(invisible)
    mockRect(invisible, 40, 20)
    expect(isVisibleToScreenReader(invisible)).toBe(false)

    const transparent = document.createElement('div')
    transparent.style.opacity = '0'
    document.body.appendChild(transparent)
    mockRect(transparent, 40, 20)
    expect(isVisibleToScreenReader(transparent)).toBe(false)

    const collapsed = document.createElement('div')
    document.body.appendChild(collapsed)
    mockRect(collapsed, 0, 0)
    expect(isVisibleToScreenReader(collapsed)).toBe(false)
  })

  it('focuses an element and announces the change', () => {
    const button = makeButton('Focus me')
    setFocusWithAnnouncement(button, 'Champ actif')
    expect(document.activeElement).toBe(button)
    expect(document.querySelector('[role="status"]')).toHaveTextContent('Champ actif')
  })

  it('returns ARIA attribute maps including default flags', () => {
    expect(aria.label('Nom')).toEqual({ 'aria-label': 'Nom' })
    expect(aria.labelledBy('title-id')).toEqual({ 'aria-labelledby': 'title-id' })
    expect(aria.describedBy('help-id')).toEqual({ 'aria-describedby': 'help-id' })
    expect(aria.live('assertive')).toEqual({ 'aria-live': 'assertive' })
    expect(aria.atomic()).toEqual({ 'aria-atomic': true })
    expect(aria.atomic(false)).toEqual({ 'aria-atomic': false })
    expect(aria.busy()).toEqual({ 'aria-busy': true })
    expect(aria.busy(false)).toEqual({ 'aria-busy': false })
    expect(aria.expanded(true)).toEqual({ 'aria-expanded': true })
    expect(aria.hidden()).toEqual({ 'aria-hidden': true })
    expect(aria.hidden(false)).toEqual({ 'aria-hidden': false })
    expect(aria.selected(false)).toEqual({ 'aria-selected': false })
    expect(aria.checked(true)).toEqual({ 'aria-checked': true })
    expect(aria.disabled()).toEqual({ 'aria-disabled': true })
    expect(aria.disabled(false)).toEqual({ 'aria-disabled': false })
    expect(aria.required()).toEqual({ 'aria-required': true })
    expect(aria.required(false)).toEqual({ 'aria-required': false })
    expect(aria.invalid()).toEqual({ 'aria-invalid': true })
    expect(aria.invalid(false)).toEqual({ 'aria-invalid': false })
    expect(aria.role('dialog')).toEqual({ role: 'dialog' })
    expect(aria.tabIndex(-1)).toEqual({ tabIndex: -1 })
    expect(aria.tabIndex(0)).toEqual({ tabIndex: 0 })
  })

  it('inserts a skip link when accessibility is initialized', () => {
    initAccessibility()
    const skipLink = document.querySelector('a[href="#main-content"]')
    expect(skipLink).toHaveTextContent('Aller au contenu principal')
    expect(document.querySelector('[role="status"]')).not.toBeNull()
  })

  it('respects reduced-motion preferences for animation duration', () => {
    const matchMedia = window.matchMedia as jest.Mock
    matchMedia.mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }))
    expect(prefersReducedMotion()).toBe(false)
    expect(getAnimationDuration()).toBe(200)
    expect(getAnimationDuration(350)).toBe(350)

    matchMedia.mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }))
    expect(prefersReducedMotion()).toBe(true)
    expect(getAnimationDuration(350)).toBe(0)
  })

  it('focuses safely and warns when focus throws', () => {
    safeFocus(null)

    const button = makeButton('Safe')
    safeFocus(button)
    expect(document.activeElement).toBe(button)

    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const broken = document.createElement('button')
    broken.focus = () => {
      throw new Error('cannot focus')
    }
    safeFocus(broken)
    expect(warn).toHaveBeenCalled()
  })
})

describe('utils/performance', () => {
  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    performanceMonitor.clear()
  })

  it('debounces repeated calls and only runs the last one', () => {
    jest.useFakeTimers()
    const fn = jest.fn()
    const wrapped = debounce(fn, 50)

    wrapped('first')
    wrapped('second')
    expect(fn).not.toHaveBeenCalled()

    jest.advanceTimersByTime(50)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('second')
  })

  it('throttles calls until the limit elapses', () => {
    jest.useFakeTimers()
    const fn = jest.fn()
    const wrapped = throttle(fn, 40)

    wrapped('a')
    wrapped('b')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith('a')

    jest.advanceTimersByTime(40)
    wrapped('c')
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith('c')
  })

  it('memoizes results by serialized arguments', () => {
    const fn = jest.fn((value: number, extra: string) => `${value}-${extra}`)
    const wrapped = memoize(fn)

    expect(wrapped(2, 'x')).toBe('2-x')
    expect(wrapped(2, 'x')).toBe('2-x')
    expect(wrapped(3, 'x')).toBe('3-x')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('reports that Jest is running in a browser-like environment', () => {
    expect(isBrowser).toBe(true)
  })

  it('uses requestAnimationFrame when available and a timeout fallback otherwise', () => {
    jest.useFakeTimers()
    const withRaf = jest.fn()
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 1
    })
    raf(withRaf)
    expect(withRaf).toHaveBeenCalled()
    rafSpy.mockRestore()

    const original = window.requestAnimationFrame
    Object.defineProperty(window, 'requestAnimationFrame', {
      configurable: true,
      writable: true,
      value: undefined,
    })
    const fallback = jest.fn()
    raf(fallback)
    expect(fallback).not.toHaveBeenCalled()
    jest.advanceTimersByTime(16)
    expect(fallback).toHaveBeenCalled()
    Object.defineProperty(window, 'requestAnimationFrame', {
      configurable: true,
      writable: true,
      value: original,
    })
  })

  it('uses requestIdleCallback when present and a timeout fallback otherwise', () => {
    jest.useFakeTimers()
    const idle = jest.fn((cb: () => void) => {
      cb()
      return 1
    })
    Object.defineProperty(window, 'requestIdleCallback', {
      configurable: true,
      writable: true,
      value: idle,
    })
    const withIdle = jest.fn()
    ric(withIdle)
    expect(idle).toHaveBeenCalled()
    expect(withIdle).toHaveBeenCalled()

    Object.defineProperty(window, 'requestIdleCallback', {
      configurable: true,
      writable: true,
      value: undefined,
    })
    const fallback = jest.fn()
    ric(fallback)
    expect(fallback).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(fallback).toHaveBeenCalled()
  })

  it('runs batched updates immediately without idle callbacks and defers them when idle is available', () => {
    Object.defineProperty(window, 'requestIdleCallback', {
      configurable: true,
      writable: true,
      value: undefined,
    })
    expect(batchUpdates([() => 1, () => 2])).toEqual([1, 2])

    const idle = jest.fn()
    Object.defineProperty(window, 'requestIdleCallback', {
      configurable: true,
      writable: true,
      value: idle,
    })
    const first = jest.fn(() => 'a')
    const second = jest.fn(() => 'b')
    const deferred = batchUpdates([first, second])
    expect(idle).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()
    expect(second).not.toHaveBeenCalled()
    expect(deferred).toEqual([])

    const scheduled = idle.mock.calls[0]?.[0]
    expect(typeof scheduled).toBe('function')
    if (typeof scheduled === 'function') {
      scheduled()
    }
    expect(first).toHaveBeenCalled()
    expect(second).toHaveBeenCalled()
  })

  it('lazy-loads a module default export', async () => {
    const loader = lazyLoad(async () => ({ default: 'KanbanBoard' }))
    await expect(loader()).resolves.toBe('KanbanBoard')
  })

  it('prefetches one image and a list of images', () => {
    const created: Array<{ src: string }> = []
    const OriginalImage = window.Image
    class FakeImage {
      src = ''
      constructor() {
        created.push(this)
      }
    }
    Object.defineProperty(window, 'Image', {
      configurable: true,
      writable: true,
      value: FakeImage,
    })

    prefetchImage('/logo.png')
    prefetchImages(['/a.png', '/b.png'])
    expect(created.map((img) => img.src)).toEqual(['/logo.png', '/a.png', '/b.png'])

    Object.defineProperty(window, 'Image', {
      configurable: true,
      writable: true,
      value: OriginalImage,
    })
  })

  it('records averages, clears selected labels, and lists every average', () => {
    const monitor = new PerformanceMonitor()
    expect(monitor.getAverage('missing')).toBe(0)

    const stopFirst = monitor.start('render')
    stopFirst()
    const stopSecond = monitor.start('render')
    stopSecond()
    const stopFetch = monitor.start('fetch')
    stopFetch()

    expect(monitor.getAverage('render')).toBeGreaterThanOrEqual(0)
    const averages = monitor.getAllAverages()
    expect(averages.render).toBeGreaterThanOrEqual(0)
    expect(averages.fetch).toBeGreaterThanOrEqual(0)

    monitor.clear('fetch')
    expect(monitor.getAverage('fetch')).toBe(0)
    expect(monitor.getAllAverages().render).toBeGreaterThanOrEqual(0)

    monitor.clear()
    expect(monitor.getAllAverages()).toEqual({})

    const stopShared = performanceMonitor.start('shared')
    stopShared()
    expect(performanceMonitor.getAverage('shared')).toBeGreaterThanOrEqual(0)
  })
})

import {
  announceToScreenReader,
  debouncedAnnounce,
  generateA11yId,
  getAccessibleLabel,
  getContrastRatio,
  getErrorAriaAttributes,
  getFocusableElements,
  handleListNavigation,
  isVisibleToScreenReader,
  KeyboardKeys,
  meetsContrastRequirements,
  srOnlyStyles,
  trapFocus,
} from '@/lib/accessibility'
import {
  checkAllColors,
  checkColorPair,
  colorPalette,
  exportContrastResults,
  generateContrastReport,
  logContrastResults,
} from '@/lib/contrast-checker'

jest.mock('@/lib/accessibility', () => {
  const actual = jest.requireActual<typeof import('@/lib/accessibility')>('@/lib/accessibility')
  return {
    ...actual,
    getContrastRatio: jest.fn((foreground: string, background: string) =>
      actual.getContrastRatio(foreground, background)
    ),
  }
})

const mockedGetContrastRatio = jest.mocked(getContrastRatio)

function keyboardEvent(key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  jest.spyOn(event, 'preventDefault')
  return event
}

describe('lib/accessibility', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('generates unique ids with a default or custom prefix', () => {
    expect(generateA11yId()).toMatch(/^a11y-[a-z0-9]+$/)
    expect(generateA11yId('field')).toMatch(/^field-[a-z0-9]+$/)
    expect(generateA11yId('field')).not.toBe(generateA11yId('field'))
  })

  it('computes contrast ratios with or without a leading hash', () => {
    const withHash = getContrastRatio('#000000', '#ffffff')
    const withoutHash = getContrastRatio('000000', 'ffffff')
    expect(withHash).toBeGreaterThan(20)
    expect(withoutHash).toBeCloseTo(withHash, 5)

    const darkOnDark = getContrastRatio('#111111', '#000000')
    expect(darkOnDark).toBeLessThan(2)
  })

  it('applies WCAG AA thresholds for normal and large text', () => {
    expect(meetsContrastRequirements('#000000', '#ffffff')).toBe(true)
    expect(meetsContrastRequirements('#000000', '#ffffff', true)).toBe(true)
    expect(meetsContrastRequirements('#777777', '#ffffff')).toBe(false)
    expect(meetsContrastRequirements('#777777', '#ffffff', true)).toBe(true)
    expect(meetsContrastRequirements('#cccccc', '#ffffff', true)).toBe(false)
  })

  it('announces messages to a temporary live region and removes it', () => {
    jest.useFakeTimers()
    announceToScreenReader('Tâche créée')
    const polite = document.querySelector('[aria-live="polite"]')
    expect(polite).toHaveTextContent('Tâche créée')
    expect(polite).toHaveAttribute('role', 'status')

    announceToScreenReader('Erreur critique', 'assertive')
    expect(document.querySelector('[aria-live="assertive"]')).toHaveTextContent('Erreur critique')

    jest.advanceTimersByTime(1000)
    expect(document.querySelector('[aria-live="polite"]')).toBeNull()
    expect(document.querySelector('[aria-live="assertive"]')).toBeNull()
  })

  it('prefers aria-label, then aria-labelledby, otherwise returns no attributes', () => {
    expect(getAccessibleLabel('Nom', 'Libellé', 'id-1')).toEqual({ 'aria-label': 'Libellé' })
    expect(getAccessibleLabel('Nom', undefined, 'id-1')).toEqual({ 'aria-labelledby': 'id-1' })
    expect(getAccessibleLabel('Nom')).toEqual({})
    expect(getAccessibleLabel()).toEqual({})
  })

  it('builds error ARIA attributes only when an error is present', () => {
    expect(getErrorAriaAttributes()).toEqual({})
    expect(getErrorAriaAttributes(false)).toEqual({})
    expect(getErrorAriaAttributes(true)).toEqual({ 'aria-invalid': true })
    expect(getErrorAriaAttributes('Champ requis')).toEqual({ 'aria-invalid': true })
    expect(getErrorAriaAttributes('Champ requis', 'title-error')).toEqual({
      'aria-invalid': true,
      'aria-describedby': 'title-error',
    })
    expect(getErrorAriaAttributes(true, 'title-error')).toEqual({ 'aria-invalid': true })
  })

  it('traps Tab focus inside a container and restores it after cleanup', () => {
    const container = document.createElement('div')
    const first = document.createElement('button')
    first.textContent = 'First'
    const last = document.createElement('a')
    last.href = '#end'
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

    container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    cleanup()
    last.focus()
    container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(last)
  })

  it('returns only enabled focusable elements', () => {
    const container = document.createElement('div')
    container.innerHTML = `
      <button>Go</button>
      <button disabled>Nope</button>
      <a href="/leads">Leads</a>
      <input />
      <input disabled />
      <select></select>
      <textarea></textarea>
      <div tabindex="0">Custom</div>
      <div tabindex="-1">Skip</div>
    `
    document.body.appendChild(container)

    const labels = getFocusableElements(container).map((el) => el.tagName + (el.textContent || ''))
    expect(labels).toEqual(expect.arrayContaining(['BUTTONGo', 'ALeads', 'INPUT', 'SELECT', 'TEXTAREA', 'DIVCustom']))
    expect(getFocusableElements(container).some((el) => el.hasAttribute('disabled'))).toBe(false)
  })

  it('treats hidden and aria-hidden elements as invisible to screen readers', () => {
    const visible = document.createElement('div')
    document.body.appendChild(visible)
    expect(isVisibleToScreenReader(visible)).toBe(true)

    const displayNone = document.createElement('div')
    displayNone.style.display = 'none'
    document.body.appendChild(displayNone)
    expect(isVisibleToScreenReader(displayNone)).toBe(false)

    const visibilityHidden = document.createElement('div')
    visibilityHidden.style.visibility = 'hidden'
    document.body.appendChild(visibilityHidden)
    expect(isVisibleToScreenReader(visibilityHidden)).toBe(false)

    const ariaHidden = document.createElement('div')
    ariaHidden.setAttribute('aria-hidden', 'true')
    document.body.appendChild(ariaHidden)
    expect(isVisibleToScreenReader(ariaHidden)).toBe(false)

    const ariaVisible = document.createElement('div')
    ariaVisible.setAttribute('aria-hidden', 'false')
    document.body.appendChild(ariaVisible)
    expect(isVisibleToScreenReader(ariaVisible)).toBe(true)
  })

  it('exposes keyboard key constants and screen-reader-only styles', () => {
    expect(KeyboardKeys.ENTER).toBe('Enter')
    expect(KeyboardKeys.SPACE).toBe(' ')
    expect(KeyboardKeys.ESCAPE).toBe('Escape')
    expect(srOnlyStyles.position).toBe('absolute')
    expect(srOnlyStyles.width).toBe('1px')
    expect(srOnlyStyles.overflow).toBe('hidden')
  })

  it('navigates a vertical list with wrapping, Home, and End', () => {
    const onNavigate = jest.fn()

    const upFromMiddle = keyboardEvent(KeyboardKeys.ARROW_UP)
    expect(handleListNavigation(upFromMiddle, 1, 3, onNavigate)).toBe(true)
    expect(onNavigate).toHaveBeenLastCalledWith(0)

    const upWrap = keyboardEvent(KeyboardKeys.ARROW_UP)
    expect(handleListNavigation(upWrap, 0, 3, onNavigate)).toBe(true)
    expect(onNavigate).toHaveBeenLastCalledWith(2)

    const downFromMiddle = keyboardEvent(KeyboardKeys.ARROW_DOWN)
    expect(handleListNavigation(downFromMiddle, 1, 3, onNavigate)).toBe(true)
    expect(onNavigate).toHaveBeenLastCalledWith(2)

    const downWrap = keyboardEvent(KeyboardKeys.ARROW_DOWN)
    expect(handleListNavigation(downWrap, 2, 3, onNavigate)).toBe(true)
    expect(onNavigate).toHaveBeenLastCalledWith(0)

    const home = keyboardEvent(KeyboardKeys.HOME)
    expect(handleListNavigation(home, 2, 3, onNavigate)).toBe(true)
    expect(onNavigate).toHaveBeenLastCalledWith(0)

    const end = keyboardEvent(KeyboardKeys.END)
    expect(handleListNavigation(end, 0, 3, onNavigate)).toBe(true)
    expect(onNavigate).toHaveBeenLastCalledWith(2)

    const ignored = keyboardEvent('a')
    expect(handleListNavigation(ignored, 0, 3, onNavigate)).toBe(false)
  })

  it('navigates a horizontal list and can disable wrapping', () => {
    const onNavigate = jest.fn()

    handleListNavigation(keyboardEvent(KeyboardKeys.ARROW_LEFT), 1, 3, onNavigate, { orientation: 'horizontal' })
    expect(onNavigate).toHaveBeenLastCalledWith(0)

    handleListNavigation(keyboardEvent(KeyboardKeys.ARROW_RIGHT), 1, 3, onNavigate, { orientation: 'horizontal' })
    expect(onNavigate).toHaveBeenLastCalledWith(2)

    onNavigate.mockClear()
    expect(
      handleListNavigation(keyboardEvent(KeyboardKeys.ARROW_LEFT), 0, 3, onNavigate, {
        wrap: false,
        orientation: 'horizontal',
      })
    ).toBe(true)
    expect(onNavigate).not.toHaveBeenCalled()

    expect(
      handleListNavigation(keyboardEvent(KeyboardKeys.ARROW_RIGHT), 2, 3, onNavigate, {
        wrap: false,
        orientation: 'horizontal',
      })
    ).toBe(true)
    expect(onNavigate).not.toHaveBeenCalled()

    expect(
      handleListNavigation(keyboardEvent(KeyboardKeys.ARROW_UP), 0, 3, onNavigate, { wrap: false })
    ).toBe(true)
    expect(onNavigate).not.toHaveBeenCalled()

    expect(
      handleListNavigation(keyboardEvent(KeyboardKeys.ARROW_DOWN), 2, 3, onNavigate, { wrap: false })
    ).toBe(true)
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('debounces screen reader announcements and keeps the latest message', () => {
    jest.useFakeTimers()
    debouncedAnnounce('Premier')
    debouncedAnnounce('Second', 'assertive', 200)
    expect(document.querySelector('[role="status"]')).toBeNull()

    jest.advanceTimersByTime(200)
    const region = document.querySelector('[aria-live="assertive"]')
    expect(region).toHaveTextContent('Second')
  })
})

describe('lib/contrast-checker', () => {
  afterEach(() => {
    mockedGetContrastRatio.mockImplementation((foreground: string, background: string) =>
      jest.requireActual<typeof import('@/lib/accessibility')>('@/lib/accessibility').getContrastRatio(
        foreground,
        background
      )
    )
    jest.restoreAllMocks()
  })

  it('classifies AAA, AA, large-only, and failing color pairs', () => {
    const aaa = checkColorPair({
      name: 'Black on white',
      foreground: '#000000',
      background: '#ffffff',
      usage: 'body',
    })
    expect(aaa.level).toBe('AAA')
    expect(aaa.passesNormal).toBe(true)
    expect(aaa.passesLarge).toBe(true)
    expect(aaa.ratio).toBeGreaterThanOrEqual(7)

    const aa = checkColorPair({
      name: 'AA pair',
      foreground: '#595959',
      background: '#ffffff',
      usage: 'secondary',
    })
    expect(aa.passesNormal).toBe(true)
    expect(['AA', 'AAA']).toContain(aa.level)

    const fail = checkColorPair({
      name: 'Low contrast',
      foreground: '#cccccc',
      background: '#ffffff',
      usage: 'placeholder',
    })
    expect(fail.level).toBe('Fail')
    expect(fail.passesNormal).toBe(false)
    expect(fail.passesLarge).toBe(false)
  })

  it('checks every palette entry and serializes the results', () => {
    const results = checkAllColors()
    expect(results).toHaveLength(colorPalette.length)
    expect(results[0]?.name).toBe(colorPalette[0]?.name)
    expect(results.every((result) => typeof result.ratio === 'number')).toBe(true)

    const exported: unknown = JSON.parse(exportContrastResults())
    expect(Array.isArray(exported)).toBe(true)
    if (!Array.isArray(exported)) {
      throw new Error('Expected exported contrast results to be an array')
    }
    expect(exported).toHaveLength(colorPalette.length)
    expect(
      exported.map((row) => {
        if (typeof row === 'object' && row !== null && 'name' in row && typeof row.name === 'string') {
          return row.name
        }
        throw new Error('Expected each exported row to include a name')
      })
    ).toEqual(colorPalette.map((pair) => pair.name))
  })

  it('builds a markdown report covering failing, warning, and passing pairs', () => {
    const report = generateContrastReport()
    expect(report).toContain('# Accessibility Contrast Report')
    expect(report).toContain('Total colors checked:')
    expect(report).toContain('Passing AA (normal text):')
    expect(report).toContain('## ✅ Passing Combinations')
    expect(report).toMatch(/Primary Text/)

    const results = checkAllColors()
    if (results.some((result) => !result.passesNormal)) {
      expect(report).toContain('## ⚠️ Failing Combinations')
      expect(report).toContain('❌ FAIL')
    }
    if (results.some((result) => result.passesLarge && !result.passesNormal)) {
      expect(report).toContain('## ⚠️ Large Text Only')
      expect(report).toContain('Large text only')
    }
  })

  it('logs contrast results and warns when combinations fail', () => {
    const group = jest.spyOn(console, 'group').mockImplementation(() => undefined)
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const groupEnd = jest.spyOn(console, 'groupEnd').mockImplementation(() => undefined)

    logContrastResults()

    expect(group).toHaveBeenCalledWith('🎨 Color Contrast Report')
    expect(log).toHaveBeenCalled()
    expect(groupEnd).toHaveBeenCalled()

    const failing = checkAllColors().filter((result) => !result.passesNormal)
    if (failing.length > 0) {
      expect(warn).toHaveBeenCalledWith(`⚠️ ${failing.length} color combination(s) need attention!`)
    } else {
      expect(log).toHaveBeenCalledWith('✅ All color combinations pass WCAG AA standards!')
    }
  })

  it('logs a success summary when every pair meets AA', () => {
    mockedGetContrastRatio.mockReturnValue(21)
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    jest.spyOn(console, 'group').mockImplementation(() => undefined)
    jest.spyOn(console, 'groupEnd').mockImplementation(() => undefined)

    logContrastResults()

    expect(log).toHaveBeenCalledWith('✅ All color combinations pass WCAG AA standards!')
    expect(warn).not.toHaveBeenCalled()
  })

  it('includes large-text-only warnings in the report when a pair is between 3:1 and 4.5:1', () => {
    mockedGetContrastRatio.mockReturnValue(3.5)
    const report = generateContrastReport()
    expect(report).toContain('## ⚠️ Large Text Only')
    expect(report).toContain('Passing AA (large text only):')
    expect(report).not.toContain('## ✅ Passing Combinations\n\n- **Primary Text**')
  })
})

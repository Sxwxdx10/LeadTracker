import React from 'react'
import { renderHook, act, waitFor } from '@testing-library/react'
import { CacheProvider, useCacheContext } from '@/contexts/CacheContext'
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext'
import { cacheUtils } from '@/hooks/useCache'

const cacheWrapper = ({ children }: { children: React.ReactNode }) => (
  <CacheProvider>{children}</CacheProvider>
)

describe('CacheContext', () => {
  beforeEach(() => {
    cacheUtils.clear()
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    cacheUtils.clear()
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('throws when used outside the provider', () => {
    expect(() => {
      renderHook(() => useCacheContext())
    }).toThrow('useCacheContext must be used within a CacheProvider')
  })

  it('exposes stats and can clear, invalidate by tag, and invalidate by dependency', async () => {
    cacheUtils.set('a', { n: 1 }, { tags: ['leads'], dependencies: ['org'] })
    cacheUtils.set('b', { n: 2 }, { tags: ['other'] })

    const { result } = renderHook(() => useCacheContext(), { wrapper: cacheWrapper })

    await waitFor(() => expect(result.current.stats.size).toBeGreaterThan(0))
    expect(result.current.isOnline).toBe(true)

    let removedByTag = 0
    act(() => {
      removedByTag = result.current.invalidateByTag('leads')
    })
    expect(removedByTag).toBe(1)
    expect(cacheUtils.get('a')).toBeNull()

    cacheUtils.set('c', { n: 3 }, { dependencies: ['org'] })
    let removedByDep = 0
    act(() => {
      removedByDep = result.current.invalidateByDependency('org')
    })
    expect(removedByDep).toBe(1)

    act(() => {
      result.current.clearCache()
    })
    expect(result.current.stats.size).toBe(0)
  })

  it('tracks offline and online events and runs the reconnect sync cycle', async () => {
    const { result } = renderHook(() => useCacheContext(), { wrapper: cacheWrapper })

    await waitFor(() => expect(result.current.syncStatus).toBe('syncing'))
    await waitFor(() => expect(result.current.syncStatus).toBe('idle'), { timeout: 3000 })

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current.isOnline).toBe(false)

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current.isOnline).toBe(true)

    await waitFor(() => expect(result.current.syncStatus).toBe('syncing'))
    await waitFor(() => expect(result.current.syncStatus).toBe('idle'), { timeout: 3000 })
  })
})

describe('LanguageContext', () => {
  const originalLanguage = navigator.language

  beforeEach(() => {
    localStorage.clear()
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    Object.defineProperty(window.navigator, 'language', {
      configurable: true,
      value: originalLanguage,
    })
    jest.restoreAllMocks()
  })

  it('throws when used outside the provider', () => {
    expect(() => {
      renderHook(() => useLanguage())
    }).toThrow('useLanguage must be used within a LanguageProvider')
  })

  it('loads a stored language and persists later changes', async () => {
    localStorage.setItem('leadtracker-language', 'en')
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <LanguageProvider defaultLanguage="fr">{children}</LanguageProvider>
    )

    const { result } = renderHook(() => useLanguage(), { wrapper })

    await waitFor(() => expect(result.current.language).toBe('en'))
    expect(result.current.availableLanguages).toEqual(['fr', 'en'])
    expect(document.documentElement.lang).toBe('en')

    act(() => {
      result.current.setLanguage('fr')
    })
    expect(result.current.language).toBe('fr')
    expect(localStorage.getItem('leadtracker-language')).toBe('fr')
    expect(document.documentElement.lang).toBe('fr')
  })

  it('starts in French, even in an English browser, when nothing is stored', async () => {
    Object.defineProperty(window.navigator, 'language', {
      configurable: true,
      value: 'en-US',
    })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <LanguageProvider>{children}</LanguageProvider>
    )

    document.documentElement.lang = ''
    const { result } = renderHook(() => useLanguage(), { wrapper })
    await waitFor(() => expect(document.documentElement.lang).toBe('fr'))
    expect(result.current.language).toBe('fr')
  })

  it('keeps the default language when the stored and browser values are unsupported', async () => {
    localStorage.setItem('leadtracker-language', 'de')
    Object.defineProperty(window.navigator, 'language', {
      configurable: true,
      value: 'de-DE',
    })
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <LanguageProvider defaultLanguage="fr">{children}</LanguageProvider>
    )

    const { result } = renderHook(() => useLanguage(), { wrapper })
    await waitFor(() => expect(document.documentElement.lang).toBe('fr'))
    expect(result.current.language).toBe('fr')
  })
})

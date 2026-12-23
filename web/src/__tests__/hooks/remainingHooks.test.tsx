import React from 'react'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useErrorBoundary, useErrorHandler } from '@/hooks/useErrorBoundary'
import {
  useTranslation,
  translate,
  hasTranslation,
  getAllTranslationKeys,
  validateTranslations,
} from '@/hooks/useTranslation'
import { LanguageProvider } from '@/contexts/LanguageContext'

const languageWrapper = ({ children }: { children: React.ReactNode }) => (
  <LanguageProvider defaultLanguage="fr">{children}</LanguageProvider>
)

describe('useErrorBoundary', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('throws a string error on the next timer tick', () => {
    const { result } = renderHook(() => useErrorBoundary())

    act(() => {
      result.current.throwError('boom')
    })

    expect(() => {
      jest.runOnlyPendingTimers()
    }).toThrow('boom')
  })

  it('throws an Error instance unchanged', () => {
    const { result } = renderHook(() => useErrorBoundary())
    const error = new Error('original')

    act(() => {
      result.current.throwError(error)
    })

    expect(() => {
      jest.runOnlyPendingTimers()
    }).toThrow(error)
  })
})

describe('useErrorHandler', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('logs and rethrows handled errors with context', () => {
    const { result } = renderHook(() => useErrorHandler())

    act(() => {
      result.current.handleError('failed', 'LeadsPage')
    })

    expect(console.error).toHaveBeenCalledWith('Error in LeadsPage:', 'failed')
    expect(() => {
      jest.runOnlyPendingTimers()
    }).toThrow('failed')
  })

  it('uses a default context when none is provided', () => {
    const { result } = renderHook(() => useErrorHandler())
    const error = new Error('nope')

    act(() => {
      result.current.handleError(error)
    })

    expect(console.error).toHaveBeenCalledWith('Error in component:', error)
    expect(() => {
      jest.runOnlyPendingTimers()
    }).toThrow('nope')
  })

  it('returns the async result when the operation succeeds', async () => {
    jest.useRealTimers()
    const { result } = renderHook(() => useErrorHandler())
    const value = await result.current.handleAsyncError(async () => 42, 'load')
    expect(value).toBe(42)
  })

  it('returns null and schedules a throw when the async operation fails', async () => {
    const { result } = renderHook(() => useErrorHandler())

    let value: string | null = 'pending'
    await act(async () => {
      value = await result.current.handleAsyncError(async () => {
        throw new Error('async failed')
      }, 'save')
    })

    expect(value).toBeNull()
    expect(console.error).toHaveBeenCalled()
    expect(() => {
      jest.runOnlyPendingTimers()
    }).toThrow('async failed')
  })
})

describe('useTranslation', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('leadtracker-language', 'fr')
  })

  it('translates nested keys and interpolates placeholders', async () => {
    const { result } = renderHook(() => useTranslation(), { wrapper: languageWrapper })

    await waitFor(() => expect(result.current.language).toBe('fr'))
    expect(result.current.t('common.save')).toBe('Enregistrer')
    expect(result.current.t('forms.validation.minLength', { min: 8 })).toBe('Minimum 8 caractères requis')
    expect(result.current.t('missing.key')).toBe('missing.key')
  })

  it('selects singular and plural forms', async () => {
    const { result } = renderHook(() => useTranslation(), { wrapper: languageWrapper })
    await waitFor(() => expect(result.current.language).toBe('fr'))

    expect(result.current.tc('time.minutes_ago', 1)).toBe('il y a 1 minute')
    expect(result.current.tc('time.minutes_ago', 5)).toBe('il y a 5 minutes')
    expect(result.current.tc('time.minutes_ago', 5, { extra: 'x' })).toContain('5')
  })

  it('returns English copy after the language changes', async () => {
    localStorage.setItem('leadtracker-language', 'en')
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <LanguageProvider defaultLanguage="en">{children}</LanguageProvider>
    )

    const { result } = renderHook(() => useTranslation(), { wrapper: Wrapper })
    await waitFor(() => expect(result.current.t('common.save')).toBe('Save'))
  })
})

describe('translation helpers', () => {
  it('translates outside of React for both languages', () => {
    expect(translate('common.save')).toBe('Enregistrer')
    expect(translate('common.save', 'en')).toBe('Save')
    expect(translate('forms.validation.minLength', 'fr', { min: 3 })).toBe('Minimum 3 caractères requis')
    expect(translate('does.not.exist', 'en')).toBe('does.not.exist')
  })

  it('detects existing keys and lists every French key', () => {
    expect(hasTranslation('common.save')).toBe(true)
    expect(hasTranslation('common.save', 'en')).toBe(true)
    expect(hasTranslation('totally.missing')).toBe(false)
    expect(getAllTranslationKeys()).toContain('common.save')
    expect(getAllTranslationKeys().length).toBeGreaterThan(10)
  })

  it('reports missing keys between French and English catalogs', () => {
    const missing = validateTranslations()
    expect(Array.isArray(missing.fr)).toBe(true)
    expect(Array.isArray(missing.en)).toBe(true)
  })
})

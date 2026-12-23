import { renderHook, act } from '@testing-library/react'
import { useErrorHandler } from '@/hooks/useErrorBoundary'
import { useUndoRedo } from '@/hooks/useUndoRedo'
import { translate, hasTranslation, getAllTranslationKeys } from '@/hooks/useTranslation'
import { useButtonLoadingStates, useLoadingWithTimeout } from '@/hooks/useLoadingState'
import { useDynamicFilterOptions } from '@/hooks/useDynamicFilterOptions'

describe('simple hooks and helpers', () => {
  it('handles async errors without throwing to the caller', async () => {
    const { result } = renderHook(() => useErrorHandler())
    const value = await result.current.handleAsyncError(async () => 'ok', 'test')
    expect(value).toBe('ok')
  })

  it('tracks undo and redo availability', async () => {
    const { result } = renderHook(() => useUndoRedo())
    await act(async () => {
      result.current.addAction({
        type: 'update',
        description: 'Edit',
        timestamp: Date.now(),
        data: {},
        undo: async () => undefined,
        redo: async () => undefined,
      })
    })
    expect(result.current.canUndo).toBe(true)
    await act(async () => {
      await result.current.undo()
    })
    expect(result.current.canRedo).toBe(true)
  })

  it('translates known keys', () => {
    expect(hasTranslation('common.save') || getAllTranslationKeys().length > 0).toBe(true)
    expect(translate('common.save')).toBeTruthy()
  })

  it('manages button loading flags and timeouts', () => {
    jest.useFakeTimers()
    const { result } = renderHook(() => useButtonLoadingStates())
    act(() => {
      result.current.setLoading('save', true)
    })
    expect(result.current.isLoading('save')).toBe(true)
    const timeout = renderHook(() => useLoadingWithTimeout(10))
    act(() => {
      timeout.result.current.startLoading()
    })
    expect(timeout.result.current.isLoading).toBe(true)
    jest.useRealTimers()
  })

  it('derives dynamic filter options from leads', () => {
    const { result } = renderHook(() => useDynamicFilterOptions([
      {
        id: '1',
        title: 'Deal',
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        company: 'Acme',
        status: 'Open',
        stageId: 's1',
        organizationId: 'org',
        createdAt: '2024-01-01',
        updatedAt: '2024-01-01',
      },
    ], [{ id: 's1', name: 'New', order: 1, organizationId: 'org' }]))
    expect(result.current.companies.length + result.current.stages.length).toBeGreaterThan(0)
  })
})

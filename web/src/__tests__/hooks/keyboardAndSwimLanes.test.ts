import React from 'react'
import { render, renderHook, act } from '@testing-library/react'
import { useKeyboardShortcuts, KANBAN_SHORTCUTS } from '@/hooks/useKeyboardShortcuts'
import { useSwimLanes } from '@/hooks/useSwimLanes'
import {
  useKeyboardNavigation,
  useFocusTrap,
  useEscapeKey,
  useRovingTabIndex,
  useAriaLive,
  useAutoFocus,
  usePrefersReducedMotion,
} from '@/hooks/useKeyboardNavigation'
import { KanbanLead, KanbanColumn } from '@/types/kanban'

const dispatchKey = (init: KeyboardEventInit) => {
  window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
}

const kanbanLead = (overrides: Partial<KanbanLead> = {}): KanbanLead => ({
  id: 'l1',
  title: 'Deal',
  probability: 80,
  status: 'Open',
  stageId: 's1',
  taskCount: 0,
  completedTaskCount: 0,
  createdAt: '2024-01-01',
  stageEnteredAt: '2024-01-01',
  isOverdue: false,
  assignedUserId: 'u1',
  assignedUserName: 'Ada',
  estimatedValue: 1000,
  ...overrides,
})

const columns: KanbanColumn[] = [
  {
    id: 's1',
    name: 'New',
    color: '#000',
    order: 1,
    isActive: true,
    isWonStage: false,
    isLostStage: false,
    leadCount: 1,
    totalValue: 1000,
    potentialValue: 800,
    averageTimeInStageDays: 0,
  },
]

describe('useKeyboardShortcuts', () => {
  it('invokes the matching shortcut and ignores unrelated keys', () => {
    const save = jest.fn()
    const search = jest.fn()
    renderHook(() =>
      useKeyboardShortcuts([
        { key: 's', ctrlKey: true, action: save },
        { key: '/', action: search },
      ])
    )

    act(() => {
      dispatchKey({ key: 's', ctrlKey: true })
    })
    expect(save).toHaveBeenCalledTimes(1)

    act(() => {
      dispatchKey({ key: 'x' })
    })
    expect(search).not.toHaveBeenCalled()

    act(() => {
      dispatchKey({ key: '/' })
    })
    expect(search).toHaveBeenCalledTimes(1)
  })

  it('treats metaKey as the ctrl modifier and respects shift and alt', () => {
    const metaAction = jest.fn()
    const shiftAction = jest.fn()
    const altAction = jest.fn()
    renderHook(() =>
      useKeyboardShortcuts([
        { key: 'k', ctrlKey: true, action: metaAction },
        { key: 'k', shiftKey: true, action: shiftAction },
        { key: 'k', altKey: true, action: altAction },
      ])
    )

    act(() => {
      dispatchKey({ key: 'K', metaKey: true })
    })
    expect(metaAction).toHaveBeenCalledTimes(1)

    act(() => {
      dispatchKey({ key: 'k', shiftKey: true })
    })
    expect(shiftAction).toHaveBeenCalledTimes(1)

    act(() => {
      dispatchKey({ key: 'k', altKey: true })
    })
    expect(altAction).toHaveBeenCalledTimes(1)

    act(() => {
      dispatchKey({ key: 'k', ctrlKey: true, shiftKey: true })
    })
    // The first matching shortcut wins; ctrl+shift still satisfies the ctrl-only binding.
    expect(metaAction).toHaveBeenCalledTimes(2)
    expect(shiftAction).toHaveBeenCalledTimes(1)
  })

  it('does not fire a ctrl shortcut when ctrl is not pressed', () => {
    const action = jest.fn()
    renderHook(() => useKeyboardShortcuts([{ key: 'f', ctrlKey: true, action }]))

    act(() => {
      dispatchKey({ key: 'f' })
    })
    expect(action).not.toHaveBeenCalled()
  })

  it('removes the keydown listener on unmount', () => {
    const action = jest.fn()
    const { unmount } = renderHook(() => useKeyboardShortcuts([{ key: 'Escape', action }]))
    unmount()

    act(() => {
      dispatchKey({ key: 'Escape' })
    })
    expect(action).not.toHaveBeenCalled()
  })

  it('exposes the default kanban shortcut catalog', () => {
    expect(KANBAN_SHORTCUTS.map((shortcut) => shortcut.key)).toEqual([
      'k',
      't',
      'c',
      'f',
      '/',
      'Escape',
      '?',
    ])
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    KANBAN_SHORTCUTS.forEach((shortcut) => shortcut.action())
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })
})

describe('useSwimLanes', () => {
  const leads = [
    kanbanLead({ id: 'l1', assignedUserId: 'u1', assignedUserName: 'Ada', stageId: 's1', probability: 90 }),
    kanbanLead({ id: 'l2', assignedUserId: 'u2', assignedUserName: 'Grace', stageId: 's1', probability: 20 }),
  ]

  it('starts with no lanes and can switch grouping type', () => {
    const { result } = renderHook(() => useSwimLanes(leads, columns))

    expect(result.current.swimLaneType).toBe('none')
    expect(result.current.swimLanes).toEqual([])
    expect(result.current.config.enabled).toBe(false)

    act(() => {
      result.current.setSwimLaneType('assignee')
    })

    expect(result.current.swimLaneType).toBe('assignee')
    expect(result.current.config.enabled).toBe(true)
    expect(result.current.swimLanes.length).toBeGreaterThan(0)
    expect(result.current.getLeadsForColumn('s1', result.current.swimLanes[0]!.group.id).length).toBeGreaterThan(0)
  })

  it('groups by priority and status', () => {
    const { result } = renderHook(() =>
      useSwimLanes(leads, columns, { initialType: 'priority' })
    )
    expect(result.current.swimLanes.some((lane) => lane.group.id.startsWith('priority-'))).toBe(true)

    act(() => {
      result.current.setSwimLaneType('status')
    })
    expect(result.current.swimLanes.some((lane) => lane.leads.includes('l1'))).toBe(true)
  })

  it('toggles collapse state and honors collapseByDefault', () => {
    const { result } = renderHook(() =>
      useSwimLanes(leads, columns, { initialType: 'assignee', collapseByDefault: true })
    )

    expect(result.current.swimLanes.every((lane) => lane.group.isCollapsed)).toBe(true)
    expect(result.current.config.collapseByDefault).toBe(true)

    const laneId = result.current.swimLanes[0]!.group.id
    act(() => {
      result.current.toggleLaneCollapse(laneId)
    })
    expect(result.current.collapsedLanes.has(laneId)).toBe(true)

    act(() => {
      result.current.toggleLaneCollapse(laneId)
    })
    expect(result.current.collapsedLanes.has(laneId)).toBe(false)
  })

  it('returns no leads when the lane id is unknown', () => {
    const { result } = renderHook(() =>
      useSwimLanes(leads, columns, { initialType: 'assignee' })
    )
    expect(result.current.getLeadsForColumn('s1', 'missing')).toEqual([])
  })
})

describe('useKeyboardNavigation', () => {
  it('moves focus with arrows, wraps, and selects with Enter', () => {
    const onSelect = jest.fn()
    const { result } = renderHook(() =>
      useKeyboardNavigation(3, { initialIndex: 0, onSelect, wrap: true })
    )

    const first = document.createElement('button')
    const second = document.createElement('button')
    const third = document.createElement('button')
    document.body.append(first, second, third)
    act(() => {
      result.current.setItemRef(0)(first)
      result.current.setItemRef(1)(second)
      result.current.setItemRef(2)(third)
    })

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    })
    expect(result.current.focusedIndex).toBe(1)

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    })
    expect(result.current.focusedIndex).toBe(0)

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    })
    expect(result.current.focusedIndex).toBe(2)

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }))
    })
    expect(onSelect).toHaveBeenCalledWith(2)

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: ' ' }))
    })
    expect(onSelect).toHaveBeenCalledTimes(2)

    act(() => {
      result.current.focusItem(1)
    })
    expect(result.current.focusedIndex).toBe(1)

    act(() => {
      result.current.focusItem(-1)
      result.current.setFocusedIndex(0)
    })
    expect(result.current.focusedIndex).toBe(0)

    first.remove()
    second.remove()
    third.remove()
  })

  it('ignores keys when disabled or when there are no items', () => {
    const onSelect = jest.fn()
    const disabled = renderHook(() =>
      useKeyboardNavigation(2, { enabled: false, initialIndex: 0, onSelect })
    )
    act(() => {
      disabled.result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    })
    expect(disabled.result.current.focusedIndex).toBe(0)

    const empty = renderHook(() => useKeyboardNavigation(0, { onSelect }))
    act(() => {
      empty.result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }))
    })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('does not wrap when wrap is false and supports horizontal arrows', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation(2, { initialIndex: 0, wrap: false, orientation: 'horizontal' })
    )

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    })
    expect(result.current.focusedIndex).toBe(0)

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    })
    expect(result.current.focusedIndex).toBe(1)

    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    })
    expect(result.current.focusedIndex).toBe(1)
  })

  it('does not select when nothing is focused', () => {
    const onSelect = jest.fn()
    const { result } = renderHook(() => useKeyboardNavigation(2, { onSelect }))
    act(() => {
      result.current.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }))
    })
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('useFocusTrap', () => {
  it('traps tab focus inside the container and restores previous focus', () => {
    const outside = document.createElement('button')
    outside.textContent = 'outside'
    document.body.appendChild(outside)
    outside.focus()

    const Trap = ({ active }: { active: boolean }) => {
      const ref = useFocusTrap<HTMLDivElement>(active)
      return React.createElement(
        'div',
        { ref },
        React.createElement('button', { type: 'button' }, 'first'),
        React.createElement('button', { type: 'button' }, 'last')
      )
    }

    const { rerender, unmount } = render(React.createElement(Trap, { active: true }))
    const buttons = document.querySelectorAll('button')
    const first = buttons[1] as HTMLButtonElement
    const last = buttons[2] as HTMLButtonElement
    expect(document.activeElement).toBe(first)

    last.focus()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    })
    expect(document.activeElement).toBe(first)

    first.focus()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    })
    expect(document.activeElement).toBe(last)

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    rerender(React.createElement(Trap, { active: false }))
    unmount()
    outside.remove()
  })

  it('prevents tab when the container has no focusable elements', () => {
    const Trap = () => {
      const ref = useFocusTrap<HTMLDivElement>(true)
      return React.createElement('div', { ref }, React.createElement('span', null, 'none'))
    }
    render(React.createElement(Trap))
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    const prevented = !document.dispatchEvent(event)
    expect(prevented || event.defaultPrevented).toBe(true)
  })
})

describe('useEscapeKey', () => {
  it('calls the handler on Escape when enabled', () => {
    const onEscape = jest.fn()
    renderHook(() => useEscapeKey(onEscape, true))

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(onEscape).toHaveBeenCalledTimes(1)

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    })
    expect(onEscape).toHaveBeenCalledTimes(1)
  })

  it('does not listen when disabled', () => {
    const onEscape = jest.fn()
    renderHook(() => useEscapeKey(onEscape, false))
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(onEscape).not.toHaveBeenCalled()
  })
})

describe('useRovingTabIndex', () => {
  it('moves horizontally with arrows, Home, and End', () => {
    const { result } = renderHook(() => useRovingTabIndex(3, { defaultIndex: 0, orientation: 'horizontal', loop: true }))
    const items = [0, 1, 2].map(() => document.createElement('button'))
    items.forEach((item) => document.body.appendChild(item))
    act(() => {
      items.forEach((item, index) => result.current.setItemRef(index)(item))
    })

    expect(result.current.getTabIndex(0)).toBe(0)
    expect(result.current.getTabIndex(1)).toBe(-1)

    const right = { key: 'ArrowRight', preventDefault: jest.fn() } as unknown as React.KeyboardEvent
    act(() => {
      result.current.handleKeyDown(0)(right)
    })
    expect(result.current.activeIndex).toBe(1)

    const left = { key: 'ArrowLeft', preventDefault: jest.fn() } as unknown as React.KeyboardEvent
    act(() => {
      result.current.handleKeyDown(0)(left)
    })
    expect(result.current.activeIndex).toBe(2)

    const home = { key: 'Home', preventDefault: jest.fn() } as unknown as React.KeyboardEvent
    act(() => {
      result.current.handleKeyDown(2)(home)
    })
    expect(result.current.activeIndex).toBe(0)

    const end = { key: 'End', preventDefault: jest.fn() } as unknown as React.KeyboardEvent
    act(() => {
      result.current.handleKeyDown(0)(end)
    })
    expect(result.current.activeIndex).toBe(2)

    const unrelated = { key: 'a', preventDefault: jest.fn() } as unknown as React.KeyboardEvent
    act(() => {
      result.current.handleKeyDown(2)(unrelated)
    })
    expect(result.current.activeIndex).toBe(2)

    items.forEach((item) => item.remove())
  })

  it('uses vertical arrows and does not loop when loop is false', () => {
    const { result } = renderHook(() =>
      useRovingTabIndex(2, { defaultIndex: 0, orientation: 'vertical', loop: false })
    )

    const up = { key: 'ArrowUp', preventDefault: jest.fn() } as unknown as React.KeyboardEvent
    act(() => {
      result.current.handleKeyDown(0)(up)
    })
    expect(result.current.activeIndex).toBe(0)

    const down = { key: 'ArrowDown', preventDefault: jest.fn() } as unknown as React.KeyboardEvent
    act(() => {
      result.current.handleKeyDown(1)(down)
    })
    expect(result.current.activeIndex).toBe(0)

    act(() => {
      result.current.setActiveIndex(1)
    })
    expect(result.current.activeIndex).toBe(1)
  })
})

describe('useAriaLive', () => {
  it('announces a message after a short delay', () => {
    jest.useFakeTimers()
    const { result } = renderHook(() => useAriaLive())

    expect(result.current.LiveRegion()).toBeNull()

    act(() => {
      result.current.announce('Saved', 'assertive')
    })
    act(() => {
      jest.advanceTimersByTime(100)
    })

    const region = result.current.LiveRegion()
    expect(region).not.toBeNull()
    if (region === null) {
      throw new Error('Expected live region to render after announce')
    }
    const { getByRole } = render(region)
    expect(getByRole('status')).toHaveTextContent('Saved')
    expect(getByRole('status')).toHaveAttribute('aria-live', 'assertive')
    jest.useRealTimers()
  })
})

describe('useAutoFocus', () => {
  it('focuses the referenced element after the delay', () => {
    jest.useFakeTimers()
    const Focused = ({ enabled }: { enabled: boolean }) => {
      const ref = useAutoFocus<HTMLInputElement>(enabled, 20)
      return React.createElement('input', { ref, 'data-testid': 'auto' })
    }
    const { getByTestId, rerender } = render(React.createElement(Focused, { enabled: true }))
    act(() => {
      jest.advanceTimersByTime(20)
    })
    expect(document.activeElement).toBe(getByTestId('auto'))

    rerender(React.createElement(Focused, { enabled: false }))
    jest.useRealTimers()
  })
})

describe('usePrefersReducedMotion', () => {
  it('reads the media query and reacts to changes', () => {
    const listeners: Array<(event: MediaQueryListEvent) => void> = []
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.push(listener)
      },
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }))

    const { result } = renderHook(() => usePrefersReducedMotion())
    expect(result.current).toBe(true)

    act(() => {
      listeners[0]?.({ matches: false } as MediaQueryListEvent)
    })
    expect(result.current).toBe(false)
  })
})

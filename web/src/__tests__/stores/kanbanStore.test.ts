import { useKanbanStore } from '@/stores/kanbanStore'

describe('kanbanStore', () => {
  beforeEach(() => {
    useKanbanStore.setState({
      selectedLeads: [],
      collapsedLanes: [],
      isMultiSelectMode: false,
    })
  })

  it('toggles lead selection and multi-select mode', () => {
    const store = useKanbanStore.getState()
    store.toggleLeadSelection('lead-1')
    expect(useKanbanStore.getState().selectedLeads).toEqual(['lead-1'])
    store.toggleLeadSelection('lead-1')
    expect(useKanbanStore.getState().selectedLeads).toEqual([])
    store.selectAll(['a', 'b'])
    expect(useKanbanStore.getState().selectedLeads).toEqual(['a', 'b'])
    store.clearSelections()
    expect(useKanbanStore.getState().selectedLeads).toEqual([])
    store.setMultiSelectMode(true)
    expect(useKanbanStore.getState().isMultiSelectMode).toBe(true)
  })

  it('updates customization, swim lanes, and filters', () => {
    const store = useKanbanStore.getState()
    store.setCustomization({ cardSize: 'small' })
    expect(useKanbanStore.getState().customization.cardSize).toBe('small')
    store.setSwimLaneType('priority')
    expect(useKanbanStore.getState().swimLaneType).toBe('priority')
    store.toggleLaneCollapse('lane-1')
    expect(useKanbanStore.getState().collapsedLanes).toContain('lane-1')
    store.setFilters({ searchTerm: 'acme' })
    expect(useKanbanStore.getState().filters).toEqual({ searchTerm: 'acme' })
    store.selectMultiple(['x'])
    expect(useKanbanStore.getState().selectedLeads).toEqual(['x'])
  })
})

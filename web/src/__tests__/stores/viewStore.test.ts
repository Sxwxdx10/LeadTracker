import { useViewStore } from '@/stores/viewStore'

describe('viewStore', () => {
  it('updates the current view and preferences', () => {
    const store = useViewStore.getState()
    store.setCurrentView('table')
    expect(useViewStore.getState().currentView).toBe('table')
    store.updatePreferences({
      tablePreferences: {
        columns: [],
        visibleColumns: ['title'],
        sortColumns: [],
        rowHeight: 'normal',
        showRowNumbers: false,
        autoSave: true,
      },
    })
    expect(useViewStore.getState().preferences.tablePreferences?.visibleColumns).toEqual(['title'])
    store.resetPreferences()
    expect(useViewStore.getState().preferences.kanbanPreferences?.cardSize).toBe('medium')
  })
})

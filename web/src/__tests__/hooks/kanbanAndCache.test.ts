import { renderHook, act, waitFor } from '@testing-library/react'
import {
  createVirtualColumns,
  formatCurrency,
  formatDays,
  formatPercentage,
  getLeadsForStage,
  getStageById,
  transformLeadToKanbanLead,
  transformStatsToKanbanMetrics,
} from '@/hooks/useKanban'
import { useCache, cacheUtils } from '@/hooks/useCache'
import { useFilterPanel } from '@/hooks/useFilterPanel'
import { Lead } from '@/types/lead'

const lead: Lead = {
  id: '1',
  title: 'Deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  status: 'Open',
  stageId: 's1',
  organizationId: 'org',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-02T00:00:00Z',
  estimatedValue: 1000,
  probability: 40,
}

describe('kanban helpers and cache hooks', () => {
  it('transforms leads, columns, and metrics', () => {
    const kanbanLead = transformLeadToKanbanLead(lead)
    expect(kanbanLead.contactName).toBe('Ada Lovelace')
    const columns = createVirtualColumns([lead], [
      { id: 's1', name: 'New', order: 1, organizationId: 'org', isWonStage: false, isLostStage: false },
      { id: 'won', name: 'Won', order: 2, organizationId: 'org', isWonStage: true, isLostStage: false },
    ])
    expect(columns.length).toBeGreaterThan(0)
    expect(getLeadsForStage([kanbanLead], 's1')).toHaveLength(1)
    expect(getStageById(columns, columns[0]!.id)?.id).toBe(columns[0]!.id)
    expect(formatCurrency(10)).toBe('10,00\u00a0$')
    expect(formatPercentage(10.2)).toBe('10%')
    expect(formatDays(2)).toBe('2 jours')
    const metrics = transformStatsToKanbanMetrics({
      totalLeads: 2,
      openLeads: 1,
      qualifiedLeads: 0,
      wonLeads: 1,
      totalValue: 1000,
      inProgressLeads: 0,
      wonValue: 600,
      potentialValue: 700,
      averageDealSize: 500,
      conversionRate: 50,
      lostLeads: 0,
    })
    expect(metrics).toMatchObject({ totalLeads: 2, wonValue: 600, potentialValue: 700, averageDealSize: 500 })
    expect(metrics.averageSalesCycle).toBeUndefined()
  })

  it('loads and caches fetched data', async () => {
    const fetcher = jest.fn().mockResolvedValue({ ok: true })
    const { result } = renderHook(() => useCache('lead-cache', fetcher))
    await waitFor(() => expect(result.current.data).toEqual({ ok: true }))
    expect(fetcher).toHaveBeenCalled()
    cacheUtils.clear?.()
  })

  it('opens the filter panel and updates search', () => {
    const { result } = renderHook(() => useFilterPanel())
    act(() => {
      result.current.openPanel()
      result.current.updateFilter('searchTerm', 'acme')
    })
    expect(result.current.isOpen).toBe(true)
    expect(result.current.filters.searchTerm).toBe('acme')
    act(() => {
      result.current.closePanel()
      result.current.resetFilters()
    })
    expect(result.current.isOpen).toBe(false)
  })
})

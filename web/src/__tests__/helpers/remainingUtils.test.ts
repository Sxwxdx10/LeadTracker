import {
  createSwimLaneGrouping,
  getLeadsForColumnInLane,
  groupByAssignee,
  groupByPriority,
  groupByStatus,
} from '@/utils/swimLaneGrouping'
import { getStageFilterOptions } from '@/utils/kanbanFilterUtils'
import {
  debounce,
  memoize,
  throttle,
  batchUpdates,
  PerformanceMonitor,
} from '@/utils/performance'
import {
  formatDateForScreenReader,
  getAccessibleLabel,
  prefersReducedMotion,
} from '@/utils/accessibility'
import {
  generateA11yId,
  getContrastRatio,
  meetsContrastRequirements,
} from '@/lib/accessibility'
import {
  convertToGoogleSheetsCsvUrl,
  isValidGoogleSheetsUrl,
  autoDetectColumnMapping,
} from '@/lib/googleSheetsService'
import { normalizePhoneNumber, validateExtractedLead } from '@/lib/ocrService'
import { checkColorPair, generateContrastReport } from '@/lib/contrast-checker'
import { KanbanLead, KanbanColumn } from '@/types/kanban'
import { Lead, Stage } from '@/types/lead'

const kanbanLead = (overrides: Partial<KanbanLead> = {}): KanbanLead => ({
  id: '1',
  title: 'Deal',
  status: 'Open',
  stageId: 'stage-1',
  createdAt: '2024-01-01T00:00:00Z',
  stageEnteredAt: '2024-01-01T00:00:00Z',
  probability: 50,
  taskCount: 0,
  completedTaskCount: 0,
  isOverdue: false,
  ...overrides,
})

const column: KanbanColumn = {
  id: 'stage-1',
  name: 'New',
  color: '#000',
  order: 1,
  isActive: true,
  isWonStage: false,
  isLostStage: false,
  leadCount: 1,
  totalValue: 0,
  potentialValue: 0,
  averageTimeInStageDays: 0,
}

describe('remaining utilities', () => {
  it('groups kanban leads into swim lanes', () => {
    const leads = [
      kanbanLead({ id: '1', assignedUserId: 'u1', assignedUserName: 'Ada', status: 'Open', probability: 80 }),
      kanbanLead({ id: '2', assignedUserId: 'u1', assignedUserName: 'Ada', status: 'Won', probability: 20 }),
    ]
    expect(groupByAssignee(leads, [column])).toHaveLength(1)
    expect(groupByPriority(leads).length).toBeGreaterThan(0)
    expect(groupByStatus(leads).length).toBeGreaterThan(0)
    const lanes = createSwimLaneGrouping('assignee', leads, [column])
    expect(lanes.length).toBeGreaterThan(0)
    expect(getLeadsForColumnInLane(leads, 'stage-1', lanes[0]!.leads).length).toBeGreaterThan(0)
  })

  it('builds stage filter option counts', () => {
    const stages: Stage[] = [{ id: 'stage-1', name: 'New', order: 1, organizationId: 'org-1' }]
    const leads: Lead[] = [{
      id: '1', title: 'Deal', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com',
      status: 'Open', stageId: 'stage-1', organizationId: 'org-1', createdAt: '2024-01-01', updatedAt: '2024-01-01',
    }]
    expect(getStageFilterOptions(stages, leads)[0]?.count).toBe(1)
  })

  it('debounces, throttles, and memoizes functions', () => {
    jest.useFakeTimers()
    const debounced = jest.fn()
    const wrapped = debounce(debounced, 20)
    wrapped()
    wrapped()
    jest.advanceTimersByTime(20)
    expect(debounced).toHaveBeenCalledTimes(1)

    const throttledFn = jest.fn()
    const throttled = throttle(throttledFn, 20)
    throttled()
    throttled()
    expect(throttledFn).toHaveBeenCalledTimes(1)

    const memoized = memoize((value: number) => value * 2)
    expect(memoized(3)).toBe(6)
    expect(memoized(3)).toBe(6)
    expect(batchUpdates([() => 1, () => 2])).toEqual([1, 2])
    const monitor = new PerformanceMonitor()
    const stop = monitor.start('work')
    stop()
    expect(monitor.getAverage('work')).toBeGreaterThanOrEqual(0)
    jest.useRealTimers()
  })

  it('exposes accessibility helpers', () => {
    expect(getAccessibleLabel('Save', 'lead')).toBe('Enregistrer lead')
    expect(formatDateForScreenReader('2024-01-15')).toBeTruthy()
    expect(typeof prefersReducedMotion()).toBe('boolean')
    expect(generateA11yId('field')).toMatch(/^field-/)
    expect(getContrastRatio('#000000', '#ffffff')).toBeGreaterThan(1)
    expect(meetsContrastRequirements('#000000', '#ffffff')).toBe(true)
  })

  it('validates sheet URLs, phones, and extracted leads', () => {
    expect(isValidGoogleSheetsUrl('https://docs.google.com/spreadsheets/d/abc123/edit')).toBe(true)
    expect(convertToGoogleSheetsCsvUrl('https://docs.google.com/spreadsheets/d/abc123/edit')).toContain('abc123')
    expect(autoDetectColumnMapping(['Email', 'First Name']).Email).toBe('email')
    expect(normalizePhoneNumber('5145551212')).toBe('+15145551212')
    expect(validateExtractedLead({ confidence: 0.2, fieldConfidence: {} }).isValid).toBe(false)
    expect(checkColorPair({ name: 'body', foreground: '#000000', background: '#ffffff', usage: 'text' }).passesNormal).toBe(true)
    expect(generateContrastReport().length).toBeGreaterThan(0)
  })
})

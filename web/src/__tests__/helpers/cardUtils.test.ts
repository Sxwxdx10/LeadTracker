import {
  calculateGroupMetrics,
  calculatePriority,
  formatCurrency,
  formatDays,
  formatPercentage,
  getCardColor,
  getInitials,
  getPriorityBadgeVariant,
  getPriorityColor,
  getRelativeTime,
  getStatusColor,
  getTaskProgress,
  getUrgencyLevel,
  groupLeadsByField,
  isLeadOverdue,
} from '@/utils/cardUtils'
import { KanbanLead } from '@/types/kanban'

const lead = (overrides: Partial<KanbanLead> = {}): KanbanLead => ({
  id: '1',
  title: 'Deal',
  contactName: 'Ada Lovelace',
  email: 'ada@example.com',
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

describe('cardUtils', () => {
  it('builds initials from a full name', () => {
    expect(getInitials('Ada Lovelace')).toBe('AL')
    expect(getInitials()).toBe('')
  })

  it('maps priority and status to colors', () => {
    expect(getPriorityColor('high')).toBe('#EF4444')
    expect(getPriorityColor('medium')).toBe('#F59E0B')
    expect(getPriorityColor()).toBe('#3B82F6')
    expect(getStatusColor('Won')).toBe('#10B981')
    expect(getStatusColor('Lost')).toBe('#EF4444')
    expect(getStatusColor('Unknown')).toBe('#3B82F6')
  })

  it('prefers an explicit lead color', () => {
    expect(getCardColor(lead({ color: '#111111', priority: 'high' }))).toBe('#111111')
    expect(getCardColor(lead({ priority: 'high' }))).toBe('#EF4444')
  })

  it('calculates task progress and formats values', () => {
    expect(getTaskProgress(lead({ taskCount: 0 }))).toBe(0)
    expect(getTaskProgress(lead({ taskCount: 4, completedTaskCount: 1 }))).toBe(25)
    expect(formatPercentage(12.6)).toBe('13%')
    expect(formatCurrency(10)).toBe('10,00\u00a0$')
    expect(formatDays(0.5)).toBe('< 1 jour')
    expect(formatDays(1)).toBe('1 jour')
    expect(formatDays(3.2)).toBe('3 jours')
  })

  it('detects overdue leads and priority badges', () => {
    expect(isLeadOverdue(lead({ isOverdue: true, status: 'Open' }))).toBe(true)
    expect(isLeadOverdue(lead({ isOverdue: true, status: 'Won' }))).toBe(false)
    expect(getPriorityBadgeVariant(80)).toBe('default')
    expect(getPriorityBadgeVariant(50)).toBe('secondary')
    expect(getPriorityBadgeVariant(10)).toBe('outline')
  })

  it('derives priority from explicit value or probability', () => {
    expect(calculatePriority(lead({ priority: 'low' }))).toBe('low')
    expect(calculatePriority(lead({ probability: 80 }))).toBe('high')
    expect(calculatePriority(lead({ estimatedValue: 20000 }))).toBe('medium')
    expect(calculatePriority(lead({ probability: 10, estimatedValue: 100 }))).toBe('low')
  })

  it('formats relative time and urgency', () => {
    expect(getRelativeTime()).toBe('')
    expect(getRelativeTime(new Date().toISOString())).toBe("À l'instant")
    expect(getUrgencyLevel(lead())).toBe('low')
    expect(getUrgencyLevel(lead({ expectedCloseDate: '2000-01-01' }))).toBe('critical')
  })

  it('groups leads and calculates metrics', () => {
    const grouped = groupLeadsByField(
      [lead({ status: 'Open' }), lead({ id: '2', status: 'Won' })],
      'status'
    )
    expect(grouped.Open).toHaveLength(1)
    expect(grouped.Won).toHaveLength(1)

    const metrics = calculateGroupMetrics([
      lead({ estimatedValue: 100, probability: 50 }),
      lead({ id: '2', estimatedValue: 50, probability: 100 }),
    ])
    expect(metrics.count).toBe(2)
    expect(metrics.totalValue).toBe(150)
    expect(metrics.potentialValue).toBe(100)
    expect(metrics.averageProbability).toBe(75)
  })
})

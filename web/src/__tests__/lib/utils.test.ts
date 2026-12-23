import { cn, formatCurrency, formatDate, formatDateTime } from '@/lib/utils'

describe('lib/utils', () => {
  it('merges class names', () => {
    expect(cn('px-2', 'px-4')).toContain('px-4')
  })

  it('formats dates and currency', () => {
    expect(formatDate()).toBe('-')
    expect(formatDate('2024-01-15T00:00:00Z')).toContain('2024')
    expect(formatDateTime()).toBe('-')
    expect(formatDateTime('2024-01-15T12:30:00Z')).toContain('2024')
    expect(formatCurrency()).toBe('-')
    expect(formatCurrency(12)).toContain('12')
  })
})

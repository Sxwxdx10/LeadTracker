import { inOneWeek, moveDueDate, nextWorkingDay, toDueDate } from '@/lib/dueDate'

describe('postponing', () => {
  it.each([
    ['a Tuesday', new Date(2027, 0, 5), '2027-01-06', '2027-01-12'],
    ['a Friday', new Date(2027, 0, 8), '2027-01-11', '2027-01-15'],
    ['the end of a year', new Date(2026, 11, 31), '2027-01-01', '2027-01-07'],
  ])('from %s', (_, today, next, week) => {
    expect(nextWorkingDay(today)).toBe(next)
    expect(inOneWeek(today)).toBe(week)
  })

  it('keeps the time of a task that has one, and the whole day of one that has none', () => {
    expect(moveDueDate(toDueDate('2027-01-05', '09:05'), '2027-01-12')).toBe(toDueDate('2027-01-12', '09:05'))
    expect(moveDueDate(toDueDate('2027-01-05'), '2027-01-12')).toBe(toDueDate('2027-01-12'))
  })
})

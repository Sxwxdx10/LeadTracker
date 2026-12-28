import { stageColor } from '@/lib/stageColor'
import { formatDue } from '@/lib/taskLabels'
import { formatPhoneNumber } from '@/lib/utils'

const plain = (text: string) => text.replace(/\s/g, ' ')
const now = new Date(2027, 0, 13, 10, 0)
const at = (day: number, hour = 23, minute = 59, month = 0, year = 2027) => plain(formatDue(new Date(year, month, day, hour, minute).toISOString(), now))

it('says when a task is due in the fewest words', () => {
  expect(at(12)).toBe('Hier')
  expect(at(13)).toBe("Aujourd'hui")
  expect(at(13, 14, 30)).toBe("Aujourd'hui, 14 h 30")
  expect(at(14)).toBe('Demain')
  expect(at(15)).toBe('ven. 15 janv.')
  expect(at(15, 23, 59, 0, 2028)).toContain('2028')
})

it('writes the phone numbers of here the way people do, and leaves the others', () => {
  expect(formatPhoneNumber('+15145550119')).toBe('514 555-0119')
  expect(formatPhoneNumber('+33612345678')).toBe('+33612345678')
  expect(formatPhoneNumber('')).toBe('')
})

it('gives a stage the colors of the app, unless the organization chose its own', () => {
  expect(stageColor({ color: '#3b82f6' })).toBe('#93a199')
  expect(stageColor({ color: '#123456' })).toBe('#123456')
  expect(stageColor({ isWonStage: true })).toBe('#065f46')
  expect(stageColor({ isLostStage: true })).toBe('#b4532a')
  expect(stageColor({})).toBe('#93a199')
})

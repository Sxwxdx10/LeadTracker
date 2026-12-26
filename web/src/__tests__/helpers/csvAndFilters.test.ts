import { downloadCsv, exportLeadsToCsv, leadsToCsv } from '@/utils/csvExport'
import { mapStageFilterToKanbanLogic } from '@/utils/kanbanFilterUtils'
import { Lead, Stage } from '@/types/lead'

const lead = (overrides: Partial<Lead> = {}): Lead => ({
  id: '1',
  title: 'Deal, "VIP"',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  status: 'Open',
  stageId: 'stage-1',
  organizationId: 'org-1',
  createdAt: '2024-01-15T00:00:00Z',
  updatedAt: '2024-01-16T00:00:00Z',
  ...overrides,
})

describe('csvExport', () => {
  it('escapes commas and quotes in lead rows', () => {
    const csv = leadsToCsv([lead({ estimatedValue: 1200, probability: 40 })])
    expect(csv).toContain('ID,Titre')
    expect(csv).toContain('"Deal, ""VIP"""')
    expect(csv).toContain('"1\u00a0200,00\u00a0$"')
  })

  it('downloads a CSV blob', () => {
    const createObjectURL = jest.fn(() => 'blob:csv')
    const revokeObjectURL = jest.fn()
    Object.defineProperty(URL, 'createObjectURL', { writable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { writable: true, value: revokeObjectURL })
    const click = jest.fn()
    jest.spyOn(document, 'createElement').mockReturnValue({
      setAttribute: jest.fn(),
      click,
      style: {},
    } as unknown as HTMLAnchorElement)
    jest.spyOn(document.body, 'appendChild').mockImplementation((node) => node)
    jest.spyOn(document.body, 'removeChild').mockImplementation((node) => node)

    downloadCsv('a,b', 'leads.csv')
    exportLeadsToCsv([lead()], 'custom.csv')

    expect(createObjectURL).toHaveBeenCalled()
    expect(click).toHaveBeenCalled()
    expect(revokeObjectURL).toHaveBeenCalled()
  })
})

describe('kanbanFilterUtils', () => {
  const stages: Stage[] = [
    { id: 'stage-1', name: 'New', order: 1, organizationId: 'org-1' },
    { id: 'won', name: 'Won', order: 2, organizationId: 'org-1', isWonStage: true },
    { id: 'lost', name: 'Lost', order: 3, organizationId: 'org-1', isLostStage: true },
  ]

  it('returns all leads when no stage filter is set', () => {
    const leads = [lead()]
    expect(mapStageFilterToKanbanLogic([], stages, leads)).toEqual(leads)
  })

  it('keeps open leads in their stage and won leads in the won column', () => {
    const leads = [
      lead({ id: 'open', status: 'Open', stageId: 'stage-1' }),
      lead({ id: 'won', status: 'Won', stageId: 'stage-1' }),
      lead({ id: 'lost', status: 'Lost', stageId: 'stage-1' }),
    ]

    expect(mapStageFilterToKanbanLogic(['stage-1'], stages, leads).map((item) => item.id)).toEqual(['open'])
    expect(mapStageFilterToKanbanLogic(['won'], stages, leads).map((item) => item.id)).toEqual(['won'])
    expect(mapStageFilterToKanbanLogic(['lost'], stages, leads).map((item) => item.id)).toEqual(['lost'])
  })
})

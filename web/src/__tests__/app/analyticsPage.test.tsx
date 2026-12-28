import userEvent from '@testing-library/user-event'
import { unzipSync, strFromU8 } from 'fflate'
import { render, screen, waitFor, within } from '@/__tests__/utils/test-utils'
import AnalyticsPage from '@/app/analytics/page'
import { exportReport } from '@/app/analytics/exportReport'
import { isInterval } from '@/app/analytics/components/ReportFilters'
import { buildReport, formatTrendPeriod } from '@/app/analytics/report'
import apiClient from '@/lib/api'
import { loadLanguage, setCurrentLanguage } from '@/lib/i18n'
import { downloadFile } from '@/utils/csvExport'
import type { AnalyticsResponse, ConversionFunnelData } from '@/types/analytics'

let address = new URLSearchParams()
const mockReplace = jest.fn()
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  usePathname: () => '/analytics',
  useSearchParams: () => address,
}))
jest.mock('@/lib/api', () => ({ __esModule: true, default: { get: jest.fn() } }))
jest.mock('@/utils/csvExport', () => ({ ...jest.requireActual('@/utils/csvExport'), downloadFile: jest.fn() }))

const get = apiClient.get as jest.Mock
const saved = downloadFile as jest.Mock

const stage = (name: string, order: number, kind: ConversionFunnelData['kind'], value: number, reached: number | null) =>
  ({ stage: name, stageId: `stage-${order}`, kind, value, percentage: value * 10, reached, color: '#000000', order })

const report: AnalyticsResponse = {
  startDate: '2026-11-29',
  endDate: '2026-12-28',
  users: [{ id: 'u1', name: 'Ada Lovelace' }, { id: 'u2', name: 'Łukasz Nowak' }],
  globalMetrics: { totalLeads: 10, totalConversions: 3, totalRevenue: 8000.5, avgConversionRate: 20 },
  conversionFunnel: [stage('Gagné', 1, 'won', 2, 2), stage('Nouveau', 2, 'open', 3, 10), stage('Proposition', 3, 'open', 4, 6), stage('Perdu', 4, 'lost', 1, null)],
  sourceAnalysis: [
    { source: '=HYPERLINK("x");1', leads: 0, conversions: 1, revenue: 6000.375, conversionRate: 0 },
    { source: '', leads: 10, conversions: 2, revenue: 2000.125, conversionRate: 20 },
  ],
  userPerformance: [
    { userId: 'u2', userName: 'Łukasz Nowak', leads: 6, conversions: 3, revenue: 8000.5, conversionRate: 33.3, avgDealSize: 2666.83, avgSalesCycle: 4.5 },
    { userId: '', userName: '', leads: 4, conversions: 0, revenue: 0, conversionRate: 0, avgDealSize: 0, avgSalesCycle: 0 },
  ],
  temporalTrends: [
    { period: '2026-12-01', unit: 'day', leads: 10, conversions: 3, revenue: 8000.5, conversionRate: 20, avgDealSize: 2666.83 },
    { period: '2026-12-02', unit: 'day', leads: 0, conversions: 0, revenue: 0, conversionRate: 0, avgDealSize: 0 },
  ],
}

const plain = (text: string | null) => (text ?? '').replace(/[\u00a0\u202f]/g, ' ')
const cells = (table: HTMLElement) =>
  within(table).getAllByRole('row').slice(1).map((row) => [...row.children].map((cell) => plain(cell.textContent)))

beforeEach(() => {
  jest.clearAllMocks()
  address = new URLSearchParams()
  get.mockResolvedValue({ data: report })
})

describe('the statistics page', () => {
  it('shows the totals and how far the leads went, the sale last, with links to them', async () => {
    render(<AnalyticsPage />)

    const funnel = await screen.findByRole('region', { name: 'Parcours des leads' })
    expect(screen.getByText('Du 29 novembre 2026 au 28 décembre 2026')).toBeInTheDocument()
    expect(plain(document.querySelector('dl')!.textContent)).toBe(
      'Nouveaux leads10Ventes3Revenus8 001 $Taux de conversion20 %Part des nouveaux leads déjà gagnés'
    )
    expect(cells(within(funnel).getByRole('table'))).toEqual([
      ['Nouveau', '10', '', '3'],
      ['Proposition', '6', '60 %', '4'],
      ['Gagné', '2', '33 %', '2'],
      ['Perdu', '1'],
    ])
    expect(screen.getAllByTestId('funnel-bar').map((bar) => bar.style.width)).toEqual(['100%', '60%', '20%'])
    expect(screen.getByRole('link', { name: 'Voir les leads : Proposition (4)' })).toHaveAttribute(
      'href', '/leads?dateFrom=2026-11-29&dateTo=2026-12-28&stages=stage-3'
    )
  })

  it.each([
    ['sources', 'Sources', [
      ['=HYPERLINK("x");1', '0', '1', '–', '6 000 $', '75 %'],
      ['Sans source', '10', '2', '20 %', '2 000 $', '25 %'],
    ]],
    ['users', 'Équipe', [
      ['Łukasz Nowak', '6', '3', '33,3 %', '8 001 $', '2 667 $', '4,5 j'],
      ['Non assigné', '4', '0', '0 %', '0 $', '–', '–'],
    ]],
    ['trends', 'Tendances', [
      ['1er déc.', '10', '3', '20 %', '8 001 $'],
      ['2 déc.', '0', '0', '–', '0 $'],
    ]],
  ])('shows the figures of the %s tab', async (view, title, expected) => {
    address = new URLSearchParams({ view })
    render(<AnalyticsPage />)

    expect(cells(await screen.findByRole('table'))).toEqual(expected)
    expect(screen.getByRole('tab', { name: title })).toHaveAttribute('aria-selected', 'true')
  })

  it('asks for what the address says, and puts each choice there', async () => {
    address = new URLSearchParams({ period: 'custom', from: '2026-01-01', to: '2026-01-31', user: 'u1', view: 'users' })
    const user = userEvent.setup()
    render(<AnalyticsPage />)

    expect(await screen.findByRole('link', { name: 'Voir les leads : Łukasz Nowak' })).toHaveAttribute('href', expect.stringContaining('owners=u2'))
    expect(get).toHaveBeenCalledWith('/api/analytics?period=custom&startDate=2026-01-01&endDate=2026-01-31&userId=u1')

    await user.selectOptions(screen.getByLabelText('Leads de'), "Toute l'équipe")
    expect(mockReplace).toHaveBeenLastCalledWith('/analytics?period=custom&from=2026-01-01&to=2026-01-31&view=users', { scroll: false })
    await user.selectOptions(screen.getByLabelText('Leads de'), 'Łukasz Nowak')
    expect(mockReplace).toHaveBeenLastCalledWith(expect.stringContaining('user=u2'), { scroll: false })
    await user.selectOptions(screen.getByLabelText('Période'), '7 derniers jours')
    expect(mockReplace).toHaveBeenLastCalledWith('/analytics?period=7d&user=u1&view=users', { scroll: false })
    await user.click(screen.getByRole('tab', { name: 'Tendances' }))
    expect(mockReplace).toHaveBeenLastCalledWith(expect.stringContaining('view=trends'), { scroll: false })
  })

  it('starts the custom dates from those on the screen, and waits for a real interval', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<AnalyticsPage />)
    await screen.findByRole('region', { name: 'Parcours des leads' })
    await user.selectOptions(screen.getByLabelText('Période'), 'Choisir les dates')
    expect(mockReplace).toHaveBeenLastCalledWith('/analytics?period=custom&from=2026-11-29&to=2026-12-28', { scroll: false })
    unmount()

    address = new URLSearchParams({ period: 'custom', from: '2026-01-01', to: '2026-01-31' })
    render(<AnalyticsPage />)
    mockReplace.mockClear()
    const first = await screen.findByLabelText('Du')
    await user.clear(first)
    await user.type(first, '2026-02-01')
    expect(screen.getByRole('alert')).toHaveTextContent('La première date doit venir avant la dernière.')
    expect(mockReplace).not.toHaveBeenCalled()
    await user.clear(first)
    await user.type(first, '2026-01-10')
    expect(mockReplace).toHaveBeenLastCalledWith('/analytics?period=custom&from=2026-01-10&to=2026-01-31', { scroll: false })
  })

  it.each([
    [{ startDate: '2026-01-01', endDate: '2026-01-01' }, true],
    [{ startDate: '2026-01-02', endDate: '2026-01-01' }, false],
    [{ startDate: '0002-01-01', endDate: '2026-01-01' }, false],
    [{ startDate: '', endDate: '2026-01-01' }, false],
  ])('knows whether %j is an interval', (dates, expected) => expect(isInterval(dates)).toBe(expected))

  it('says when there is nothing, and offers a longer period', async () => {
    get.mockResolvedValue({ data: { ...report, globalMetrics: { totalLeads: 0, totalConversions: 0, totalRevenue: 0, avgConversionRate: 0 }, conversionFunnel: [] } })
    const user = userEvent.setup()
    render(<AnalyticsPage />)

    await user.click(await screen.findByRole('button', { name: 'Voir les 12 derniers mois' }))
    expect(mockReplace).toHaveBeenLastCalledWith('/analytics?period=1y', { scroll: false })
  })

  it('offers to try again after a failure', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    get.mockRejectedValueOnce(new Error('network'))
    const user = userEvent.setup()
    render(<AnalyticsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent("Les données n'ont pas pu être chargées")
    expect(screen.getByRole('button', { name: 'Télécharger en PDF' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('region', { name: 'Parcours des leads' })).toBeInTheDocument()
  })

  it('downloads what it shows', async () => {
    const user = userEvent.setup()
    render(<AnalyticsPage />)
    await screen.findByRole('region', { name: 'Parcours des leads' })

    await user.click(screen.getByRole('button', { name: 'Télécharger en CSV' }))
    await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.any(Blob), 'relansly-statistiques-2026-11-29-2026-12-28.csv'))
  })
})

describe('the files', () => {
  const bytesOf = (blob: Blob) =>
    new Promise<Buffer>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(Buffer.from(new Uint8Array(reader.result as ArrayBuffer)))
      reader.readAsArrayBuffer(blob)
    })
  const fileOf = async (format: 'excel' | 'csv', userId?: string) => {
    await exportReport(report, userId, format)
    return bytesOf(saved.mock.lastCall[0])
  }

  afterEach(() => setCurrentLanguage('fr'))

  it('writes a CSV for a French Excel, where a name cannot be a formula', async () => {
    const lines = (await fileOf('csv', 'u2')).toString().split('\r\n')

    expect(lines.slice(0, 2)).toEqual(['\uFEFFStatistiques', 'Du 29 novembre 2026 au 28 décembre 2026 · Łukasz Nowak'])
    expect(lines).toContain('Nouveaux leads;Ventes;Revenus ($);Taux de conversion (%)')
    expect(lines).toContain('10;3;8000,5;20')
    expect(lines).toContain(`"'=HYPERLINK(""x"");1";0;1;;6000,38;75`)
    expect(lines).toContain('Perdu;;;1')
  })

  it('writes it for an English one', async () => {
    await loadLanguage('en')
    setCurrentLanguage('en')
    const lines = (await fileOf('csv')).toString().split('\r\n')

    expect(lines[1]).toBe('"November 29, 2026 to December 28, 2026 · Whole team"')
    expect(lines).toContain('10,3,8000.5,20')
  })

  it('writes numbers and one sheet per table in the Excel file', async () => {
    const files = unzipSync(await fileOf('excel'))
    const sheets = [...strFromU8(files['xl/workbook.xml']!).matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((match) => match[1])

    expect(sheets).toEqual(['En bref', 'Parcours des leads', 'Sources', 'Équipe', 'Tendances'])
    expect(strFromU8(files['xl/worksheets/sheet1.xml']!)).toContain('<v>8000.5</v>')
  })

  it('names the weeks and the months', () => {
    expect(formatTrendPeriod({ period: '2026-12-07', unit: 'week' })).toBe('Sem. du 7 déc.')
    expect(formatTrendPeriod({ period: '2026-12-01', unit: 'month' })).toBe('déc. 2026')
  })

  it('has no share of a revenue of zero', () => {
    const none = { ...report, globalMetrics: { ...report.globalMetrics, totalRevenue: 0 } }
    expect(buildReport(none).sources.rows[0]?.at(-1)).toBeNull()
  })
})

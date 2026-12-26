import api from '@/lib/api'
import { leadImportApi } from '@/lib/leadImportApi'
import type { CsvMapping, ImportHistory, ImportPreview, ImportResult, SheetMapping } from '@/lib/leadImportApi'

jest.mock('@/lib/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}))

const mockedApi = {
  get: api.get as jest.Mock,
  post: api.post as jest.Mock,
}

const preview: ImportPreview = {
  totalRows: 2,
  validRows: 1,
  duplicateRows: 0,
  previewRows: [
    {
      rowNumber: 1,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      isValid: true,
      validationErrors: [],
      problems: [],
      isDuplicate: false,
    },
  ],
  columns: [{ name: 'Email', field: 'email', sample: 'ada@example.com' }],
  dayFirstIsAGuess: false,
  datesDisagree: false,
  pastDates: 0,
  errors: [],
  warnings: ['Row 2 is missing email'],
}

const importResult: ImportResult = {
  importId: 'imp-1',
  totalProcessed: 2,
  successCount: 1,
  errorCount: 0,
  duplicateCount: 1,
  skippedCount: 0,
  nextStepCount: 0,
  errors: [],
  createdLeadIds: ['lead-1'],
  importedAt: '2024-01-01T00:00:00Z',
}

const csvMapping: CsvMapping = {
  columnMapping: { Email: 'email', 'First Name': 'firstName' },
  skipFirstRow: true,
  delimiter: ',',
  skipDuplicates: true,
}

const sheetMapping: SheetMapping = {
  sheetUrl: 'https://docs.google.com/spreadsheets/d/abc123/edit',
  sheetName: 'Leads',
  range: 'A1:F20',
  columnMapping: { Email: 'email' },
  skipFirstRow: true,
  skipDuplicates: true,
}

describe('leadImportApi', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('previews a CSV and lets the server find the delimiter', async () => {
    const file = new File(['First Name,Email\nAda,ada@example.com'], 'leads.csv', { type: 'text/csv' })
    mockedApi.post.mockResolvedValue({ data: preview })

    const result = await leadImportApi.previewCsv(file, csvMapping)

    expect(result).toEqual(preview)
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/api/lead-import/csv/preview',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    const formData = mockedApi.post.mock.calls[0]?.[1] as FormData
    expect(formData.get('file')).toBe(file)
    expect(formData.get('delimiter')).toBeNull()
    expect(formData.get('skipFirstRow')).toBe('true')
    expect(formData.get('mappingJson')).toBe(JSON.stringify(csvMapping))
  })

  it('previews a CSV without mapping and with custom parse options', async () => {
    const file = new File(['Ada;ada@example.com'], 'leads.csv', { type: 'text/csv' })
    mockedApi.post.mockResolvedValue({ data: preview })

    await leadImportApi.previewCsv(file, undefined, ';', false)

    const formData = mockedApi.post.mock.calls[0]?.[1] as FormData
    expect(formData.get('delimiter')).toBe(';')
    expect(formData.get('skipFirstRow')).toBe('false')
    expect(formData.get('mappingJson')).toBeNull()
  })

  it('imports a CSV with and without mapping', async () => {
    const file = new File(['Ada,ada@example.com'], 'leads.csv', { type: 'text/csv' })
    mockedApi.post.mockResolvedValue({ data: importResult })

    await expect(leadImportApi.importCsv(file, csvMapping)).resolves.toEqual(importResult)
    const mapped = mockedApi.post.mock.calls[0]?.[1] as FormData
    expect(mapped.get('mappingJson')).toBe(JSON.stringify(csvMapping))

    await leadImportApi.importCsv(file)
    const unmapped = mockedApi.post.mock.calls[1]?.[1] as FormData
    expect(unmapped.get('file')).toBe(file)
    expect(unmapped.get('mappingJson')).toBeNull()
    expect(mockedApi.post).toHaveBeenLastCalledWith(
      '/api/lead-import/csv',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
  })

  it('previews and imports Google Sheets', async () => {
    mockedApi.post
      .mockResolvedValueOnce({ data: preview })
      .mockResolvedValueOnce({ data: importResult })

    await expect(
      leadImportApi.previewGoogleSheets(sheetMapping.sheetUrl, sheetMapping)
    ).resolves.toEqual(preview)
    expect(mockedApi.post).toHaveBeenNthCalledWith(1, '/api/lead-import/google-sheets/preview', {
      sheetUrl: sheetMapping.sheetUrl,
      mapping: sheetMapping,
    })

    await expect(
      leadImportApi.importGoogleSheets(sheetMapping.sheetUrl, sheetMapping)
    ).resolves.toEqual(importResult)
    expect(mockedApi.post).toHaveBeenNthCalledWith(2, '/api/lead-import/google-sheets', {
      sheetUrl: sheetMapping.sheetUrl,
      mapping: sheetMapping,
      previewOnly: false,
    })
  })

  it('extracts a lead from a screenshot', async () => {
    const file = new File(['img'], 'card.png', { type: 'image/png' })
    const extracted = {
      firstName: 'Ada',
      email: 'ada@example.com',
      confidence: 0.8,
      fieldConfidence: { email: 0.9 },
    }
    mockedApi.post.mockResolvedValue({ data: extracted })

    await expect(leadImportApi.extractFromScreenshot(file)).resolves.toEqual(extracted)
    const formData = mockedApi.post.mock.calls[0]?.[1] as FormData
    expect(formData.get('file')).toBe(file)
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/api/lead-import/screenshot/extract',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
  })

  it('batch creates leads with default duplicate skipping', async () => {
    mockedApi.post.mockResolvedValue({ data: importResult })
    const leads = [{ firstName: 'Ada', email: 'ada@example.com' }]

    await expect(leadImportApi.batchCreateLeads(leads)).resolves.toEqual(importResult)
    expect(mockedApi.post).toHaveBeenCalledWith('/api/lead-import/batch', {
      leads,
      skipDuplicates: true,
      defaultStageId: undefined,
    })

    await leadImportApi.batchCreateLeads(leads, false, 'stage-1')
    expect(mockedApi.post).toHaveBeenLastCalledWith('/api/lead-import/batch', {
      leads,
      skipDuplicates: false,
      defaultStageId: 'stage-1',
    })
  })

  it('loads import history with default and custom pagination', async () => {
    const history: ImportHistory[] = [
      {
        id: 'imp-1',
        fileName: 'leads.csv',
        source: 'csv',
        status: 'Completed',
        totalRows: 2,
        successCount: 1,
        errorCount: 0,
        duplicateCount: 1,
        importedByUserId: 'user-1',
        importedAt: '2024-01-01T00:00:00Z',
        duration: '00:00:02',
      },
    ]
    mockedApi.get.mockResolvedValue({ data: history })

    await expect(leadImportApi.getImportHistory()).resolves.toEqual(history)
    expect(mockedApi.get).toHaveBeenCalledWith('/api/lead-import/history', {
      params: { page: 1, pageSize: 20 },
    })

    await leadImportApi.getImportHistory(3, 50)
    expect(mockedApi.get).toHaveBeenLastCalledWith('/api/lead-import/history', {
      params: { page: 3, pageSize: 50 },
    })
  })

  it('loads a single import history record by id', async () => {
    const record: ImportHistory = {
      id: 'imp-1',
      fileName: 'leads.csv',
      source: 'csv',
      status: 'Completed',
      totalRows: 2,
      successCount: 1,
      errorCount: 0,
      duplicateCount: 1,
      importedByUserId: 'user-1',
      importedAt: '2024-01-01T00:00:00Z',
      duration: '00:00:02',
    }
    mockedApi.get.mockResolvedValue({ data: record })

    await expect(leadImportApi.getImportHistoryById('imp-1')).resolves.toEqual(record)
    expect(mockedApi.get).toHaveBeenCalledWith('/api/lead-import/history/imp-1')
  })
})

import { createWorker } from 'tesseract.js'
import {
  autoDetectColumnMapping,
  convertRowsToLeads,
  convertToGoogleSheetsCsvUrl,
  fetchGoogleSheetData,
  isValidGoogleSheetsUrl,
  parseCsvFile,
} from '@/lib/googleSheetsService'
import {
  extractLeadFromImage,
  validateCapturedLead,
} from '@/lib/ocrService'
import { normalizePhoneNumber } from '@/lib/leadText'

jest.mock('tesseract.js', () => ({
  __esModule: true,
  OEM: { LSTM_ONLY: 1 },
  createWorker: jest.fn(),
}))

const mockedCreateWorker = createWorker as jest.Mock

describe('ocrService', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, 'error').mockImplementation()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('normalizes Canadian and US phone numbers and rejects invalid values', () => {
    expect(normalizePhoneNumber('')).toBeNull()
    expect(normalizePhoneNumber('5145551212')).toBe('+15145551212')
    expect(normalizePhoneNumber('(514) 555-1212')).toBe('+15145551212')
    expect(normalizePhoneNumber('15145551212')).toBe('+15145551212')
    expect(normalizePhoneNumber('+1 514 555 1212')).toBe('+15145551212')
    expect(normalizePhoneNumber('+1 5551212')).toBeNull()
    expect(normalizePhoneNumber('12345')).toBeNull()
    expect(normalizePhoneNumber('+44 20 7946 0958')).toBe('+442079460958')
    expect(normalizePhoneNumber('+33612345678')).toBe('+33612345678')
  })

  it('normalizes a +1-prefixed number that already contains 10 national digits', () => {
    expect(normalizePhoneNumber('+1 (438) 526-2602')).toBe('+14385262602')
  })

  const image = new File(['img'], 'card.png', { type: 'image/png' })

  it('reads an image in French and English, with its progress and how sure the reader is', async () => {
    const onProgress = jest.fn()
    const terminate = jest.fn()
    const recognize = jest.fn()
    mockedCreateWorker.mockImplementation(async (_languages, _engine, options) => {
      options.logger({ status: 'loading tesseract core', progress: 0.1 })
      recognize.mockImplementation(async () => {
        options.logger({ status: 'recognizing text', progress: 0.42 })
        return { data: { text: 'Ada Lovelace\nCTO\nAnalytical Engines Inc.\nada@example.com\n(514) 555-1212\nwww.analytical.example\n', confidence: 88 } }
      })
      return { recognize, terminate }
    })

    await expect(extractLeadFromImage(image, onProgress)).resolves.toEqual({
      lead: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        jobTitle: 'CTO',
        company: 'Analytical Engines Inc.',
        email: 'ada@example.com',
        phoneNumber: '+15145551212',
        website: 'https://www.analytical.example',
      },
      text: 'Ada Lovelace\nCTO\nAnalytical Engines Inc.\nada@example.com\n(514) 555-1212\nwww.analytical.example',
      confidence: 0.88,
    })
    expect(mockedCreateWorker).toHaveBeenCalledWith('eng+fra', 1, expect.objectContaining({ langPath: '/ocr', corePath: '/ocr' }))
    expect(recognize).toHaveBeenCalledWith(image)
    expect(onProgress.mock.calls).toEqual([[0.42]])
    expect(terminate).toHaveBeenCalledTimes(1)
  })

  it('finds nothing in an image without text', async () => {
    mockedCreateWorker.mockResolvedValue({ recognize: async () => ({ data: { text: '\n\n', confidence: 95 } }), terminate: jest.fn() })
    await expect(extractLeadFromImage(image)).resolves.toEqual({ lead: {}, text: '', confidence: 0 })
  })

  it('fails when the reader crashes, cannot load a language, or stops', async () => {
    mockedCreateWorker.mockRejectedValue(new Error('worker crashed'))
    await expect(extractLeadFromImage(image)).rejects.toThrow('worker crashed')

    // Tesseract only calls its errorHandler then: its own promise never settles
    mockedCreateWorker.mockImplementation((_languages, _engine, options) => {
      options.errorHandler('no language')
      return new Promise(() => {})
    })
    await expect(extractLeadFromImage(image)).rejects.toBe('no language')

    jest.useFakeTimers()
    try {
      mockedCreateWorker.mockReturnValue(new Promise(() => {}))
      const reading = expect(extractLeadFromImage(image)).rejects.toThrow('no progress')
      await jest.advanceTimersByTimeAsync(60_000)
      await reading
    } finally {
      jest.useRealTimers()
    }
  })

  it('needs a name or a company to save a captured lead, and a valid email and phone when there are any', () => {
    const noName = 'Aucun nom ni entreprise. Entrez un nom ou une entreprise pour enregistrer.'

    expect(validateCapturedLead({ firstName: 'Ada' })).toEqual([])
    expect(validateCapturedLead({ lastName: 'Lovelace' })).toEqual([])
    expect(validateCapturedLead({ company: 'Acme', email: 'ada@example.com', phoneNumber: '5145551212' })).toEqual([])

    expect(validateCapturedLead({ email: 'ada@example.com', phoneNumber: '+15145551212' })).toEqual([noName])
    expect(validateCapturedLead({ firstName: '  ', company: '' })).toEqual([noName])
    expect(validateCapturedLead({ firstName: 'Ada', email: 'not-an-email' })).toEqual(['Format email invalide'])
    expect(validateCapturedLead({ firstName: 'Ada', phoneNumber: '123' })).toEqual([
      'Format de téléphone invalide. Format attendu : + et 8 à 15 chiffres',
    ])
  })
})

describe('googleSheetsService', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation()
    jest.spyOn(console, 'warn').mockImplementation()
    global.fetch = jest.fn()
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.restoreAllMocks()
  })

  it('validates and converts Google Sheets URLs, including gid', () => {
    expect(isValidGoogleSheetsUrl('https://docs.google.com/spreadsheets/d/abc_123-XYZ/edit')).toBe(true)
    expect(isValidGoogleSheetsUrl('https://example.com/not-a-sheet')).toBe(false)

    expect(convertToGoogleSheetsCsvUrl('https://docs.google.com/spreadsheets/d/abc123/edit')).toBe(
      'https://docs.google.com/spreadsheets/d/abc123/export?format=csv&gid=0'
    )
    expect(
      convertToGoogleSheetsCsvUrl('https://docs.google.com/spreadsheets/d/abc123/edit#gid=42')
    ).toBe('https://docs.google.com/spreadsheets/d/abc123/export?format=csv&gid=42')
    expect(() => convertToGoogleSheetsCsvUrl('https://example.com/sheet')).toThrow(
      'Invalid Google Sheets URL format'
    )
  })

  it('fetches and parses CSV data from a Google Sheet', async () => {
    const fetchMock = global.fetch as jest.MockedFunction<typeof fetch>
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => ' First Name , Email \nAda,ada@example.com\nGrace,grace@example.com\n',
    } as Response)

    const result = await fetchGoogleSheetData(
      'https://docs.google.com/spreadsheets/d/abc123/edit#gid=7'
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://docs.google.com/spreadsheets/d/abc123/export?format=csv&gid=7'
    )
    expect(result.headers).toEqual(['First Name', 'Email'])
    expect(result.totalRows).toBe(2)
    expect(result.rows[0]).toEqual({ 'First Name': 'Ada', Email: 'ada@example.com' })
  })

  it('throws when the Google Sheets fetch is not ok', async () => {
    const fetchMock = global.fetch as jest.MockedFunction<typeof fetch>
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      text: async () => '',
    } as Response)

    await expect(
      fetchGoogleSheetData('https://docs.google.com/spreadsheets/d/abc123/edit')
    ).rejects.toThrow('Failed to fetch Google Sheets data: Failed to fetch Google Sheets data: Forbidden')
  })

  it('throws when the Google Sheets URL is invalid', async () => {
    await expect(fetchGoogleSheetData('https://example.com/sheet')).rejects.toThrow(
      'Failed to fetch Google Sheets data: Invalid Google Sheets URL format'
    )
  })

  it('parses a local CSV file and trims headers', async () => {
    const file = new File([' First Name , Email \nAda,ada@example.com\n'], 'leads.csv', {
      type: 'text/csv',
    })

    const result = await parseCsvFile(file)

    expect(result.headers).toEqual(['First Name', 'Email'])
    expect(result.rows).toEqual([{ 'First Name': 'Ada', Email: 'ada@example.com' }])
    expect(result.totalRows).toBe(1)
  })

  it('auto-detects English and French column headers', () => {
    const mapping = autoDetectColumnMapping([
      'First Name',
      'Last Name',
      'Email',
      'Phone',
      'Company',
      'Job Title',
      'Source',
      'Notes',
      'Estimated Value',
      'Probability',
      'Prénom',
      'Nom',
      'Courriel',
      'Téléphone',
      'Entreprise',
      'Poste',
      'Origine',
      'Commentaire',
      'Montant',
      'Chance',
      'Unknown',
    ])

    expect(mapping['First Name']).toBe('firstName')
    expect(mapping['Last Name']).toBe('lastName')
    expect(mapping.Email).toBe('email')
    expect(mapping.Phone).toBe('phoneNumber')
    expect(mapping.Company).toBe('company')
    expect(mapping['Job Title']).toBe('jobTitle')
    expect(mapping.Source).toBe('source')
    expect(mapping.Notes).toBe('notes')
    expect(mapping['Estimated Value']).toBe('estimatedValue')
    expect(mapping.Probability).toBe('probability')
    expect(mapping['Prénom']).toBe('firstName')
    expect(mapping['Nom']).toBe('lastName')
    expect(mapping.Courriel).toBe('email')
    expect(mapping['Téléphone']).toBe('phoneNumber')
    expect(mapping.Entreprise).toBe('company')
    expect(mapping.Poste).toBe('jobTitle')
    expect(mapping.Origine).toBe('source')
    expect(mapping.Commentaire).toBe('notes')
    expect(mapping.Montant).toBe('estimatedValue')
    expect(mapping.Chance).toBe('probability')
    expect(mapping.Unknown).toBeUndefined()
  })

  it('converts mapped rows into leads with numeric fields and generated titles', () => {
    const leads = convertRowsToLeads(
      [
        {
          'First Name': ' Ada ',
          'Last Name': 'Lovelace',
          Company: 'Analytical Engines',
          Value: '$1,250.50',
          Probability: '40%',
          Email: 'ada@example.com',
        },
        {
          Company: 'Solo Co',
          Value: 'n/a',
          Probability: '',
        },
        {
          Title: 'Existing title',
          'First Name': 'Grace',
        },
      ],
      {
        'First Name': 'firstName',
        'Last Name': 'lastName',
        Company: 'company',
        Value: 'estimatedValue',
        Probability: 'probability',
        Email: 'email',
        Title: 'title',
      }
    )

    expect(leads[0]).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      company: 'Analytical Engines',
      estimatedValue: 1250.5,
      probability: 40,
      email: 'ada@example.com',
      title: 'Ada Lovelace Analytical Engines',
    })
    expect(leads[1]).toEqual({
      company: 'Solo Co',
      title: 'Solo Co',
    })
    expect(leads[2]).toEqual({
      title: 'Existing title',
      firstName: 'Grace',
    })
  })
})

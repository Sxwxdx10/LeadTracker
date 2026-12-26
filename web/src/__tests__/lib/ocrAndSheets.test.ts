import Tesseract from 'tesseract.js'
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
  extractTextFromImage,
  normalizePhoneNumber,
  validateExtractedLead,
} from '@/lib/ocrService'
import type { ExtractedLead } from '@/lib/leadImportApi'

jest.mock('tesseract.js', () => ({
  __esModule: true,
  default: {
    recognize: jest.fn(),
  },
}))

const mockedRecognize = Tesseract.recognize as jest.Mock

function extractedLead(overrides: Partial<ExtractedLead> = {}): ExtractedLead {
  return {
    confidence: 0.8,
    fieldConfidence: {},
    ...overrides,
  }
}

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

  it('extracts text from an image and reports recognition progress', async () => {
    const file = new File(['img'], 'card.png', { type: 'image/png' })
    const onProgress = jest.fn()
    mockedRecognize.mockImplementation(
      async (
        _file: File,
        _langs: string,
        options: { logger: (message: { status: string; progress: number }) => void }
      ) => {
        options.logger({ status: 'loading tesseract core', progress: 0.1 })
        options.logger({ status: 'recognizing text', progress: 0.42 })
        return { data: { text: 'Ada Lovelace' } }
      }
    )

    await expect(extractTextFromImage(file, onProgress)).resolves.toBe('Ada Lovelace')
    expect(mockedRecognize).toHaveBeenCalledWith(file, 'eng+fra', expect.any(Object))
    expect(onProgress).toHaveBeenCalledTimes(1)
    expect(onProgress).toHaveBeenCalledWith(0.42)
  })

  it('extracts a full lead from OCR text', async () => {
    const file = new File(['img'], 'card.png', { type: 'image/png' })
    mockedRecognize.mockResolvedValue({
      data: {
        text: [
          'Ada Lovelace',
          'CTO',
          'Analytical Engines Inc.',
          'ada@example.com',
          '(514) 555-1212',
          'www.analytical.example',
        ].join('\n'),
      },
    })

    const lead = await extractLeadFromImage(file)

    expect(lead.firstName).toBe('Ada')
    expect(lead.lastName).toBe('Lovelace')
    expect(lead.email).toBe('ada@example.com')
    expect(lead.phoneNumber).toBe('+15145551212')
    expect(lead.company).toBe('Analytical Engines Inc.')
    expect(lead.jobTitle).toBe('CTO')
    expect(lead.website).toBe('https://example.com')
    expect(lead.rawText).toContain('Ada Lovelace')
    expect(lead.fieldConfidence.email).toBe(0.9)
    expect(lead.confidence).toBeGreaterThan(0.7)
  })

  it('extracts a three-part person name and an all-caps company from Maps-style text', async () => {
    mockedRecognize.mockResolvedValue({
      data: {
        text: ['ACME AUTO WASH', 'Jean Luc Picard', '5143883819'].join('\n'),
      },
    })

    const lead = await extractLeadFromImage(new File(['img'], 'maps.png', { type: 'image/png' }))

    expect(lead.company).toBe('ACME AUTO WASH')
    expect(lead.firstName).toBe('Jean')
    expect(lead.lastName).toBe('Luc Picard')
    expect(lead.phoneNumber).toBe('+15143883819')
  })

  it('uses a mixed-case business keyword line as the company', async () => {
    mockedRecognize.mockResolvedValue({
      data: {
        text: 'Downtown Consultant Service Shop\nCall 514-388-3819',
      },
    })

    const lead = await extractLeadFromImage(new File(['img'], 'shop.png', { type: 'image/png' }))

    expect(lead.company).toBe('Downtown Consultant Service Shop')
  })

  it('skips phone, email, URL, and numeric lines when looking for a name', async () => {
    mockedRecognize.mockResolvedValue({
      data: {
        text: [
          '514-388-3819',
          'info@shop.example',
          'https://shop.example',
          '123 456',
          'Marie Curie',
        ].join('\n'),
      },
    })

    const lead = await extractLeadFromImage(new File(['img'], 'skip.png', { type: 'image/png' }))

    expect(lead.firstName).toBe('Marie')
    expect(lead.lastName).toBe('Curie')
    expect(lead.email).toBe('info@shop.example')
  })

  it('returns empty extracted fields when OCR text has no contact data', async () => {
    mockedRecognize.mockResolvedValue({ data: { text: '\n\n' } })

    const lead = await extractLeadFromImage(new File(['img'], 'blank.png', { type: 'image/png' }))

    expect(lead.email).toBeUndefined()
    expect(lead.phoneNumber).toBeUndefined()
    expect(lead.firstName).toBeUndefined()
    expect(lead.company).toBeUndefined()
    expect(lead.confidence).toBe(0)
  })

  it('wraps OCR failures with a readable error', async () => {
    mockedRecognize.mockRejectedValue(new Error('worker crashed'))

    await expect(
      extractLeadFromImage(new File(['img'], 'bad.png', { type: 'image/png' }))
    ).rejects.toThrow('Failed to extract text from image: worker crashed')
  })

  it('wraps non-Error OCR failures', async () => {
    mockedRecognize.mockRejectedValue('boom')

    await expect(
      extractLeadFromImage(new File(['img'], 'bad.png', { type: 'image/png' }))
    ).rejects.toThrow('Failed to extract text from image: Unknown error')
  })

  it('validates extracted leads for email, phone, contact presence, and confidence', () => {
    expect(
      validateExtractedLead(
        extractedLead({ email: 'ada@example.com', phoneNumber: '+15145551212', confidence: 0.8 })
      )
    ).toEqual({ isValid: true, errors: [] })

    expect(validateExtractedLead(extractedLead({ email: 'not-an-email', confidence: 0.8 })).errors).toContain(
      'Format email invalide'
    )

    expect(
      validateExtractedLead(extractedLead({ phoneNumber: '123', confidence: 0.8 })).errors
    ).toContain('Format de téléphone invalide. Format attendu : + et 8 à 15 chiffres')

    expect(validateExtractedLead(extractedLead({ confidence: 0.8 })).errors).toContain(
      'Au moins un email ou un numéro de téléphone est requis'
    )

    expect(
      validateExtractedLead(extractedLead({ email: 'ada@example.com', confidence: 0.2 })).errors
    ).toContain('La confiance OCR est trop faible. Veuillez vérifier et corriger les données extraites.')

    expect(
      validateExtractedLead(
        extractedLead({ phoneNumber: '5145551212', confidence: 0.9 })
      ).isValid
    ).toBe(true)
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

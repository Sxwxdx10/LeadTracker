import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportReview } from '@/components/leads/import/ImportReview'
import { ToastProvider } from '@/components/ui/toast'
import type { ImportPreview, ImportResult, ImportRow } from '@/lib/leadImportApi'

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' } }),
}))
jest.mock('@/lib/usersApi', () => ({
  usersApi: { getSimpleUsers: () => Promise.resolve([{ id: 'me', fullName: 'Ada Lovelace' }, { id: 'other', fullName: 'Grace Hopper' }]) },
}))

const row = (rowNumber: number, more: Partial<ImportRow> = {}): ImportRow => ({
  rowNumber,
  company: `Company ${rowNumber}`,
  isValid: true,
  validationErrors: [],
  problems: [],
  isDuplicate: false,
  ...more,
})

const preview = (more: Partial<ImportPreview> = {}): ImportPreview => ({
  totalRows: 2,
  validRows: 2,
  duplicateRows: 0,
  previewRows: [row(2), row(3)],
  errors: [],
  warnings: [],
  columns: [
    { name: 'Client', field: 'company', sample: 'Company 2' },
    { name: 'Contact', field: null, sample: 'Zoé' },
    { name: 'Courriel', field: 'email', sample: 'a@example.com' },
  ],
  dayFirst: null,
  dayFirstIsAGuess: false,
  datesDisagree: false,
  pastDates: 0,
  ...more,
})

const result: ImportResult = {
  importId: 'i', totalProcessed: 2, successCount: 2, errorCount: 0, duplicateCount: 0, skippedCount: 0, nextStepCount: 2,
  errors: [], createdLeadIds: [], importedAt: '2027-01-01T00:00:00Z',
}

function show(firstPreview = preview()) {
  const loadPreview = jest.fn().mockResolvedValue(firstPreview)
  const runImport = jest.fn().mockResolvedValue(result)
  const onImported = jest.fn()
  render(
    <ToastProvider>
      <ImportReview
        firstPreview={firstPreview}
        loadPreview={loadPreview}
        runImport={runImport}
        restart={{ label: 'Changer de fichier', onClick: jest.fn() }}
        onImported={onImported}
        onCancel={jest.fn()}
      />
    </ToastProvider>
  )
  return { loadPreview, runImport, onImported, user: userEvent.setup() }
}

const importButton = () => screen.getByRole('button', { name: /^Importer/ })

describe('ImportReview', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined))
  afterEach(() => jest.restoreAllMocks())

  it('shows the skipped rows with the reason, and how many are not listed', () => {
    show(preview({
      totalRows: 9,
      validRows: 4,
      duplicateRows: 2,
      previewRows: [
        row(2),
        row(3, { isValid: false, problems: [{ code: 'contactRequired' }, { code: 'amountInvalid', column: 'Prix', value: 'x' }] }),
        row(4, { isDuplicate: true, duplicateOfRow: 2 }),
        row(5, { isDuplicate: true }),
      ],
    }))

    expect(screen.getByText('Leads à créer').nextElementSibling).toHaveTextContent('2')
    expect(screen.getByText('Lignes ignorées').nextElementSibling).toHaveTextContent('7')
    expect(screen.getByRole('row', { name: /^3 / })).toHaveTextContent("Il manque un courriel ou un téléphonePrix : « x » n'est pas un montant")
    expect(screen.getByRole('row', { name: /^4 / })).toHaveTextContent("même courriel qu'à la ligne 2")
    expect(screen.getByRole('row', { name: /^5 / })).toHaveTextContent('ce courriel est déjà dans vos leads')
    expect(screen.getByText('4 autres lignes ignorées non affichées')).toBeInTheDocument()
  })

  it('previews again with the corrected columns, and imports with them', async () => {
    const { loadPreview, runImport, onImported, user } = show()
    loadPreview.mockResolvedValue(preview({
      columns: [
        { name: 'Client', field: null, sample: 'Company 2' },
        { name: 'Contact', field: 'company', sample: 'Zoé' },
        { name: 'Courriel', field: 'email', sample: 'a@example.com' },
      ],
      previewRows: [row(2, { company: 'Zoé' })],
    }))

    await user.selectOptions(screen.getByLabelText('Contact'), 'Société')

    // The company now comes from this column, so the other one no longer fills it.
    const corrected = { columnMapping: { Client: '', Contact: 'company', Courriel: 'email' }, skipFirstRow: true, skipDuplicates: true }
    expect(loadPreview).toHaveBeenCalledWith(corrected)
    expect(await screen.findByRole('row', { name: /Zoé/ })).toBeInTheDocument()
    expect(screen.getByLabelText('Client')).toHaveDisplayValue('Ne pas importer')
    await user.click(importButton())
    expect(runImport).toHaveBeenCalledWith(corrected)
    await waitFor(() => expect(onImported).toHaveBeenCalled())
    expect(await screen.findByText('2 leads créés, 2 prochaines étapes créées')).toBeInTheDocument()
  })

  it('only shows the preview of the last change', async () => {
    const { loadPreview, user } = show()
    let answerFirst: (value: ImportPreview) => void = () => undefined
    loadPreview
      .mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve }))
      .mockResolvedValueOnce(preview({ previewRows: [row(2, { company: 'Last' })] }))

    await user.selectOptions(screen.getByLabelText('Contact'), 'Nom')
    expect(importButton()).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Contact'), 'Notes')
    expect(await screen.findByText('Last')).toBeInTheDocument()
    answerFirst(preview({ previewRows: [row(2, { company: 'First' })] }))

    await waitFor(() => expect(importButton()).toBeEnabled())
    expect(screen.queryByText('First')).not.toBeInTheDocument()
    expect(loadPreview).toHaveBeenLastCalledWith(expect.objectContaining({ columnMapping: { Client: 'company', Contact: 'notes', Courriel: 'email' } }))
  })

  it.each([
    ['the request fails', () => Promise.reject(new Error('Réseau coupé')), 'Réseau coupé'],
    ['the sheet can no longer be read', () => Promise.resolve(preview({ totalRows: 0, columns: [], previewRows: [], errors: ['Feuille non partagée'] })), 'Feuille non partagée'],
  ])('goes back to the previous choice when %s', async (_, answer, message) => {
    const { loadPreview, runImport, user } = show()
    loadPreview.mockImplementation(answer)

    await user.selectOptions(screen.getByLabelText('Contact'), 'Nom')

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.getByLabelText('Contact')).toHaveDisplayValue('Ne pas importer')
    expect(screen.getByText('Company 2', { selector: 'td' })).toBeInTheDocument()
    await user.click(importButton())
    expect(runImport).toHaveBeenCalledWith(expect.objectContaining({ columnMapping: {} }))
  })

  it('gives no next step unless the user asks for one', async () => {
    const { runImport, user } = show()

    expect(screen.queryByLabelText('Type')).not.toBeInTheDocument()
    await user.click(importButton())

    expect(runImport.mock.calls[0][0]).not.toHaveProperty('nextStep')
  })

  it('gives each lead the next step the user chose', async () => {
    const { runImport, user } = show()

    await user.click(screen.getByRole('checkbox', { name: 'Donner une prochaine étape à chaque lead créé' }))
    await screen.findByRole('option', { name: 'Grace Hopper' })
    await user.selectOptions(screen.getByLabelText('Type'), 'Appel téléphonique')
    await user.selectOptions(screen.getByLabelText(/Assigner/), 'Grace Hopper')
    const date = screen.getByLabelText(/Date d'échéance/)
    fireEvent.change(date, { target: { value: '' } })
    expect(importButton()).toBeDisabled()
    fireEvent.change(date, { target: { value: '2027-05-04' } })
    await user.click(importButton())

    expect(runImport).toHaveBeenCalledWith(expect.objectContaining({
      nextStep: {
        title: 'Relancer {lead}',
        type: 'Call',
        dueDate: new Date('2027-05-04T23:59:59.999').toISOString(),
        assignedUserId: 'other',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    }))
  })

  it('uses the dates of the file, and lets the user say which comes first, the day or the month', async () => {
    const withDates = preview({
      columns: [{ name: 'Relance', field: 'nextstepdate', sample: '03/04/2027' }],
      previewRows: [row(2, { nextStepDate: '2027-04-03' })],
      dayFirst: true,
      dayFirstIsAGuess: true,
    })
    const { loadPreview, runImport, user } = show(withDates)

    expect(within(screen.getByRole('table')).getByText('3 avr. 2027')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Rien dans le fichier ne distingue le jour du mois')
    loadPreview.mockResolvedValue({ ...withDates, dayFirst: false, dayFirstIsAGuess: false, previewRows: [row(2, { nextStepDate: '2027-03-04' })] })
    await user.selectOptions(screen.getByLabelText('Ordre des dates'), 'Mois / jour / année')
    expect(await screen.findByText('4 mars 2027')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(importButton())

    expect(runImport).toHaveBeenCalledWith(expect.objectContaining({ dayFirst: false, nextStep: expect.objectContaining({ type: 'Follow-up', assignedUserId: 'me' }) }))
    expect(runImport.mock.calls[0][0].nextStep).not.toHaveProperty('dueDate')
  })

  it('warns about dates that disagree or are already past, and says once that no column gives the name', () => {
    show(preview({
      totalRows: 3,
      columns: [{ name: 'Relance', field: 'nextstepdate', sample: '31/01/2020' }],
      previewRows: [row(2, { nextStepDate: '2020-01-31' }), row(3, { isValid: false, problems: [{ code: 'nameRequired' }, { code: 'nameRequired' }] })],
      dayFirst: true,
      datesDisagree: true,
      pastDates: 1,
    }))

    expect(screen.getByText(/Certaines dates ne se lisent que jour/)).toBeInTheDocument()
    expect(screen.getByText(/Leads dont la date est déjà passée : 1\./)).toBeInTheDocument()
    expect(screen.getAllByText("Aucune colonne ne donne le nom complet ou l'entreprise")).toHaveLength(1)
  })

  it('says why the file could not be read', () => {
    show(preview({ totalRows: 0, validRows: 0, columns: [], previewRows: [], errors: ['Fichier illisible'] }))

    expect(screen.getByRole('alert')).toHaveTextContent('Fichier illisible')
    expect(importButton()).toBeDisabled()
  })

  it('stays on the review when the import fails', async () => {
    const { runImport, onImported, user } = show()
    runImport.mockRejectedValue(new Error('Refusé'))

    await user.click(importButton())

    expect(await screen.findByText('Refusé')).toBeInTheDocument()
    expect(importButton()).toBeEnabled()
    expect(onImported).not.toHaveBeenCalled()
  })
})

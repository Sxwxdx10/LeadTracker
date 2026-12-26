import { describeImport, describeProblem } from '@/components/leads/import/importResult'
import type { ImportProblem, ImportResult } from '@/lib/leadImportApi'
import { loadLanguage, setCurrentLanguage } from '@/lib/i18n'

const result = (successCount: number, duplicateCount: number, badRows: number[], nextStepCount = 0): ImportResult => ({
  importId: 'imp-1',
  totalProcessed: successCount + duplicateCount + badRows.length,
  successCount,
  duplicateCount,
  errorCount: badRows.length,
  skippedCount: 0,
  nextStepCount,
  errors: badRows.map((rowNumber) => ({ rowNumber, error: 'Refusée', rowData: {} })),
  createdLeadIds: [],
  importedAt: '2024-01-01T00:00:00Z',
})

describe('describeImport', () => {
  it.each([
    [result(3, 0, [], 2), 'success', 'Import réussi', '3 leads créés, 2 prochaines étapes créées'],
    [result(1, 2, []), 'success', 'Import réussi', '1 lead créé, 0 prochaine étape créée, 2 doublons ignorés'],
    [result(2, 1, [3, 7]), 'warning', 'Import partiel', '2 leads créés, 0 prochaine étape créée, 1 doublon ignoré, 2 lignes en erreur (3, 7)'],
    [result(1, 0, [2, 3, 4, 5, 6, 7], 1), 'warning', 'Import partiel', '1 lead créé, 1 prochaine étape créée, 6 lignes en erreur (2, 3, 4, 5, 6, ...)'],
    [result(0, 0, [2]), 'warning', 'Aucun lead importé', '0 lead créé, ligne 2 en erreur'],
    [result(0, 4, []), 'warning', 'Aucun lead importé', '0 lead créé, 4 doublons ignorés'],
  ])('says what was saved and which rows to fix', (imported, type, title, description) => {
    expect(describeImport(imported)).toEqual({ type, title, description })
  })
})

describe('describeProblem', () => {
  const problems: [ImportProblem, string, string][] = [
    [{ code: 'contactRequired' }, 'Il manque un courriel ou un téléphone', 'An email or a phone number is missing'],
    [{ code: 'nameRequired', column: 'Nom' }, "« Nom » est vide, et la ligne n'a pas d'entreprise", '"Nom" is empty, and the row has no company'],
    [{ code: 'nameRequired' }, "Aucune colonne ne donne le nom complet ou l'entreprise", 'No column gives the full name or the company'],
    [{ code: 'emailInvalid', column: 'Mail', value: 'x' }, "Mail : « x » n'est pas une adresse courriel", 'Mail: "x" is not an email address'],
    [{ code: 'amountInvalid', column: 'Prix', value: 'x' }, "Prix : « x » n'est pas un montant", 'Prix: "x" is not an amount'],
    [{ code: 'probabilityInvalid', column: 'P', value: '200' }, "P : « 200 » n'est pas un nombre entier de 0 à 100", 'P: "200" is not a whole number from 0 to 100'],
    [{ code: 'dateInvalid', column: 'Relance', value: 'x' }, "Relance : « x » n'est pas une date lisible (exemple : 2027-01-31)", 'Relance: "x" is not a date we can read (example: 2027-01-31)'],
    [{ code: 'tooLong', column: 'Nom', maxLength: 100 }, 'Nom : 100 caractères au maximum.', 'Nom: 100 characters at most.'],
  ]

  afterEach(() => setCurrentLanguage('fr'))

  it.each(problems)('says %j in both languages', async (problem, french, english) => {
    expect(describeProblem(problem)).toBe(french)
    await loadLanguage('en')
    setCurrentLanguage('en')
    expect(describeProblem(problem)).toBe(english)
  })
})

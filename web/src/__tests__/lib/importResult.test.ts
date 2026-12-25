import { describeImport } from '@/components/leads/import/importResult'
import type { ImportResult } from '@/lib/leadImportApi'

const result = (successCount: number, duplicateCount: number, badRows: number[]): ImportResult => ({
  importId: 'imp-1',
  totalProcessed: successCount + duplicateCount + badRows.length,
  successCount,
  duplicateCount,
  errorCount: badRows.length,
  skippedCount: 0,
  errors: badRows.map((rowNumber) => ({ rowNumber, error: 'Refusée', rowData: {} })),
  createdLeadIds: [],
  importedAt: '2024-01-01T00:00:00Z',
})

describe('describeImport', () => {
  it.each([
    [result(3, 0, []), 'success', 'Import réussi', '3 leads créés'],
    [result(1, 2, []), 'success', 'Import réussi', '1 lead créé, 2 doublons ignorés'],
    [result(2, 1, [3, 7]), 'warning', 'Import partiel', '2 leads créés, 1 doublon ignoré, 2 lignes en erreur (3, 7)'],
    [result(1, 0, [2, 3, 4, 5, 6, 7]), 'warning', 'Import partiel', '1 lead créé, 6 lignes en erreur (2, 3, 4, 5, 6, ...)'],
    [result(0, 0, [2]), 'warning', 'Aucun lead importé', '0 lead créé, ligne 2 en erreur'],
    [result(0, 4, []), 'warning', 'Aucun lead importé', '0 lead créé, 4 doublons ignorés'],
  ])('says what was saved and which rows to fix', (imported, type, title, description) => {
    expect(describeImport(imported)).toEqual({ type, title, description })
  })
})

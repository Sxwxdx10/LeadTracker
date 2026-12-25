import type { ImportPreview, ImportResult } from '@/lib/leadImportApi';

const count = (value: number, one: string, many: string) => `${value} ${value > 1 ? many : one}`;

/** Les lignes valides que l'import va créer, sans les doublons. */
export const leadsToImport = (preview: ImportPreview) => preview.validRows - preview.duplicateRows;

/** Ce que l'import a vraiment enregistré, avec les lignes à corriger. */
export function describeImport(result: ImportResult): { type: 'success' | 'warning'; title: string; description: string } {
  const description = [count(result.successCount, 'lead créé', 'leads créés')];
  if (result.duplicateCount > 0) {
    description.push(count(result.duplicateCount, 'doublon ignoré', 'doublons ignorés'));
  }
  if (result.errorCount > 0) {
    const rows = result.errors.slice(0, 5).map((error) => error.rowNumber).join(', ');
    const more = result.errorCount > 5 ? ', ...' : '';
    description.push(
      result.errorCount > 1
        ? `${result.errorCount} lignes en erreur (${rows}${more})`
        : `ligne ${rows} en erreur`
    );
  }

  const complete = result.successCount > 0 && result.errorCount === 0;
  return {
    type: complete ? 'success' : 'warning',
    title: complete ? 'Import réussi' : result.successCount > 0 ? 'Import partiel' : 'Aucun lead importé',
    description: description.join(', '),
  };
}

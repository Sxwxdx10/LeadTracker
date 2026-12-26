import type { ImportPreview, ImportResult } from '@/lib/leadImportApi';
import { plural, t } from '@/lib/i18nScreens';

const count = (value: number, one: string, many: string) => `${value} ${plural(value) ? many : one}`;

/** Les lignes valides que l'import va créer, sans les doublons. */
export const leadsToImport = (preview: ImportPreview) => preview.validRows - preview.duplicateRows;

/** Ce que l'import a vraiment enregistré, avec les lignes à corriger. */
export function describeImport(result: ImportResult): { type: 'success' | 'warning'; title: string; description: string } {
  const description = [count(result.successCount, t('leads.leadCree'), t('leads.leadsCrees'))];
  if (result.duplicateCount > 0) {
    description.push(count(result.duplicateCount, t('leads.doublonIgnore'), t('leads.doublonsIgnores')));
  }
  if (result.errorCount > 0) {
    const rows = result.errors.slice(0, 5).map((error) => error.rowNumber).join(', ');
    const more = result.errorCount > 5 ? ', ...' : '';
    description.push(
      result.errorCount > 1
        ? t('leads.lignesErreur', { count: result.errorCount, rows: `${rows}${more}` })
        : t('leads.ligneErreur', { rows })
    );
  }

  const complete = result.successCount > 0 && result.errorCount === 0;
  return {
    type: complete ? 'success' : 'warning',
    title: complete ? t('leads.importReussi') : result.successCount > 0 ? t('leads.importPartiel') : t('leads.aucunLeadImporte'),
    description: description.join(', '),
  };
}

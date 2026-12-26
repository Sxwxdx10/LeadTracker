import { addTexts, t as translate, type Keys, type TranslationKey } from '@/lib/i18n';
import fr from '@/locales/fr.screens.json';

export { getLanguage, getLocale, plural } from '@/lib/i18n';

// The sign-in page must stay light: it only loads fr.json. The texts of the other screens come with them.
addTexts(fr);

/** Same as t of lib/i18n, with the texts of every screen. */
export const t: (key: TranslationKey | Keys<typeof fr>, values?: Record<string, unknown>) => string =
  translate as (key: string, values?: Record<string, unknown>) => string;

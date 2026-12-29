import fr from '@/locales/fr.json';

export type Language = 'fr' | 'en';

type Catalog = typeof fr;
export type Keys<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Keys<T[K]>}` }[keyof T & string];
export type TranslationKey = Keys<Catalog>;

const catalogs: { fr: object; en?: object } = { fr: { ...fr } };
let current: Language = 'fr';

/** The language of the interface. French until the user chooses English. */
export const getLanguage = () => current;

/** For the requests that send an email: it is written in the language of the interface. */
export const inMyLanguage = () => ({ headers: { 'Accept-Language': current } });

/** The locale for dates, numbers and amounts. */
export const getLocale = () => (current === 'en' ? 'en-CA' : 'fr-CA');

export const isLanguageLoaded = (language: Language) => catalogs[language] !== undefined;

/** The English texts are only downloaded by those who read them. */
export async function loadLanguage(language: Language) {
  if (language !== 'en' || catalogs.en) return;
  const [shared, screens] = await Promise.all([import('@/locales/en.json'), import('@/locales/en.screens.json')]);
  catalogs.en = { ...shared.default, ...screens.default };
}

/** Adds the French texts that are not loaded by every page. Used by lib/i18nScreens. */
export function addTexts(texts: object) {
  Object.assign(catalogs.fr, texts);
}

/** Makes a loaded language the one of every text, date and amount. Only LanguageProvider calls it. */
export function setCurrentLanguage(language: Language) {
  current = language;
}

/** The "s" of a plural: French starts it at 2, English writes it for everything but 1. */
export const plural = (count: number) => ((current === 'en' ? count !== 1 : count > 1) ? 's' : '');

/** The text of a key in the current language, with each {{name}} replaced by its value. */
export function t(key: TranslationKey, values: Record<string, unknown> = {}): string {
  const text = (key as string).split('.').reduce<any>((part, name) => part?.[name], catalogs[current] ?? catalogs.fr) as string | undefined;
  return (text ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = values[name];
    return value === undefined || value === null || value === false ? '' : String(value);
  });
}

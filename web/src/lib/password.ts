import { t } from '@/lib/i18nScreens';

/** The rules of the API, in RegisterRequestValidator. */
const RULES: { readonly label: string; isMet: (password: string) => boolean }[] = [
  { get label() { return t('resetPassword.moins8Caracteres'); }, isMet: (password) => password.length >= 8 },
  { get label() { return t('resetPassword.moinsMajuscule'); }, isMet: (password) => /[A-Z]/.test(password) },
  { get label() { return t('resetPassword.moinsMinuscule'); }, isMet: (password) => /[a-z]/.test(password) },
  { get label() { return t('resetPassword.moinsChiffre'); }, isMet: (password) => /\d/.test(password) },
  { get label() { return t('resetPassword.moinsCaractereSpecial'); }, isMet: (password) => /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password) },
];

export const passwordRules = (password: string) => RULES.map((rule) => ({ label: rule.label, isMet: rule.isMet(password) }));

export const missingPasswordRules = (password: string) => passwordRules(password).filter((rule) => !rule.isMet).map((rule) => rule.label);

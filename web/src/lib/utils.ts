import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { getLocale } from '@/lib/i18n';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Date formatting utilities
export function formatDate(dateString?: string) {
  if (!dateString) return '-';
  // Force UTC timezone to avoid date shifting issues
  return new Intl.DateTimeFormat(getLocale(), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(dateString));
}

/** The day where the user is, for a moment such as a task's due date. */
export function formatLocalDate(dateString?: string) {
  if (!dateString) return '-';
  return new Intl.DateTimeFormat(getLocale(), { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(dateString));
}

/** The day where the user is, as a date field expects it (yyyy-MM-dd). */
/** "+15145551234" as people here write it. The numbers of other countries stay as they are. */
export function formatPhoneNumber(phoneNumber: string) {
  return phoneNumber.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '$1 $2-$3');
}

export function toDateInputValue(date: string | Date) {
  const day = new Date(date);
  return [
    String(day.getFullYear()).padStart(4, '0'),
    String(day.getMonth() + 1).padStart(2, '0'),
    String(day.getDate()).padStart(2, '0'),
  ].join('-');
}

export function formatDateTime(dateString?: string) {
  if (!dateString) return '-';
  return new Intl.DateTimeFormat(getLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(dateString));
}

/** An amount in Canadian dollars, the currency of the product. */
export function formatAmount(value: number, fractionDigits = 2) {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

export function formatCurrency(value?: number) {
  return value ? formatAmount(value) : '-';
}

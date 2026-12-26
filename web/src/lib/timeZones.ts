/** The time zone of this browser, such as "America/Toronto". */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Every time zone to choose from, with the current one even if this browser does not list it. */
export function timeZoneChoices(current: string): string[] {
  return Array.from(new Set(['UTC', ...Intl.supportedValuesOf('timeZone'), current])).sort();
}

/** A due date as the API expects it. Without a time, the task is due at the end of that day, where the user is. */
export function toDueDate(date: string, time?: string): string {
  return new Date(`${date}T${time || '23:59:59.999'}`).toISOString();
}

/** The next working day, as a date field writes it. */
export function nextWorkingDay(today: Date = new Date()): string {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  while (day.getDay() === 0 || day.getDay() === 6) {
    day.setDate(day.getDate() + 1);
  }
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return `${day.getFullYear()}-${twoDigits(day.getMonth() + 1)}-${twoDigits(day.getDate())}`;
}

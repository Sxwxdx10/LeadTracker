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
  return toDateField(day);
}

/** The same day of the next week, as a date field writes it. */
export function inOneWeek(today: Date = new Date()): string {
  return toDateField(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7));
}

/** The due date moved to another day. A task that has a time keeps it. */
export function moveDueDate(dueDate: string, day: string): string {
  const due = new Date(dueDate);
  const isWholeDay = due.getHours() === 23 && due.getMinutes() === 59;
  return toDueDate(day, isWholeDay ? undefined : `${twoDigits(due.getHours())}:${twoDigits(due.getMinutes())}`);
}

const twoDigits = (value: number) => String(value).padStart(2, '0');
const toDateField = (day: Date) => `${day.getFullYear()}-${twoDigits(day.getMonth() + 1)}-${twoDigits(day.getDate())}`;

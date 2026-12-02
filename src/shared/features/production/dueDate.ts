/** A due date counts as passed only after its whole calendar day (local time) has ended. */
export function isDueDatePassed(date: string | null | undefined, now: number): boolean {
  if (!date) return false;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  const day = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(date);
  if (Number.isNaN(day.getTime())) return false;
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  return dayEnd <= now;
}

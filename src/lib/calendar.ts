/** Night range [start, end) — matches backend availability overlap rules. */
export function dayInNightRange(dayIso: string, start: string, end: string): boolean {
  return start <= dayIso && dayIso < end;
}

export function isoDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type MonthDay = {
  iso: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
};

export function buildMonthGrid(year: number, monthIndex: number): MonthDay[] {
  const today = isoDateLocal(new Date());
  const first = new Date(year, monthIndex, 1);
  const startPad = first.getDay();
  const gridStart = new Date(year, monthIndex, 1 - startPad);
  const cells: MonthDay[] = [];
  for (let i = 0; i < 42; i += 1) {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const iso = isoDateLocal(date);
    cells.push({
      iso,
      day: date.getDate(),
      inMonth: date.getMonth() === monthIndex,
      isToday: iso === today,
    });
  }
  return cells;
}

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function buildNextDays(count: number): { iso: string; label: string }[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const days: { iso: string; label: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = isoDateLocal(date);
    const label = date.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    days.push({ iso, label });
  }
  return days;
}
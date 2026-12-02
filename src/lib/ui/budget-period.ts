const STORAGE_KEY = 'pf:budget-cycle';
const DEFAULT_START_DAY = 1;

export interface BudgetCycle {
  startDay: number;
}

export interface BudgetPeriod {
  start: Date;
  end: Date;
  key: string;
}

export type BudgetPeriodPosition = 'past' | 'current' | 'future';

function clampStartDay(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_START_DAY;
  return Math.min(31, Math.max(1, Math.round(value)));
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function startForMonth(year: number, month: number, startDay: number): Date {
  const day = Math.min(clampStartDay(startDay), daysInMonth(year, month));
  return new Date(year, month, day);
}

function periodFromStart(start: Date, startDay: number): BudgetPeriod {
  const nextStart = startForMonth(
    start.getFullYear(),
    start.getMonth() + 1,
    startDay
  );
  const end = new Date(nextStart);
  end.setDate(end.getDate() - 1);

  return {
    start,
    end,
    key: toDateKey(start),
  };
}

export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function readBudgetCycle(): BudgetCycle {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { startDay: DEFAULT_START_DAY };

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { startDay: DEFAULT_START_DAY };
    }

    const value = (parsed as { startDay?: unknown }).startDay;
    return {
      startDay:
        typeof value === 'number' ? clampStartDay(value) : DEFAULT_START_DAY,
    };
  } catch {
    return { startDay: DEFAULT_START_DAY };
  }
}

export function writeBudgetCycle(cycle: BudgetCycle): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ startDay: clampStartDay(cycle.startDay) })
    );
  } catch {
    // localStorage bisa diblokir; abaikan.
  }
}

export function getBudgetPeriod(
  date = new Date(),
  startDay = DEFAULT_START_DAY
): BudgetPeriod {
  const normalizedDay = clampStartDay(startDay);
  const year = date.getFullYear();
  const month = date.getMonth();

  let start = startForMonth(year, month, normalizedDay);
  if (date < start) {
    start = startForMonth(year, month - 1, normalizedDay);
  }

  return periodFromStart(start, normalizedDay);
}

export function shiftBudgetPeriod(
  period: BudgetPeriod,
  offset: number,
  startDay = DEFAULT_START_DAY
): BudgetPeriod {
  const normalizedDay = clampStartDay(startDay);
  const start = startForMonth(
    period.start.getFullYear(),
    period.start.getMonth() + offset,
    normalizedDay
  );
  return periodFromStart(start, normalizedDay);
}

export function getPeriodPosition(
  period: BudgetPeriod,
  startDay = DEFAULT_START_DAY
): BudgetPeriodPosition {
  const current = getBudgetPeriod(new Date(), startDay);

  if (period.key === current.key) return 'current';
  return period.start < current.start ? 'past' : 'future';
}

export function formatBudgetPeriodLabel(period: BudgetPeriod): string {
  const start = period.start;
  const end = period.end;
  const startMonth = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(
    start
  );
  const endMonth = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(end);

  if (
    start.getMonth() === end.getMonth() &&
    start.getFullYear() === end.getFullYear()
  ) {
    return `${start.getDate()} – ${end.getDate()} ${endMonth} ${end.getFullYear()}`;
  }

  if (start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()} ${startMonth} – ${end.getDate()} ${endMonth} ${end.getFullYear()}`;
  }

  return `${start.getDate()} ${startMonth} ${start.getFullYear()} – ${end.getDate()} ${endMonth} ${end.getFullYear()}`;
}

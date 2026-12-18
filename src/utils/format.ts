export const APP_TIMEZONE = 'Asia/Karachi';

/**
 * Convert a PKR decimal amount to integer paisa for exact decimal-safe math.
 */
export function toPaisa(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100);
}

/**
 * Convert integer paisa back to a 2-decimal PKR number.
 */
export function fromPaisa(paisa: number): number {
  return Math.round(paisa) / 100;
}

/**
 * Round a PKR amount to two decimal places safely.
 */
export function roundPkr(amount: number): number {
  return fromPaisa(toPaisa(amount));
}

/**
 * Exact PKR format requested:
 * Whole numbers: "PKR 12,000"
 * Fractional values: "PKR 12,000.50"
 */
export function formatPkr(amount: number): string {
  const paisa = toPaisa(amount);
  const absPaisa = Math.abs(paisa);
  const sign = paisa < 0 ? '-' : '';
  const hasFraction = absPaisa % 100 !== 0;
  const value = absPaisa / 100;
  const formatted = new Intl.NumberFormat('en-PK', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(value);
  return `${sign}PKR ${formatted}`;
}

/**
 * Returns YYYY-MM-DD in Asia/Karachi timezone.
 */
export function getKarachiToday(reference: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(reference);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getPresetDateRange(
  preset: 'all' | 'today' | 'week' | 'month' | 'year' | 'custom',
  customFrom?: string,
  customTo?: string,
  referenceToday: string = getKarachiToday(),
): { from: string | null; to: string | null } {
  if (preset === 'all') {
    return { from: null, to: null };
  }
  if (preset === 'today') {
    return { from: referenceToday, to: referenceToday };
  }
  if (preset === 'week') {
    const [y, m, d] = referenceToday.split('-').map(Number);
    const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun, 1=Mon
    const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
    const monday = addDaysIso(referenceToday, diffToMonday);
    return { from: monday, to: referenceToday };
  }
  if (preset === 'month') {
    const [y, m] = referenceToday.split('-');
    return { from: `${y}-${m}-01`, to: referenceToday };
  }
  if (preset === 'year') {
    const [y] = referenceToday.split('-');
    return { from: `${y}-01-01`, to: referenceToday };
  }
  const from = customFrom && isValidIsoDate(customFrom) ? customFrom : null;
  const to = customTo && isValidIsoDate(customTo) ? customTo : null;
  if (from && to && from > to) {
    return { from: to, to: from };
  }
  return { from, to };
}

export function formatDisplayDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatShortMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, 1));
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatShortDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
}

export function getKarachiTimestamp(): string {
  return new Date().toISOString();
}

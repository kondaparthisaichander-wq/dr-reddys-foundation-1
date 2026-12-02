import type { DateFormatOption } from '../types';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Returns today's date in Indian Standard Time (Asia/Kolkata) as YYYY-MM-DD.
 */
export function getTodayIST(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

/**
 * Checks whether an ISO date (YYYY-MM-DD) is strictly in the future relative to today in IST.
 */
export function isFutureDateIST(isoDate: string): boolean {
  if (!isoDate) return false;
  return isoDate > getTodayIST();
}

/**
 * Formats an ISO YYYY-MM-DD date string into the selected display format (default DD/MM/YYYY).
 */
export function formatDisplayDate(isoDate: string | undefined | null, format: DateFormatOption = 'DD/MM/YYYY'): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const [, year, month, day] = match;
  if (format === 'YYYY-MM-DD') return `${year}-${month}-${day}`;
  if (format === 'DD-MMM-YYYY') {
    const monthIdx = Math.max(0, Math.min(11, parseInt(month, 10) - 1));
    return `${day}-${MONTHS_SHORT[monthIdx]}-${year}`;
  }
  return `${day}/${month}/${year}`;
}

/**
 * Formats an ISO timestamp into readable IST date & time.
 */
export function formatTimestampIST(isoTimestamp: string | undefined | null): string {
  if (!isoTimestamp) return '—';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Parses common spreadsheet date formats (DD/MM/YYYY, YYYY-MM-DD, Excel serial numbers) into YYYY-MM-DD.
 */
export function parseSpreadsheetDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Excel serial date (epoch 1899-12-30)
    const utcDays = Math.floor(raw - 25569);
    const utcValue = utcDays * 86400 * 1000;
    const d = new Date(utcValue);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  const str = String(raw).trim();
  if (!str) return '';

  // YYYY-MM-DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return '';
}

/**
 * Generates a URL-safe alphanumeric ID compliant with ^[a-zA-Z0-9_-]+$ and <= 128 chars.
 */
export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}-${rand}`;
}

/**
 * Safely computes percentage without NaN or division by zero.
 */
export function calcCompletionPercent(completed: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((completed / total) * 1000) / 10;
}

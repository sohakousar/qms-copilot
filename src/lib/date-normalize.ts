const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) =>
  y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31
    ? `${y}-${pad(m)}-${pad(d)}`
    : null;

/**
 * Normalizes free-text dates from either extraction path (PDF or typed text)
 * into the strict YYYY-MM-DD value an <input type="date"> can bind to.
 * Returns null when the value can't be understood.
 */
export function toISODate(raw: string): string | null {
  const s = raw.trim().replace(/^(exp(iry)?|mfg|mfd|manufactured|use before)[.:\s-]*/i, "").trim();
  if (!s) return null;

  let m: RegExpMatchArray | null;

  // 2025-01-15 / 2025/01/15
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) {
    return iso(+m[1]!, +m[2]!, +m[3]!);
  }
  // 15/01/2025 or 01/15/2025 (day-first unless impossible)
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
    const y = +m[3]! < 100 ? 2000 + +m[3]! : +m[3]!;
    const a = +m[1]!;
    const b = +m[2]!;
    return a > 12 ? iso(y, b, a) : b > 12 ? iso(y, a, b) : iso(y, b, a);
  }
  // 15 Jan 2025 / 15-JAN-2025
  if ((m = s.match(/^(\d{1,2})[\s-]*([A-Za-z]{3,9})[\s,-]*(\d{4})$/))) {
    const mo = MONTHS[m[2]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[2]!.slice(0, 3).toLowerCase()];
    return mo ? iso(+m[3]!, mo, +m[1]!) : null;
  }
  // Jan 15, 2025 / January 15 2025
  if ((m = s.match(/^([A-Za-z]{3,9})[\s.]*(\d{1,2})(?:st|nd|rd|th)?[\s,]*(\d{4})$/))) {
    const mo = MONTHS[m[1]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[1]!.slice(0, 3).toLowerCase()];
    return mo ? iso(+m[3]!, mo, +m[2]!) : null;
  }
  // Month-only: Jan 2027 / 01/2027 / 2027-01 -> first day of month
  if ((m = s.match(/^([A-Za-z]{3,9})[\s,-]*(\d{4})$/))) {
    const mo = MONTHS[m[1]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[1]!.slice(0, 3).toLowerCase()];
    return mo ? iso(+m[2]!, mo, 1) : null;
  }
  if ((m = s.match(/^(\d{1,2})[-/.](\d{4})$/))) return iso(+m[2]!, +m[1]!, 1);
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})$/))) return iso(+m[1]!, +m[2]!, 1);

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  return null;
}

export const DATE_FIELDS = ["manufacturing_date", "expiry_date"] as const;

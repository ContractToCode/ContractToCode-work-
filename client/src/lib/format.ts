const TZ = 'Asia/Kolkata';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

const dayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const ymd = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "Today, 17:42", "Yesterday", "12 Dec" — all in IST. */
export function relativeIst(iso: string | null, now = new Date()): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  const day = ymd.format(d);
  if (day === ymd.format(now)) return `Today, ${timeFmt.format(d)}`;
  if (day === ymd.format(new Date(now.getTime() - 86_400_000))) return `Yesterday, ${timeFmt.format(d)}`;
  return dayFmt.format(d);
}

/** "in 40 hours" / "in 25 minutes" / "expired". */
export function timeLeft(iso: string, now = Date.now()): string {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return 'expired';
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  const mins = Math.max(1, Math.floor(ms / 60_000));
  return `in ${mins} minute${mins === 1 ? '' : 's'}`;
}

export function istDateTime(iso: string): string {
  const d = new Date(iso);
  return `${dayFmt.format(d)}, ${timeFmt.format(d)} IST`;
}

/** "18:05" in IST. */
export function istTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

const dayFormats = {
  long: new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }),
  full: new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }),
  short: new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  dayMonth: new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short' }),
};

/** Format an IST calendar day ("2026-12-17") — "Thursday, 17 Dec", "Thursday, 17 Dec 2026", "Thu, 17 Dec 2026", "17 Dec". */
export function formatDay(date: string, style: keyof typeof dayFormats = 'long'): string {
  return dayFormats[style].format(new Date(`${date}T12:00:00Z`)).replace(/,(?= \d{4})/, '');
}

/** Two-digit day of month for grid headers ("04"). */
export const dayOfMonth = (date: string) => date.slice(8, 10);

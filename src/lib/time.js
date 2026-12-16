// Dates and times shown in the workspace's own time zone (default Africa/Accra), whatever the phone is set to.
const fmtCache = new Map();
function partsFmt(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(tz, new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }));
  }
  return fmtCache.get(tz);
}

/** { y, m, d, hh, mm, ymd: 'YYYY-MM-DD', hm: 'HH:MM' } of a moment in a time zone. */
export function zoned(date, tz) {
  const p = Object.fromEntries(partsFmt(tz).formatToParts(new Date(date)).map((x) => [x.type, x.value]));
  const r = { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, ss: +p.second };
  r.ymd = `${p.year}-${p.month}-${p.day}`;
  r.hm = `${p.hour}:${p.minute}`;
  return r;
}

/** The moment (ISO, UTC) for a wall-clock date + time in a time zone. */
export function fromZoned(ymd, hm, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = (hm || '00:00').split(':').map(Number);
  const want = Date.UTC(y, m - 1, d, hh, mm);
  let t = want;
  for (let i = 0; i < 3; i++) {   // adjust by the zone's offset at that moment (twice covers daylight-saving edges)
    const z = zoned(t, tz);
    const got = Date.UTC(z.y, z.m - 1, z.d, z.hh, z.mm);
    if (got === want) break;
    t += want - got;
  }
  return new Date(t).toISOString();
}

export const todayYmd = (tz) => zoned(Date.now(), tz).ymd;

/** Adds days to a YYYY-MM-DD date. */
export function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export const weekday = (ymd) => new Date(`${ymd}T00:00:00Z`).getUTCDay();   // 0 = Sunday

/** The 6 weeks (Mon–Sun) shown for a month: array of 42 YYYY-MM-DD dates. */
export function monthGrid(y, m) {
  const first = `${y}-${String(m).padStart(2, '0')}-01`;
  const start = addDays(first, -((weekday(first) + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
/** Monday-to-Sunday week containing a date. */
export function weekOf(ymd) {
  const start = addDays(ymd, -((weekday(ymd) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const monthName = (m) => MONTHS[m - 1];
export const dayName = (ymd) => DAYS[weekday(ymd)];

/** "9:30 am" */
export function fmtTime(iso, tz) {
  const z = zoned(iso, tz);
  const h = z.hh % 12 || 12;
  return `${h}:${String(z.mm).padStart(2, '0')} ${z.hh < 12 ? 'am' : 'pm'}`;
}
/** "Wed 16 Dec" (adds the year when it isn't this year) */
export function fmtDay(ymd, tz) {
  const [y, m, d] = ymd.split('-').map(Number);
  const thisYear = tz ? zoned(Date.now(), tz).y : new Date().getFullYear();
  return `${dayName(ymd)} ${d} ${MONTHS[m - 1].slice(0, 3)}${y !== thisYear ? ` ${y}` : ''}`;
}
/** "Today, 9:30 am" / "Tomorrow, …" / "Wed 16 Dec, …" */
export function fmtWhen(iso, tz) {
  if (!iso) return 'No date yet';
  const day = zoned(iso, tz).ymd;
  const today = todayYmd(tz);
  const label = day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : day === addDays(today, -1) ? 'Yesterday' : fmtDay(day, tz);
  return `${label}, ${fmtTime(iso, tz)}`;
}

/** The next whole hour from now, as wall-clock { ymd, hm } in the zone. */
export function nextHour(tz) {
  const z = zoned(Date.now() + 3600e3, tz);
  return { ymd: z.ymd, hm: `${String(z.hh).padStart(2, '0')}:00` };
}

export const TIMEZONES = ['Africa/Accra', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Johannesburg', 'Africa/Cairo', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Toronto', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Shanghai', 'Australia/Sydney', 'UTC'];

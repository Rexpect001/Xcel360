// Time-zone helpers for <input type="datetime-local">, which has no zone of its
// own: the browser would read it in the admin's computer zone. These read and
// write the input's "YYYY-MM-DDTHH:mm" text in a zone the admin picks instead.

export const DEFAULT_EVENT_TZ = 'Africa/Lagos'

export const EVENT_TIMEZONES = [
  { value: 'Africa/Lagos', label: 'West Africa Time (WAT, Lagos)' },
  { value: 'Africa/Accra', label: 'GMT (Accra)' },
  { value: 'Africa/Johannesburg', label: 'South Africa (SAST)' },
  { value: 'Africa/Nairobi', label: 'East Africa Time (EAT, Nairobi)' },
  { value: 'Europe/London', label: 'UK (London)' },
  { value: 'Europe/Berlin', label: 'Central Europe (CET)' },
  { value: 'America/New_York', label: 'US Eastern' },
  { value: 'America/Chicago', label: 'US Central' },
  { value: 'America/Los_Angeles', label: 'US Pacific' },
] as const

/** Minutes the zone is ahead of UTC at the given instant (WAT -> 60). */
function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at)
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'))
  return Math.round((asUtc - at.getTime()) / 60000)
}

/** "2026-12-27T19:30" read as a wall-clock time in `timeZone` -> the real instant. */
export function zonedInputToDate(value: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return null
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  // Guess with the offset at the wall time, then correct once for DST edges.
  let instant = wall - offsetMinutes(new Date(wall), timeZone) * 60000
  instant = wall - offsetMinutes(new Date(instant), timeZone) * 60000
  return new Date(instant)
}

/** A stored instant -> the "YYYY-MM-DDTHH:mm" text it shows as in `timeZone`. */
export function dateToZonedInput(date: Date | string, timeZone: string): string {
  const d = new Date(date)
  const shifted = new Date(d.getTime() + offsetMinutes(d, timeZone) * 60000)
  return shifted.toISOString().slice(0, 16)
}

/** "Saturday, 27 December 2026, 19:30 WAT" for checking what was picked. */
export function formatInWAT(date: Date | string): string {
  return new Date(date).toLocaleString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: DEFAULT_EVENT_TZ,
  }) + ' WAT'
}

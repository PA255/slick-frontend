/* Local-time date helpers.
   Never use `date.toISOString().slice(0, 10)` for "today": that is the UTC date,
   which in IST is still yesterday until 05:30. */

const pad = n => String(n).padStart(2, '0')

/** YYYY-MM-DD for the given date in the user's local timezone. */
export function toLocalISO(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Today as YYYY-MM-DD (local). */
export const todayISO = () => toLocalISO(new Date())

/** Last day of a month as YYYY-MM-DD (local). month is 1-12. */
export function lastDayOfMonthISO(year, month) {
  return toLocalISO(new Date(year, month, 0))
}

/** "14:05" or "14:05:00" → "2:05 PM". Returns '—' for empty input. */
export function formatTime12(hhmm) {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return '—'
  const [h, m] = hhmm.split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return '—'
  const suffix = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 || 12}:${pad(m)} ${suffix}`
}

/** Indian financial year label for a date, e.g. "FY 2026-27" (Apr–Mar). */
export function financialYearLabel(date = new Date()) {
  const y = date.getFullYear()
  const start = date.getMonth() >= 3 ? y : y - 1
  return `FY ${start}-${String(start + 1).slice(-2)}`
}

/** Years for a picker: from `from` up to next year. */
export function yearOptions(from = 2024) {
  const last = new Date().getFullYear() + 1
  return Array.from({ length: last - from + 1 }, (_, i) => from + i)
}

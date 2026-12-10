// Pure date and limit math, except householdDay, which reads APP_TZ and the clock. Dates are local calendar days as
// 'YYYY-MM-DD'; money is integer hundredths.

export type ISODate = string

/** Which way an entry moves money: spent, or come in. */
export type EntryKind = 'expense' | 'income'

export type Cycle = {
  start: ISODate
  end: ISODate
  length: number
  // 1-based day of the cycle that `today` falls on.
  dayIndex: number
}

export type LimitState = 'over' | 'ahead' | 'ok' | 'none'

const pad = (n: number) => String(n).padStart(2, '0')

export const iso = (y: number, m: number, d: number): ISODate => `${y}-${pad(m)}-${pad(d)}`

export function parts(date: ISODate) {
  const [y, m, d] = date.split('-').map(Number)
  return { y, m, d }
}

export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

const toUTC = (date: ISODate) => {
  const { y, m, d } = parts(date)
  return Date.UTC(y, m - 1, d)
}

export function addDays(date: ISODate, n: number): ISODate {
  const t = new Date(toUTC(date) + n * 86_400_000)
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

export const diffDays = (from: ISODate, to: ISODate) => Math.round((toUTC(to) - toUTC(from)) / 86_400_000)

export const weekday = (date: ISODate) => new Date(toUTC(date)).getUTCDay()

/** A 'YYYY-MM' month moved by n months. */
export const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

/** The days a month grid shows: whole weeks from the week start (0 Sunday, 1 Monday) that cover the month. */
export function monthCells(month: string, weekStart: number): ISODate[] {
  const [y, m] = month.split('-').map(Number)
  const first = iso(y, m, 1)
  // Days before the 1st fill the first week; days after the last fill the final one.
  const lead = (weekday(first) - weekStart + 7) % 7
  return Array.from({ length: Math.ceil((lead + daysInMonth(y, m)) / 7) * 7 }, (_, i) => addDays(first, i - lead))
}

/** The calendar day a moment falls on in the household's time zone: APP_TZ, else UTC. */
export const householdDay = (at: Date = new Date()): ISODate =>
  new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TZ || 'UTC' }).format(at)

/** The cycle start in a given month: startDay clamped to that month's length. */
function startIn(y: number, m: number, startDay: number): ISODate {
  return iso(y, m, Math.min(startDay, daysInMonth(y, m)))
}

export function cycleFor(today: ISODate, startDay: number): Cycle {
  const { y, m } = parts(today)
  const thisMonth = startIn(y, m, startDay)
  const start =
    today >= thisMonth ? thisMonth : startIn(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1, startDay)
  const s = parts(start)
  const nextStart = startIn(s.m === 12 ? s.y + 1 : s.y, s.m === 12 ? 1 : s.m + 1, startDay)
  const end = addDays(nextStart, -1)
  return { start, end, length: diffDays(start, end) + 1, dayIndex: diffDays(start, today) + 1 }
}

/** The cycle before `cycle`, with today set to its matching day (capped at its last day). */
export function previousCycle(cycle: Cycle, startDay: number): Cycle {
  const prev = cycleFor(addDays(cycle.start, -1), startDay)
  const dayIndex = Math.min(cycle.dayIndex, prev.length)
  return { ...prev, dayIndex }
}

/** State of a per-cycle limit: over the limit, ahead of an even pace, or fine. */
export function cycleLimitState(spent: number, limit: number, dayIndex: number, length: number) {
  const pace = Math.round((limit * dayIndex) / length)
  const state: LimitState = spent > limit ? 'over' : spent > pace ? 'ahead' : 'ok'
  return { state, pace, left: limit - spent }
}

/** State of a strict per-day limit. */
export const dayLimitState = (spent: number, limit: number): LimitState => (spent > limit ? 'over' : 'ok')

export type StripDay = { date: ISODate; spent: number; state: 'under' | 'over' | 'today' | 'future' }

/** One square per day of the cycle for a per-day limit. */
export function dayStrip(cycle: Cycle, today: ISODate, spentByDay: Map<ISODate, number>, limit: number): StripDay[] {
  return Array.from({ length: cycle.length }, (_, i) => {
    const date = addDays(cycle.start, i)
    const spent = spentByDay.get(date) ?? 0
    const state = date > today ? 'future' : date === today ? 'today' : spent > limit ? 'over' : 'under'
    return { date, spent, state }
  })
}

const rank: Record<LimitState, number> = { over: 0, ahead: 1, ok: 2, none: 3 }

/** Problems first: over, then ahead of pace, then the rest by share of limit used. */
export function sortByState<T extends { state: LimitState; spent: number; limit: number }>(rows: T[]): T[] {
  const used = (r: T) => (r.limit > 0 ? r.spent / r.limit : 0)
  return [...rows].sort((a, b) => rank[a.state] - rank[b.state] || used(b) - used(a) || b.spent - a.spent)
}

/** Facts read off a range's expenses, `from` to `to` inclusive: average per weekday (Monday first), the biggest day, the most-logged label. */
export function rangeFacts(rows: Array<{ amount: number; occurredOn: ISODate; label: string }>, from: ISODate, to: ISODate) {
  if (!rows.length) return null
  const days = diffDays(from, to) + 1
  const byDate = new Map<ISODate, number>()
  const counts = new Map<string, number>()
  const weekdayTotal = Array(7).fill(0) as number[]
  for (const r of rows) {
    byDate.set(r.occurredOn, (byDate.get(r.occurredOn) ?? 0) + r.amount)
    if (r.label) counts.set(r.label, (counts.get(r.label) ?? 0) + 1)
    weekdayTotal[(weekday(r.occurredOn) + 6) % 7] += r.amount
  }
  // How many of each weekday the range has, so each bar is an average, not a total.
  const weekdayDays = Array(7).fill(0) as number[]
  for (let d = 0; d < days; d++) weekdayDays[(weekday(addDays(from, d)) + 6) % 7]++
  const [bigDate, bigAmount] = [...byDate].sort((a, b) => b[1] - a[1])[0]
  const most = [...counts].sort((a, b) => b[1] - a[1])[0]
  return {
    days,
    weekday: weekdayTotal.map((v, i) => (weekdayDays[i] ? Math.round(v / weekdayDays[i] / 100) * 100 : 0)),
    biggest: { date: bigDate, amount: bigAmount },
    most: most ? { name: most[0], count: most[1] } : null,
  }
}

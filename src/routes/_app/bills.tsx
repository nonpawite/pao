import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { CaretLeft, CaretRight, Plus, Receipt } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { z } from 'zod'

import { BillForm, draftFrom, useNewDraft } from '#/components/app/bill-form'
import type { BillDraft } from '#/components/app/bill-form'
import { BillRows, BillStatus, PayButton } from '#/components/app/bills'
import { Button } from '#/components/ui/button'
import { useCategoryColor } from '#/components/app/charts'
import { useActivePocket, useMoney, useShell, useT } from '#/components/app/context'
import { PocketTabs } from '#/components/app/frame'
import { Board, CategoryGlyph, Figure, PageTitle, Segmented, Tile, boardGrid, pageMain } from '#/components/app/kit'
import { isOwed, perMonthByAccount, timesAYear } from '#/lib/bills'
import { addDays, daysInMonth, diffDays, iso, monthCells, parts, shiftMonth } from '#/lib/budget'
import { ordinal } from '#/lib/i18n'
import { cn } from '#/lib/utils'
import { getBillsPage } from '#/server/bills'
import type { BillsPage } from '#/server/bills'

export const Route = createFileRoute('/_app/bills')({
  validateSearch: z.object({
    view: z.enum(['list', 'calendar']).optional(),
    m: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
  }),
  loaderDeps: ({ search }) => ({ m: search.m }),
  loader: ({ deps }) => getBillsPage({ data: { month: deps.m } }),
  component: Bills,
})

type Bill = BillsPage['monthBills'][number]

/** What a bill counts for in the month: what was paid, else what it costs or last cost; nothing once skipped. */
const worth = (b: Bill) => (b.state === 'skipped' ? 0 : (b.paidAmount ?? b.amount ?? b.lastPaid ?? 0))

/** Every bill of the pocket: a list to manage them, or the calendar of a month. Both open the same bill form. */
function Bills() {
  const data = Route.useLoaderData()
  const { view = 'list' } = Route.useSearch()
  const pocket = useActivePocket()
  const navigate = useNavigate({ from: Route.fullPath })
  const { t } = useT()
  const newDraft = useNewDraft()
  const [draft, setDraft] = useState<BillDraft | null>(null)
  // The day the calendar's arrow keys reached in another month: its grid focuses it once that month is drawn.
  const focusDay = useRef<string | null>(null)
  const edit = pocket.role === 'owner' ? (b: Parameters<typeof draftFrom>[0]) => setDraft(draftFrom(b)) : undefined
  const add = (date?: string) => setDraft(newDraft(date))
  const switcher = (className: string) => (
    <Segmented
      label={t('view')}
      value={view}
      onChange={(v) => void navigate({ search: (s) => ({ ...s, view: v === 'list' ? undefined : v }) })}
      options={[
        { value: 'list', label: t('list') },
        { value: 'calendar', label: t('calendar') },
      ]}
      className={className}
    />
  )

  return (
    <main className={pageMain}>
      {/* Desktop keeps the controls in the title row; the phone gives them their own rows so the title keeps its room. */}
      <PageTitle
        title={t('bills')}
        sub={pocket.name}
        aside={
          <div className="hidden items-center gap-4 lg:flex">
            {view === 'calendar' && <MonthNav month={data.month} today={data.today} />}
            {switcher('w-60')}
          </div>
        }
      />
      <PocketTabs className="lg:hidden" />
      <div className="grid gap-2 lg:hidden">
        {switcher('w-full')}
        {view === 'calendar' && <MonthNav month={data.month} today={data.today} />}
      </div>
      {view === 'calendar' ? (
        <CalendarView key={data.month} data={data} onEdit={edit} onAdd={add} focusDay={focusDay} />
      ) : (
        <ListView data={data} onEdit={edit} onAdd={add} />
      )}
      <BillForm draft={draft} setDraft={setDraft} />
    </main>
  )
}

// The amount and Next columns grow past their widths for a long figure or status and take the room from the name.
const deskCols = 'lg:grid lg:grid-cols-[minmax(0,1fr)_132px_minmax(96px,auto)_minmax(110px,auto)]'
const listCols = `grid grid-cols-[minmax(0,1fr)_minmax(68px,auto)_minmax(60px,auto)] items-center gap-x-3 @max-[18rem]:grid-cols-1 ${deskCols}`
// A row wraps on the phone, so at a large text size the amount and Next drop under the name instead of covering it.
const rowCols = `flex flex-wrap items-center gap-x-3 gap-y-1.5 ${deskCols}`

/** The pocket's bills as a timetable, soonest first, with what they cost a month and a year. */
function ListView({ data, onEdit, onAdd }: { data: BillsPage; onEdit?: (b: Parameters<typeof draftFrom>[0]) => void; onAdd: (date?: string) => void }) {
  const { t, day, locale, names } = useT()
  const pocket = useActivePocket()
  const { money } = useMoney()
  const cost = (b: BillsPage['bills'][number]) => b.amount ?? b.lastPaid ?? 0
  // Ended bills move to their own list once nothing is left to pay; paused and ended ones cost nothing.
  const ended = data.bills.filter((b) => b.ended && !isOwed(b.state))
  const active = data.bills.filter((b) => !ended.includes(b))
  const perYear = active.filter((b) => !b.paused && !b.ended).reduce((s, b) => s + cost(b) * timesAYear(b), 0)
  const perMonth = Math.round(perYear / 12)
  // Only the viewer's own accounts: anyone else's bill comes back with no account (pocketBills).
  const shell = useShell()
  const byAccount = [...perMonthByAccount(active)].filter(([, v]) => v > 0)
  const accountName = (id: string | null) => shell.accounts.find((a) => a.id === id)?.name ?? t('noBankAccount')
  const toPay = data.toPay
  // The day it falls on: a weekday, a day of the month, or a date in the year.
  const on = (b: BillsPage['bills'][number]) => {
    const { y, m, d } = parts(b.firstDue)
    if (b.unit === 'week') return names.weekdaysLong[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7]
    if (b.unit === 'year') return t('dateDay', { day: d, month: names.months[m - 1] })
    return d === 31 ? t('lastDay') : ordinal(locale, d)
  }
  const when = (b: BillsPage['bills'][number]) => {
    if (b.unit === 'month' && b.every === 1 && parts(b.firstDue).d === 31) return b.paused ? `${t('pausedState')} · ${t('lastDay')}` : t('lastDay')
    const n = b.every
    const how = { week: n === 1 ? t('weekly') : t('everyWeeks', { n }), month: n === 1 ? t('monthly') : t('everyMonths', { n }), year: n === 1 ? t('yearly') : t('everyYears', { n }) }[b.unit]
    return `${b.paused ? `${t('pausedState')} · ` : ''}${how} · ${on(b)}`
  }
  const next = (b: BillsPage['bills'][number]) => {
    if (b.state === 'late') {
      const n = diffDays(b.due!, data.today)
      return <span className="text-over-text">{n === 1 ? t('billLateOne') : t('billLate', { n })}</span>
    }
    if (b.state === 'today') return <span className="font-medium text-ink">{t('billToday')}</span>
    if (b.paused) return t('pausedState')
    if (b.trialDaysLeft !== null) return b.trialDaysLeft === 1 ? t('trialLeftOne') : t('trialLeft', { n: b.trialDaysLeft })
    return b.next ? day(b.next) : t('endedBills')
  }
  // The name's button stretches over the row, so a tap anywhere edits; Mark paid sits above it.
  const row = (b: BillsPage['bills'][number]) => (
          <div
            key={b.id}
            className={cn(rowCols, 'relative -mx-2 border-t border-board-line px-2 py-3 transition-colors', onEdit && 'hover:bg-flap')}
          >
            <button
              type="button"
              data-bill={b.id}
              disabled={!onEdit}
              onClick={() => onEdit?.(b)}
              className="flex min-w-0 flex-1 basis-[8em] items-center gap-3 text-left outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-(--focus) disabled:cursor-default"
            >
              <CategoryGlyph name={pocket.categories.find((c) => c.id === b.categoryId)?.name ?? ''} className="size-7" />
              <span className="grid min-w-0">
                <span className="line-clamp-2 text-[16px] font-medium break-words lg:truncate">{b.name}</span>
                <span className="truncate text-[12px] text-on-board-2">
                  {/* The phone has no Repeats column, so the day rides along here. */}
                  <span className="lg:hidden">
                    {on(b)} ·{' '}
                  </span>
                  {pocket.categories.find((c) => c.id === b.categoryId)?.name}
                </span>
              </span>
            </button>
            <span className="caps hidden text-[12px] text-on-board-2 lg:block">{when(b)}</span>
            <span className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5 lg:contents">
              <span className="min-w-[68px] text-right font-board text-[17px] font-semibold">
                {b.amount !== null ? money(b.amount) : <span className="text-[13px] text-on-board-2">{t('varies')}</span>}
              </span>
              <span className="caps grid min-w-[60px] justify-items-end gap-1.5 text-right text-[12px] text-on-board-2">
                {next(b)}
                {isOwed(b.state) ? <PayButton bill={b} /> : b.state === 'paid' && <BillStatus state="paid" due={b.due!} today={data.today} />}
              </span>
            </span>
          </div>
  )

  // No bills yet: one panel that says so and offers the first one, not a table header over zeros.
  if (!data.bills.length)
    return (
      <Board className="justify-items-start gap-4 lg:p-6">
        <Receipt aria-hidden className="size-9 text-on-board-2" />
        <span className="grid gap-1">
          <span className="font-medium">{t('noBills')}</span>
          <span className="text-[15px] text-on-board-2">{onEdit && !pocket.categories.length ? t('noCategories') : t('noBillsHint')}</span>
        </span>
        {onEdit && pocket.categories.length > 0 && (
          <Button onClick={() => onAdd()}>
            <Plus aria-hidden weight="bold" />
            {t('addBill')}
          </Button>
        )}
      </Board>
    )

  return (
    <div className={boardGrid}>
      <Tile
        title={t('aMonth')}
        aside={data.bills.length === 1 ? t('billOne') : t('billCount', { n: data.bills.length })}
        className="lg:col-span-2 lg:col-start-5 lg:row-start-1"
      >
        <span className="font-board text-[32px] leading-none font-semibold">{money(perMonth)}</span>
        <dl className="grid gap-2 font-board text-[12px] font-semibold">
          <Fact label={t('aYear')} value={money(perYear)} />
          <Fact label={t('toPayThisCycle')} value={money(toPay)} />
        </dl>
        {/* The month's split by account is its own group, so it never reads as more totals. */}
        {(byAccount.length > 1 || (byAccount.length === 1 && byAccount[0][0] !== null)) && (
          <dl className="grid gap-2 border-t border-board-line pt-3 font-board text-[12px] font-semibold">
            {byAccount.map(([id, v]) => (
              <Fact key={id ?? 'none'} label={t('accountPerMonth', { name: accountName(id) })} value={money(v)} />
            ))}
          </dl>
        )}
        {onEdit && pocket.categories.length > 0 && (
          <button
            type="button"
            onClick={() => onAdd()}
            className="caps -mb-2 flex min-h-11 items-center gap-2 border-t border-board-line text-[13px]"
          >
            <Plus aria-hidden className="size-4" weight="bold" />
            {t('addBill')}
          </button>
        )}
      </Tile>

      <Board className="@container content-start lg:col-span-4 lg:col-start-1 lg:row-start-1 lg:p-5">
        <div className={cn(listCols, 'caps pb-2.5 text-[12px] leading-4 text-on-board-2')}>
          <h2>{t('bills')}</h2>
          <span className="hidden lg:block">{t('repeats')}</span>
          <span className="text-right @max-[18rem]:hidden">{t('amount')}</span>
          <span className="text-right @max-[18rem]:hidden">{t('colNext')}</span>
        </div>
        {active.map(row)}
        {ended.length > 0 && (
          <h3 className="caps mt-4 border-t border-board-line pt-3 pb-1 text-[12px] text-on-board-2">{t('endedBills')}</h3>
        )}
        {ended.map(row)}
      </Board>
    </div>
  )
}

/** The calendar on month `m`; this month needs no `m`. */
const monthSearch = (m: string, today: string) => ({ view: 'calendar' as const, m: m === today.slice(0, 7) ? undefined : m })

/** ‹ month › in the title row, as Subly's calendar has it; the month's name returns to this month. */
function MonthNav({ month, today }: { month: string; today: string }) {
  const navigate = useNavigate({ from: Route.fullPath })
  const { t, month: monthLabel } = useT()
  const thisMonth = today.slice(0, 7)
  const go = (m: string) => void navigate({ search: monthSearch(m, today) })
  const arrow = 'grid size-11 place-items-center rounded-sm text-ink-2 transition-colors hover:bg-plate hover:text-ink lg:size-9'
  return (
    <div className="flex items-center justify-between gap-1">
      <button type="button" aria-label={t('prevMonth')} onClick={() => go(shiftMonth(month, -1))} className={arrow}>
        <CaretLeft className="size-4" />
      </button>
      <button
        type="button"
        disabled={month === thisMonth}
        onClick={() => go(thisMonth)}
        title={month === thisMonth ? undefined : t('thisMonthLink')}
        className="h-11 min-w-36 rounded-sm px-2 text-center text-[15px] font-medium enabled:hover:bg-plate lg:h-9"
      >
        {monthLabel(month)}
      </button>
      <button type="button" aria-label={t('nextMonth')} onClick={() => go(shiftMonth(month, 1))} className={arrow}>
        <CaretRight className="size-4" />
      </button>
    </div>
  )
}

/**
 * Subly's calendar with our bills in it: the month grid is the panel, full weekday names across the top,
 * days outside the month shaded, today in a badge of the pocket's colour. Beside it, the month's total and
 * its biggest day, then the month's bills (or the picked day's) in a list panel.
 */
function CalendarView({
  data,
  onEdit,
  onAdd,
  focusDay,
}: {
  data: BillsPage
  onEdit?: (b: Parameters<typeof draftFrom>[0]) => void
  onAdd: (date?: string) => void
  focusDay: RefObject<string | null>
}) {
  const shell = useShell()
  const navigate = useNavigate({ from: Route.fullPath })
  const pocket = useActivePocket()
  const { t, day, month: monthLabel, names } = useT()
  const { money } = useMoney()
  const [picked, setPicked] = useState<string | null>(null)
  const owner = pocket.role === 'owner'

  const [y, m] = data.month.split('-').map(Number)
  const first = iso(y, m, 1)
  const length = daysInMonth(y, m)
  const cells = monthCells(data.month, shell.user.weekStart)
  const payday = iso(y, m, Math.min(data.payday, length))
  // Names come Monday first; turn them to start on the user's day.
  const weekdays = (list: string[]) => Array.from({ length: 7 }, (_, i) => list[(shell.user.weekStart + i + 6) % 7])
  const [long, short] = [weekdays(names.weekdaysLong), weekdays(names.weekdays)]
  const last = iso(y, m, length)
  // The month is one Tab stop, on today (or the 1st); arrows move within it, as in the date picker.
  const [cursor, setCursor] = useState(() => focusDay.current ?? (data.today.slice(0, 7) === data.month ? data.today : first))
  const gridRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focusDay.current) return
    gridRef.current?.querySelector<HTMLElement>(`[data-day="${focusDay.current}"]`)?.focus()
    focusDay.current = null
  }, [focusDay])

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const days: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    const col = cells.indexOf(cursor) % 7
    const inMonth = (d: string) => (d < first ? first : d > last ? last : d)
    const page = (n: number) => {
      const [py, pm] = shiftMonth(data.month, n).split('-').map(Number)
      return iso(py, pm, Math.min(Number(cursor.slice(8)), daysInMonth(py, pm)))
    }
    const next =
      e.key in days
        ? addDays(cursor, days[e.key])
        : e.key === 'Home'
          ? inMonth(addDays(cursor, -col))
          : e.key === 'End'
            ? inMonth(addDays(cursor, 6 - col))
            : e.key === 'PageUp' || e.key === 'PageDown'
              ? page(e.key === 'PageUp' ? -1 : 1)
              : null
    if (!next) return
    e.preventDefault()
    if (next.slice(0, 7) === data.month) return gridRef.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus()
    // Past the month's edge: show that month, whose grid then focuses the day.
    focusDay.current = next
    void navigate({ search: monthSearch(next.slice(0, 7), data.today) })
  }

  const onDay = new Map<string, Bill[]>()
  for (const b of data.monthBills) onDay.set(b.due!, [...(onDay.get(b.due!) ?? []), b])
  const total = data.monthBills.reduce((s, b) => s + worth(b), 0)
  const paid = data.monthBills.reduce((s, b) => s + (b.state === 'paid' ? (b.paidAmount ?? 0) : 0), 0)
  const toPay = data.monthBills.reduce((s, b) => s + b.setAside, 0)
  const biggest = [...onDay].map(([d, bs]) => ({ d, sum: bs.reduce((s, b) => s + worth(b), 0) })).sort((a, b) => b.sum - a.sum)[0]
  const shown = picked ? (onDay.get(picked) ?? []) : data.monthBills
  const statLabel = 'text-[13px] text-ink-2'

  return (
    <div className={boardGrid}>
      <div
        ref={gridRef}
        role="group"
        aria-label={monthLabel(data.month)}
        onKeyDown={onKey}
        className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-board-line bg-board-line lg:col-span-4"
      >
        {long.map((name, i) => (
          <span key={name} aria-hidden className="bg-board py-1.5 text-center text-[12px] leading-5 text-ink-2 lg:text-[13px]">
            <span className="lg:hidden">{short[i]}</span>
            <span className="hidden lg:inline">{name}</span>
          </span>
        ))}
        {cells.map((d, i) => (
          <DayCell
            key={d}
            // The bottom corners round with the grid (its 8px less the 1px border), so a selection outline follows them.
            className={i === cells.length - 7 ? 'rounded-bl-[7px]' : i === cells.length - 1 ? 'rounded-br-[7px]' : undefined}
            date={d}
            inMonth={d.slice(0, 7) === data.month}
            today={d === data.today}
            payday={d === payday ? (pocket.kind === 'personal' ? t('payday') : t('cycleStartShort')) : undefined}
            picked={d === picked}
            tabIndex={d === cursor ? 0 : -1}
            onFocus={() => setCursor(d)}
            bills={d.slice(0, 7) === data.month ? (onDay.get(d) ?? []) : []}
            onPick={() => setPicked(picked === d ? null : d)}
          />
        ))}
      </div>

      {/* The month's figures and its bills stack beside the grid, each as tall as its content. */}
      <div className="grid content-start gap-3 lg:col-span-2 lg:gap-4">
        {/* With no bills this month its figures would all be zero; the list below says so instead. */}
        {data.monthBills.length > 0 && (
          <Tile title={t('billsInMonth', { month: monthLabel(data.month) })} aside={data.monthBills.length === 1 ? t('billOne') : t('billCount', { n: data.monthBills.length })}>
            <Figure text={money(total)} className="text-[30px]" />
            {total > 0 && (
              <span aria-hidden className="flex h-1 bg-board-line">
                <span className="bg-ink" style={{ width: `${(paid / total) * 100}%` }} />
                <span className="set-aside text-on-board-2" style={{ width: `${(toPay / total) * 100}%` }} />
              </span>
            )}
            <dl className="grid gap-2 text-[13px]">
              <Fact label={t('paidLabel')} value={money(paid)} />
              <Fact label={t('toPay')} value={money(toPay)} />
              <Fact label={t('biggestDay')} value={biggest && biggest.sum > 0 ? `${day(biggest.d)} · ${money(biggest.sum)}` : '—'} />
            </dl>
          </Tile>
        )}

        <div className="board grid rounded-lg">
          <div className="flex items-center justify-between gap-3 border-b border-board-line px-4 py-3">
            <h2 className={statLabel}>{picked ? day(picked, true) : t('thisMonthLink')}</h2>
            {picked && (
              <button type="button" onClick={() => setPicked(null)} className="-my-3 -mr-2 h-11 px-2 text-[13px] text-ink-2 hover:text-ink">
                {t('thisMonthLink')}
              </button>
            )}
          </div>
          {shown.length ? (
            <div className="px-4 pb-1 [&>div>div:first-child]:border-t-0">
              <BillRows bills={shown} today={data.today} onEdit={onEdit} />
            </div>
          ) : (
            <p className="px-4 py-10 text-center text-[15px] text-ink-2">{t('noBillsMonth')}</p>
          )}
          {owner && pocket.categories.length > 0 && (
            <button
              type="button"
              onClick={() => onAdd(picked ?? (data.month === data.today.slice(0, 7) ? data.today : first))}
              className="flex items-center gap-2 border-t border-board-line px-4 py-3 text-[14px] font-medium hover:bg-plate"
            >
              <Plus aria-hidden className="size-4" weight="bold" />
              {picked ? `${t('addBill')} · ${day(picked)}` : t('addBill')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="caps flex justify-between gap-3">
      <dt className="text-on-board-2">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/**
 * A day of the month. Desktop lists its bills by name; the phone keeps a mark per bill and the day's amount.
 * Paid bills dim with a tick, a late one turns red, a skipped one is struck through.
 */
function DayCell({
  date,
  inMonth,
  today,
  payday,
  picked,
  bills,
  onPick,
  tabIndex,
  onFocus,
  className,
}: {
  date: string
  inMonth: boolean
  today: boolean
  /** The pocket's cycle start: "Payday" for a person, "Cycle starts" for a shared pocket. */
  payday?: string
  picked: boolean
  bills: Bill[]
  onPick: () => void
  tabIndex: number
  onFocus: () => void
  className?: string
}) {
  const { t, day } = useT()
  const color = useCategoryColor()
  const pocket = useActivePocket()
  const { money, compact } = useMoney()
  const owed = bills.filter((b) => isOwed(b.state)).reduce((s, b) => s + worth(b), 0)
  const late = bills.some((b) => b.state === 'late')
  const tone = (b: Bill) => (b.state === 'late' ? 'text-over-text' : b.state === 'paid' || b.state === 'skipped' ? 'text-on-board-2' : '')
  const cat = (b: Bill) => pocket.categories.find((c) => c.id === b.categoryId)?.name ?? ''

  return (
    <button
      type="button"
      data-day={date}
      tabIndex={tabIndex}
      onFocus={onFocus}
      aria-pressed={picked}
      aria-current={today ? 'date' : undefined}
      disabled={!inMonth}
      onClick={onPick}
      // The phone shows a bill's state only as a coloured mark, so the label says it in words.
      aria-label={[
        day(date, true),
        today ? t('today') : null,
        payday && inMonth ? payday : null,
        ...bills.map((b) => {
          const state = b.state === 'late' ? t('billLateShort') : b.state === 'paid' ? t('billPaid') : b.state === 'skipped' ? t('billSkipped') : null
          return [b.name, money(worth(b)), state].filter(Boolean).join(' ')
        }),
      ]
        .filter(Boolean)
        .join(', ')}
      className={cn(
        // The focus ring sits inside the cell, where the neighbouring cells cannot cover it.
        'relative grid min-h-[56px] content-start justify-items-center gap-1 p-1.5 text-left transition-colors focus-visible:-outline-offset-2 lg:min-h-28 lg:justify-items-start lg:p-2.5',
        // Days outside the month are shaded, as Subly does; today's date sits in a badge of the pocket's colour.
        inMonth ? 'bg-board enabled:hover:bg-plate/60' : 'bg-plate',
        picked && 'ring-1 ring-ink ring-inset',
        className,
      )}
    >
      <span className="flex w-full items-center justify-center gap-1 lg:justify-between">
        <span
          className={cn(
            'font-board text-[12px] lg:text-[13px]',
            // Forced colours drop the badge's fill, so an outline keeps today marked.
            !inMonth
              ? 'text-ink-3'
              : today
                ? 'rounded-[5px] bg-sign px-1.5 py-0.5 font-semibold text-sign-ink forced-colors:outline'
                : cn('text-ink-2', payday && 'max-lg:font-semibold max-lg:text-ink'),
          )}
        >
          {Number(date.slice(8))}
        </span>
        {payday && inMonth && <span className="caps hidden text-[11px] text-ink-2 lg:inline">{payday}</span>}
      </span>
      {/* The phone has no room for the word: payday's date turns ink and bold over a short accent line, like the active tab's. */}
      {payday && inMonth && <span aria-hidden className="-mt-0.5 h-0.5 w-3.5 rounded-full bg-sign lg:hidden" />}

      {/* Phone: a mark per bill and what is still owed that day. A late bill's mark is a red ring, so it reads without colour. */}
      {bills.length > 0 && (
        <span className="grid justify-items-center gap-0.5 lg:hidden">
          <span className="flex gap-0.5">
            {bills.slice(0, 4).map((b) => (
              <i
                key={b.id}
                aria-hidden
                className={cn('size-1.5', b.state === 'late' && 'rounded-full border-[1.5px] border-over', b.state === 'paid' || b.state === 'skipped' ? 'bg-on-board-2/50' : '')}
                style={b.state === 'late' || b.state === 'paid' || b.state === 'skipped' ? undefined : { background: color(cat(b)) }}
              />
            ))}
          </span>
          {owed > 0 && (
            // Compact (฿13k) to fit the cell; a letter sign (CHF) wraps above its figure instead of spilling out.
            <span className={cn('text-center font-board text-[11px] leading-tight font-semibold', late ? 'text-over-text' : 'text-on-board-2')}>
              {compact(owed).replace(/\s/g, ' ')}
            </span>
          )}
        </span>
      )}

      {/* Desktop: each bill by name. */}
      <span className="hidden gap-1 lg:grid">
        {bills.slice(0, 3).map((b) => (
          <span
            key={b.id}
            className={cn(
              'grid grid-cols-[6px_minmax(0,1fr)] items-center gap-x-1.5 text-[12px] leading-tight',
              tone(b),
              b.state === 'skipped' && 'line-through',
            )}
          >
            <i
              aria-hidden
              className="size-1.5"
              style={{
                background: b.state === 'paid' || b.state === 'skipped' ? 'currentColor' : color(cat(b)),
              }}
            />
            <span className="truncate">{b.name}</span>
            <span className="col-start-2 font-board text-[11px] font-semibold">
              {b.amount === null && b.state !== 'paid' ? '~' : ''}
              {money(worth(b))}
              {b.state === 'paid' ? ' ✓' : ''}
            </span>
          </span>
        ))}
        {bills.length > 3 && <span className="text-[11px] text-on-board-2">+{bills.length - 3}</span>}
      </span>
    </button>
  )
}

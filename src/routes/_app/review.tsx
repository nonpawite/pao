import { Link, createFileRoute, stripSearchParams, useNavigate } from '@tanstack/react-router'
import { ArrowDownRight, ArrowUpRight, CaretRight, CaretUp } from '@phosphor-icons/react'
import { z } from 'zod'

import { CycleBars, DailyBars, RunningTotal, WeekdayBars, WhereItWent, useCategoryColor } from '#/components/app/charts'
import { useActivePocket, useMoney, useT } from '#/components/app/context'
import { PocketChip, PocketTabs } from '#/components/app/frame'
import { Board, BoardLine, CategoryGlyph, Figure, PageTitle, Segmented, Tile, boardGrid, pageMain } from '#/components/app/kit'
import { cn } from '#/lib/utils'
import { getReview } from '#/server/review'
import type { ReviewData } from '#/server/review'

const search = z.object({ range: z.enum(['cycle', 'last3', 'year']).default('cycle').catch('cycle') })

export const Route = createFileRoute('/_app/review')({
  validateSearch: search,
  // This cycle is the default, so a plain /review stays plain.
  search: { middlewares: [stripSearchParams({ range: 'cycle' })] },
  loaderDeps: ({ search }) => ({ range: search.range }),
  loader: ({ deps }) => getReview({ data: { range: deps.range } }),
  component: Review,
})

function Review() {
  const data = Route.useLoaderData()
  const navigate = useNavigate({ from: '/review' })
  const { t, range, day, names } = useT()
  const { money } = useMoney()
  const facts = data.facts
  const partial = data.range === 'cycle'
  // A year range starts and ends on the same date, so it needs its years.
  const year = (d: string) => `${day(d)} ${Number(d.slice(0, 4)) + names.yearOffset}`
  // CycleBars drops the cycles before the first entry.
  const cyclesShown = data.history.length - data.history.findIndex((b) => b.hasData || b.current)
  const span = data.from.slice(0, 4) === data.to.slice(0, 4) ? range(data.from, data.to) : `${year(data.from)} – ${year(data.to)}`

  const rangeControl = (className: string) => (
    <Segmented
      label={t('rangeLabel')}
      value={data.range}
      onChange={(r) => navigate({ search: { range: r }, replace: true, resetScroll: false })}
      options={[
        { value: 'cycle', label: t('rangeCycle') },
        { value: 'last3', label: t('rangeLast3') },
        { value: 'year', label: t('rangeYear') },
      ]}
      className={className}
    />
  )

  return (
    <main className={pageMain}>
      {/* The range scopes the whole page, so it sits in the title row; on a phone it comes under the pocket tabs, as on the other pages. */}
      <div className="contents [&>header]:flex-wrap [&>header]:gap-y-3">
        <PageTitle
          title={t('review')}
          sub={`${span}${partial ? ` · ${t('dayOf', { n: data.cycle.dayIndex, total: data.cycle.length })}` : ''}`}
          aside={
            <>
              {rangeControl('hidden lg:ml-auto lg:flex lg:shrink-0 lg:*:flex-auto')}
              {/* Today offers the recap only in a cycle's first days; it stays here while last cycle has entries, as /recap needs. */}
              {data.history.at(-2)?.hasData && (
                <Link to="/recap" className="caps -my-3 grid h-11 shrink-0 place-items-center text-[13px] text-ink underline decoration-2 underline-offset-4">
                  {t('lastCycleRecap')}
                </Link>
              )}
            </>
          }
        />
      </div>
      <PocketTabs className="lg:hidden" />
      {rangeControl('lg:hidden')}

      <div className={boardGrid}>
        <SpentBoard data={data} className="lg:col-span-2" />

        {data.spent > 0 && (
          // The range is in the page title; over several cycles the parts are per-cycle averages, so say so here.
          <Tile title={t('whereItWent')} aside={partial ? undefined : t('perCycleAvg')} className="lg:col-span-4">
            <WhereItWent categories={data.categories} otherLabel={t('otherCategories')} />
          </Tile>
        )}

        {facts && (
          // One panel split three ways, not three cards under the big figure. A figure never breaks, so its column grows
          // past a third at a large text size; the words column gives way and wraps.
          <div className="board grid grid-cols-[repeat(2,minmax(min-content,1fr))_minmax(0,1fr)] divide-x divide-board-line rounded-lg lg:col-span-6">
            <Fact label={t('avgADay')} value={money(facts.avgPerDay)} />
            <Fact label={t('biggestDay')} value={money(facts.biggest.amount)} sub={day(facts.biggest.date, true)} />
            {facts.most && (
              <Fact
                label={t('mostLogged')}
                value={facts.most.name}
                sub={facts.most.count === 1 ? t('timesLoggedOne') : t('timesLogged', { n: facts.most.count })}
                text
              />
            )}
          </div>
        )}

        {data.burn && (
          <Tile title={t('runningTotal')} aside={t('dayOf', { n: data.cycle.dayIndex, total: data.cycle.length })} className="lg:col-span-6">
            <RunningTotal
              current={data.burn.current}
              previous={data.burn.previous}
              plan={data.burn.plan}
              length={data.cycle.length}
              start={data.cycle.start}
              end={data.cycle.end}
            />
          </Tile>
        )}

        {data.burn && (
          <Tile title={t('dayByDay')} aside={t('dayByDayHint')} className="lg:col-span-6">
            <DailyBars running={data.burn.current} plan={data.burn.plan} start={data.cycle.start} length={data.cycle.length} />
          </Tile>
        )}

        {/* The long category list spans two rows; the two short charts stack beside it. */}
        <ByCategory data={data} className="lg:col-span-4 lg:row-span-2" />

        {facts && (
          <Tile title={t('byWeekday')} aside={t('weekdayAvg', { day: names.weekdays[facts.weekday.indexOf(Math.max(...facts.weekday))] })} className="lg:col-span-2">
            <WeekdayBars values={facts.weekday} names={names.weekdays} />
          </Tile>
        )}

        {/* The chart always shows the recent cycles, whatever the range, so it says how many. */}
        <Tile title={t('spentPerCycle')} aside={cyclesShown > 1 ? t('lastNCycles', { n: cyclesShown }) : t('thisCycle')} className="lg:col-span-2">
          <CycleBars bars={data.history} cycle={data.cycle} className="h-36" />
        </Tile>
      </div>
    </main>
  )
}

/** What went out over the chosen range, against last time and against what came in. */
function SpentBoard({ data, className }: { data: ReviewData; className?: string }) {
  const pocket = useActivePocket()
  const { t } = useT()
  const { money } = useMoney()
  const partial = data.range === 'cycle'
  let delta: string | null = null
  if (data.compare !== null) {
    const diff = data.spent - data.compare
    const amount = money(Math.abs(diff))
    delta = partial
      ? t(diff <= 0 ? 'lessThanLast' : 'moreThanLast', { amount, n: data.cycle.dayIndex })
      : t(diff <= 0 ? 'lessThanPrev' : 'moreThanPrev', { amount })
  }
  const less = data.compare !== null && data.spent <= data.compare
  const left = data.earned - data.spent

  return (
    <Board className={cn('content-start lg:p-5', className)}>
      <BoardLine
        left={
          <span className="flex items-center gap-2">
            <PocketChip color={pocket.color} />
            {pocket.name}
          </span>
        }
      />
      <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-2">
        <Figure text={money(data.spent)} className="text-[32px] lg:text-[40px]" />
        <span className="pb-1 text-[15px] text-ink-2">{t('spent')}</span>
      </div>
      {delta && (
        // Amber means a limit's pace; spending more than last time is said in ink.
        <p className={cn('caps mt-3 flex items-center gap-1.5 text-[13px]', less ? 'text-ok-text' : 'text-on-board')}>
          {less ? (
            <ArrowDownRight aria-hidden className="size-4 shrink-0" weight="bold" />
          ) : (
            <ArrowUpRight aria-hidden className="size-4 shrink-0" weight="bold" />
          )}
          {delta}
        </p>
      )}
      {/* Earned as one bar: the white part is spent, the rest is what is left of it. */}
      {data.kind === 'personal' && data.earned > 0 && (
        <>
          <div className="relative mt-5 h-1 bg-board-line">
            <div
              className={cn('absolute inset-y-0 left-0', left < 0 ? 'bg-over' : 'bg-ink')}
              style={{ width: `${Math.min(100, (data.spent / data.earned) * 100)}%` }}
            />
          </div>
          <BoardLine
            className="mt-2.5"
            left={t('ofEarnedAmount', { amount: money(data.earned) })}
            right={
              <span className={cn(left < 0 ? 'text-over-text' : 'text-on-board')}>
                {left < 0
                  ? t('amountOver', { amount: money(-left) })
                  : t(partial ? 'notSpentYetAmount' : 'keptAmount', { amount: money(left) })}
              </span>
            }
          />
        </>
      )}
    </Board>
  )
}

/** Each category on one scale, with its 3-cycle average as a hollow square; a row opens the category. */
function ByCategory({ data, className }: { data: ReviewData; className?: string }) {
  const { t } = useT()
  const { money } = useMoney()
  const color = useCategoryColor()
  const partial = data.range === 'cycle'
  // One scale for every row, so bar lengths compare across categories.
  const top = Math.max(1, ...data.categories.flatMap((x) => [x.value, partial ? (x.average ?? 0) : 0]))
  return (
    <Tile title={t('byCategory')} aside={partial ? t('avgTick') : t('perCycleAvg')} className={className}>
      <div className="grid">
        {data.categories.map((c) => {
          // The 3-cycle average only means something next to this cycle; on longer ranges it equals the value.
          const avg = partial ? c.average : null
          const above = avg !== null && c.value > avg * 1.1
          return (
            <Link
              key={c.id}
              to="/category/$categoryId"
              params={{ categoryId: c.id }}
              className="group -mx-2 grid gap-2.5 border-t border-board-line px-2 py-3 transition-colors hover:bg-flap"
            >
              <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="flex min-w-0 items-center gap-3">
                  <CategoryGlyph name={c.name} className="size-7" />
                  <span className="text-[16px] font-medium break-words">{c.name}</span>
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-1">
                  {/* Above average is said in words, not amber: amber means ahead of a limit's pace. */}
                  {above && (
                    <span className="caps mr-2 flex items-center gap-1 text-[12px]">
                      <CaretUp aria-hidden weight="fill" className="size-3" />
                      {t('vsAvg', { amount: money(c.value - avg!) })}
                    </span>
                  )}
                  <span className="font-board text-[17px] font-semibold">{money(c.value)}</span>
                  <CaretRight aria-hidden className="size-4 text-on-board-2" weight="bold" />
                </span>
              </span>
              <span aria-hidden className="relative h-1 bg-board-line">
                <span className="absolute inset-y-0 left-0" style={{ width: `${(c.value / top) * 100}%`, background: color(c.name) }} />
                {/* The average is a hollow square, so it never reads as Today's pace tick. */}
                {avg !== null && (
                  <span
                    className="absolute top-1/2 size-2.5 -translate-y-1/2 border-2 border-on-board bg-board"
                    style={{ left: `calc(${(avg / top) * 100}% - 5px)` }}
                  />
                )}
              </span>
            </Link>
          )
        })}
      </div>
    </Tile>
  )
}

function Fact({ label, value, sub, text }: { label: string; value: string; sub?: string; text?: boolean }) {
  return (
    <div className={cn('grid content-start gap-1 p-3 break-words lg:p-5', text && 'grid-cols-[minmax(0,1fr)]')}>
      <span className="caps text-[12px] text-on-board-2">{label}</span>
      <span className={cn('font-semibold', text ? 'text-[17px] break-words lg:text-[20px]' : 'font-board text-[17px] whitespace-nowrap lg:text-[26px]')}>{value}</span>
      {sub && <span className="text-[12px] text-on-board-2">{sub}</span>}
    </div>
  )
}


import { Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '#/components/ui/dialog'
import { isOwed } from '#/lib/bills'
import type { BillState } from '#/lib/bills'
import { diffDays } from '#/lib/budget'
import { cn } from '#/lib/utils'
import { payBill, skipBill } from '#/server/bills'
import { deleteEntry } from '#/server/entries'
import { useAddEntry } from './add-entry'
import { useActivePocket, useMoney, useT } from './context'

export type Bill = {
  id: string
  name: string
  amount: number | null
  categoryId: string | null
  bankAccountId: string | null
  unit: 'week' | 'month' | 'year'
  every: number
  firstDue: string
  trial: boolean
  endsAfter: number | null
  endsOn: string | null
  pausedOn: string | null
  due: string | null
  state: BillState | null
  paidAmount: number | null
}

/**
 * After paying or Undo, focus lands on the bill's row (Mark paid may have gone), else the page title,
 * so it never drops to the page.
 */
function focusBill(id: string) {
  const row = document.querySelector<HTMLElement>(`[data-bill="${id}"]:enabled`)
  if (row) return row.focus()
  const title = document.querySelector<HTMLElement>('main h1')
  if (!title) return
  if (!title.hasAttribute('tabindex')) {
    title.tabIndex = -1
    title.addEventListener('blur', () => title.removeAttribute('tabindex'), { once: true })
  }
  title.focus()
}

/** Paid: a fixed bill logs at once with Undo; one that varies opens the add sheet for its amount. */
function usePayBill() {
  const router = useRouter()
  const { t } = useT()
  const { pay } = useAddEntry()
  const pocket = useActivePocket()
  const { money } = useMoney()
  const [busy, setBusy] = useState(false)
  async function run(b: Bill) {
    if (b.amount === null) return pay({ pocketId: pocket.id, billId: b.id, dueOn: b.due!, name: b.name, categoryId: b.categoryId })
    if (busy) return
    setBusy(true)
    try {
      const { id } = await payBill({ data: { id: b.id, dueOn: b.due! } })
      await router.invalidate()
      focusBill(b.id)
      toast.success(t('paidBill', { name: b.name, amount: money(b.amount) }), {
        duration: 10000,
        action: {
          label: t('undo'),
          onClick: async () => {
            try {
              await deleteEntry({ data: { id } })
              await router.invalidate()
              focusBill(b.id)
              toast.success(t('paymentUndone'))
            } catch {
              toast.error(t('somethingWrong'))
            }
          },
        },
      })
    } catch {
      toast.error(t('somethingWrong'))
    } finally {
      setBusy(false)
    }
  }
  return { run, busy }
}

/** Mark paid on an owed bill's row. */
export function PayButton({ bill }: { bill: Bill }) {
  const { t } = useT()
  const paying = usePayBill()
  return (
    <button
      type="button"
      disabled={paying.busy}
      onClick={() => void paying.run(bill)}
      // Several sit in one list, so each names its bill.
      aria-label={`${t('markPaid')} ${bill.name}`}
      className={cn(
        'caps relative h-11 rounded-sm px-3 text-[12px] whitespace-nowrap transition-colors lg:h-8',
        // Paying what is late or due today is the action that matters now.
        bill.state === 'soon' ? 'border border-rule-strong text-on-board-2 hover:text-on-board' : 'border border-ink bg-ink text-ground',
      )}
    >
      {t('markPaid')}
    </button>
  )
}

/**
 * Bills as board rows, most urgent first: status, and Paid while owed. Tapping a bill offers Skip and Edit;
 * `onEdit` edits in place, otherwise Edit goes to the Bills page.
 */
export function BillRows({ bills, today, onEdit }: { bills: Bill[]; today: string; onEdit?: (b: Bill) => void }) {
  const { t, day } = useT()
  const pocket = useActivePocket()
  const { money } = useMoney()
  const router = useRouter()
  const paying = usePayBill()
  const [picked, setPicked] = useState<Bill | null>(null)

  return (
    <>
      <div className="grid">
        {bills.map((b) => (
          // Wraps, so at a large text size the status and Mark paid drop under the name instead of squeezing it.
          <div key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-board-line py-2.5">
            <button
              type="button"
              data-bill={b.id}
              onClick={() => setPicked(b)}
              className="grid min-h-11 min-w-0 flex-1 basis-[7em] content-center text-left lg:min-h-0"
            >
              <span className="truncate text-[15px] font-medium">{b.name}</span>
              <span className="text-[12px] break-words text-on-board-2">
                {[day(b.due!), pocket.categories.find((c) => c.id === b.categoryId)?.name].filter(Boolean).join(' · ')}
              </span>
            </button>
            <span className="ml-auto flex items-center gap-3">
              <BillStatus state={b.state!} due={b.due!} today={today} />
              {isOwed(b.state) ? (
                <PayButton bill={b} />
              ) : (
                <span className="min-w-[52px] text-right font-board text-[15px] font-semibold text-on-board-2">{money(b.paidAmount ?? b.amount ?? 0)}</span>
              )}
            </span>
          </div>
        ))}
      </div>

      <Dialog open={!!picked} onOpenChange={(o) => !o && setPicked(null)}>
        {/* Focus on the dialog itself, so Skip this cycle is not the one selected. */}
        <DialogContent
          className="max-w-sm"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
        >
          <DialogTitle>{picked?.name}</DialogTitle>
          <DialogDescription>
            {picked && `${picked.amount !== null ? money(picked.amount) : t('varies')} · ${t('dueOn', { date: day(picked.due!) })}`}
          </DialogDescription>
          {picked && (
            <div className="grid gap-2">
              {(isOwed(picked.state) || picked.state === 'skipped') && (
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      try {
                        await skipBill({ data: { id: picked.id, dueOn: picked.due! } })
                        setPicked(null)
                        await router.invalidate()
                        toast.success(t(picked.state === 'skipped' ? 'billUnskipped' : 'skippedBill', { name: picked.name }))
                      } catch {
                        toast.error(t('somethingWrong'))
                      }
                    }}
                  >
                    {picked.state === 'skipped' ? t('unskip') : t('skipCycle')}
                  </Button>
                  {isOwed(picked.state) && (
                    <Button
                      disabled={paying.busy}
                      onClick={() => {
                        setPicked(null)
                        void paying.run(picked)
                      }}
                    >
                      {t('markPaid')}
                    </Button>
                  )}
                </div>
              )}
              {pocket.role === 'owner' &&
                (onEdit ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setPicked(null)
                      onEdit(picked)
                    }}
                  >
                    {t('editBill')}
                  </Button>
                ) : (
                  <Button asChild variant="ghost">
                    <Link to="/bills">{t('editBill')}</Link>
                  </Button>
                ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

export function BillStatus({ state, due, today }: { state: BillState; due: string; today: string }) {
  const { t } = useT()
  const n = diffDays(today, due)
  const label =
    state === 'late'
      ? n === -1
        ? t('billLateOne')
        : t('billLate', { n: -n })
      : state === 'today'
        ? t('billToday')
        : state === 'soon'
          ? n === 1
            ? t('billTomorrow')
            : t('billInDays', { n })
          : state === 'paid'
            ? t('billPaid')
            : t('billSkipped')
  return (
    <span
      className={cn(
        'caps inline-flex items-center gap-1.5 text-[11px] whitespace-nowrap',
        state === 'late' ? 'text-over-text' : state === 'today' ? 'text-ink' : state === 'paid' ? 'text-ok-text' : 'text-on-board-2',
      )}
    >
      <i aria-hidden className={state === 'paid' ? 'size-1.5 rounded-full bg-ok' : 'size-[7px] bg-current'} />
      {label}
    </span>
  )
}

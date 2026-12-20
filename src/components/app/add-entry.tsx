import { Link, useRouter } from '@tanstack/react-router'
import { CaretDown, CaretRight, Check } from '@phosphor-icons/react'
import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { HTMLAttributes, KeyboardEvent, MouseEvent, ReactNode } from 'react'

import { Button } from '#/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '#/components/ui/dialog'
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '#/components/ui/drawer'
import { addDays, cycleLimitState, dayLimitState } from '#/lib/budget'
import type { EntryKind, LimitState } from '#/lib/budget'
import { fieldAmount, operators, parseAmount, typedAmount } from '#/lib/money'
import type { Operator } from '#/lib/money'
import { matchNotes } from '#/lib/notes'
import type { PastNote } from '#/lib/notes'
import { cn } from '#/lib/utils'
import { addEntry, deleteEntry, getDayEntries, updateEntry } from '#/server/entries'
import type { DayEntry } from '#/server/entries'
import { useCategoryColor } from './charts'
import { useMoney, useShell, useT } from './context'
import { Flap, Segmented, SumResult, glyphFor } from './kit'
import { DatePicker } from './picker'

/** An existing entry to load into the sheet as the line being edited. */
export type EditTarget = { id: string; pocketId: string; date: string }
/** A bill that varies, waiting for its amount; the line it becomes pays that due date. */
export type BillTarget = { pocketId: string; billId: string; dueOn: string; name: string; categoryId: string | null }
type Opening = { edit?: EditTarget; bill?: BillTarget }
/** A line typed but not added when the sheet closed; it comes back on the next open instead of being lost. */
type Draft = { kind: EntryKind; amountText: string; categoryId: string | null; note: string; pocketId: string; date: string }

const AddContext = createContext<{ open: () => void; edit: (target: EditTarget) => void; pay: (target: BillTarget) => void }>({
  open: () => {},
  edit: () => {},
  pay: () => {},
})
export const useAddEntry = () => useContext(AddContext)

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches

/** Owns the add sheet (phone) and dialog (desktop); N opens it. */
// A single-key shortcut must be possible to turn off (WCAG 2.1.4); the choice stays on this device.
const SHORTCUT_KEY = 'pao:shortcut-n'
const shortcutListeners = new Set<() => void>()

export function useShortcutN() {
  const on = useSyncExternalStore(
    (listener) => {
      shortcutListeners.add(listener)
      return () => shortcutListeners.delete(listener)
    },
    () => localStorage.getItem(SHORTCUT_KEY) !== 'off',
    () => true,
  )
  const set = (next: boolean) => {
    localStorage.setItem(SHORTCUT_KEY, next ? 'on' : 'off')
    shortcutListeners.forEach((listener) => listener())
  }
  return [on, set] as const
}

export function AddEntryProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [target, setTarget] = useState<Opening>({})
  const draft = useRef<Draft | null>(null)
  const { t } = useT()
  const keepDraft = (d: Draft | null) => (draft.current = d)

  const show = (next: Opening = {}) => {
    setTarget(next)
    if (!isDesktop()) return setSheet(true)
    setDialog(true)
  }
  const open = () => show()

  // N opens the sheet, except while typing or while another dialog is up (it would stack on top).
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key !== 'n' || localStorage.getItem(SHORTCUT_KEY) === 'off' || e.metaKey || e.ctrlKey || e.altKey || target.closest('input, textarea, [contenteditable]')) return
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return
      e.preventDefault()
      show()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <AddContext.Provider value={{ open, edit: (edit) => show({ edit }), pay: (bill) => show({ bill }) }}>
      {children}
      {/* autoFocus: focus moves into the sheet as it opens, not left on the + behind the overlay. */}
      {/* repositionInputs off: aboveKeyboard places the sheet instead. */}
      <Drawer open={sheet} onOpenChange={setSheet} autoFocus repositionInputs={false}>
        {/* The amount takes focus as the sheet opens, so the phone's number keyboard is already up. */}
        <DrawerContent ref={aboveKeyboard} onOpenAutoFocus={focusAmount} className="pb-[max(12px,env(safe-area-inset-bottom))]">
          <DrawerTitle className="sr-only">{t('newExpense')}</DrawerTitle>
          <DrawerDescription className="sr-only">{t('amountHint')}</DrawerDescription>
          <div data-sheet-scroll className="overflow-y-auto px-4 pt-2">
            <AddEntryForm phone {...target} draft={draft.current} onDraft={keepDraft} onClose={() => setSheet(false)} />
          </div>
        </DrawerContent>
      </Drawer>
      <Dialog open={dialog} onOpenChange={setDialog}>
        {/* Pinned near the top, not centred, so the dialog does not jump as the effect line comes and goes. */}
        <DialogContent
          showCloseButton={false}
          // Focus lands on the amount, set here rather than with autoFocus so the dialog first records what opened it.
          onOpenAutoFocus={focusAmount}
          className="top-[max(2rem,6vh)] max-h-[calc(100dvh-4rem)] translate-y-0 overflow-y-auto forced-colors:border sm:max-w-[880px]"
        >
          <DialogTitle className="sr-only">{t('newExpense')}</DialogTitle>
          <DialogDescription className="sr-only">{t('amountHint')}</DialogDescription>
          <AddEntryForm {...target} draft={draft.current} onDraft={keepDraft} onClose={() => setDialog(false)} />
        </DialogContent>
      </Dialog>
    </AddContext.Provider>
  )
}

/**
 * Keeps the phone sheet inside the part of the screen the keyboard leaves, with the focused field in view.
 * Vaul lifts the sheet by the keyboard's height, but iOS also pans the page to the field, so the sheet rose
 * twice: its top went off screen and a gap opened above the keyboard. The visual viewport covers both.
 */
const aboveKeyboard = (sheet: HTMLDivElement | null) => {
  const vv = window.visualViewport
  if (!sheet || !vv) return
  let frame = 0
  const fit = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      sheet.style.bottom = `${Math.max(0, window.innerHeight - vv.offsetTop - vv.height)}px`
      sheet.style.maxHeight = `${vv.height * 0.94}px`
      const field = document.activeElement
      const scroller = sheet.querySelector<HTMLElement>('[data-sheet-scroll]')
      if (!(field instanceof HTMLInputElement) || !scroller?.contains(field)) return
      // The amount's input is invisible, so bring its whole board up, clear of the pinned Add below it.
      const box = (field.closest('.board') ?? field).getBoundingClientRect()
      const top = scroller.getBoundingClientRect().top
      const pinned = scroller.querySelector('[data-pinned]')?.getBoundingClientRect().top ?? scroller.getBoundingClientRect().bottom
      if (box.bottom > pinned - 24) scroller.scrollTop += box.bottom - pinned + 24
      else if (box.top < top) scroller.scrollTop -= top - box.top + 8
    })
  }
  vv.addEventListener('resize', fit)
  vv.addEventListener('scroll', fit)
  sheet.addEventListener('focusin', fit)
  // The day's tape and the chips load after the sheet opens and push the board down under the pinned Add.
  const grown = new ResizeObserver(fit)
  const form = sheet.querySelector('[data-sheet-scroll] > *')
  if (form) grown.observe(form)
  fit()
  return () => {
    grown.disconnect()
    cancelAnimationFrame(frame)
    vv.removeEventListener('resize', fit)
    vv.removeEventListener('scroll', fit)
    sheet.removeEventListener('focusin', fit)
  }
}

const focusAmount = (e: Event) => {
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).querySelector<HTMLElement>('input[inputmode=decimal]')?.focus()
}

// What a screen reader says for each key of the phone's operator row.
const operatorLabels = { '+': 'plus', '−': 'minus', '×': 'times', '÷': 'dividedBy', '=': 'equals' } as const

type Keep = { category: boolean; note: boolean }
const KEEP_KEY = 'keep-next'
// Per device: what survives an Add. Storage can be blocked, so it falls back to keeping nothing.
function readKeep(): Keep {
  try {
    return { category: false, note: false, ...JSON.parse(localStorage.getItem(KEEP_KEY) ?? '{}') }
  } catch {
    return { category: false, note: false }
  }
}

type Line = { kind: EntryKind; amount: number; categoryId: string | null; note: string; bankAccountId: string | null; billId?: string; billFor?: string }

/**
 * B2 tape: the sheet stays open, the day's entries collect on a tape above the line being typed, and each Add saves at once.
 * C1 the batch's date, account and pocket open from the tape header; C2 keep-for-next; C3 day total and limit effect;
 * C5 Enter adds, Cmd/Ctrl+Enter adds and closes; C6 copy a line. Log-again chips add a line without closing.
 * `phone` is the phone sheet: the phone's own number keyboard types the amount, with a row of + − × ÷ = above it,
 * and the tape sits above the entry being typed; otherwise the tape is a second column (desktop).
 */
export function AddEntryForm({
  phone,
  edit,
  bill,
  draft: saved,
  onDraft,
  onClose,
}: {
  phone?: boolean
  edit?: EditTarget
  bill?: BillTarget
  draft?: Draft | null
  onDraft?: (d: Draft | null) => void
  onClose: () => void
}) {
  const shell = useShell()
  const router = useRouter()
  const { t, day } = useT()
  const color = useCategoryColor()
  // A plain open picks up a line left typed last time; opening an entry or a bill starts from that instead.
  const draft = edit || bill ? null : saved
  const [kind, setKind] = useState<EntryKind>(draft?.kind ?? 'expense')
  const [pocketId, setPocketId] = useState(edit?.pocketId ?? bill?.pocketId ?? draft?.pocketId ?? shell.activePocketId)
  const [amountText, setAmountText] = useState(draft?.amountText ?? '')
  const [categoryId, setCategoryId] = useState<string | null>(bill?.categoryId ?? draft?.categoryId ?? null)
  const [date, setDate] = useState(edit?.date ?? draft?.date ?? shell.today)
  const [accountId, setAccountId] = useState<string | null>(shell.accounts[0]?.id ?? null)
  const [note, setNote] = useState(bill?.name ?? draft?.note ?? '')
  // The bill the line being typed will pay, from a Due chip or a Paid that needs an amount.
  const [link, setLink] = useState(bill ? { billId: bill.billId, billFor: bill.dueOn } : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  // The line just removed, which the status line's Undo puts back.
  const [gone, setGone] = useState<Awaited<ReturnType<typeof deleteEntry>> | null>(null)
  const [batch, setBatch] = useState(false)
  const [keep, setKeep] = useState(readKeep)
  const [opened, setOpened] = useState<string | null>(null)
  const [editing, setEditing] = useState<DayEntry | null>(null)
  // rows null: the day's lines failed to load.
  const [tape, setTape] = useState<{ key: string; rows: DayEntry[] | null } | null>(null)
  const [version, setVersion] = useState(0)
  const [scrolled, setScrolled] = useState(false)
  const [amountFocus, setAmountFocus] = useState(false)
  const amountRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  // Closing with a line typed (Esc, Done, a tap outside, a swipe) keeps it for next time.
  const latest = useRef<Draft | null>(null)
  latest.current = amountText && !editing && !link ? { kind, amountText, categoryId, note, pocketId, date } : null
  useEffect(() => () => onDraft?.(latest.current), [])

  // "Saved …" stands in the effect line's place for a moment, so a one-tap chip visibly did something.
  useEffect(() => {
    if (!said) return
    const id = setTimeout(
      () => {
        setSaid('')
        setGone(null)
      },
      gone ? 10000 : 5000,
    )
    return () => clearTimeout(id)
  }, [said])

  // Follow the pocket switcher while the form is untouched.
  useEffect(() => {
    if (!amountText && !edit && !bill) setPocketId(shell.activePocketId)
  }, [shell.activePocketId])

  const pocket = shell.pockets.find((p) => p.id === pocketId) ?? shell.pockets[0]
  // The sheet's pocket, which can differ from the active one.
  // shortcut: the typed amount puts the symbol first, as both shipped languages do; follow formatToParts once one puts it after.
  const { money, symbol } = useMoney(pocket.currency)
  const category = pocket.categories.find((c) => c.id === categoryId) ?? null
  const amount = parseAmount(amountText, pocket.currency)
  // Only a finished number can be wrong: "." or "120+" are still being typed.
  const bad = !!amountText && !amount && /\d$/.test(amountText)
  const badId = useId()
  const suggestions = matchNotes(pocket.pastNotes, kind, note)
  const yesterday = addDays(shell.today, -1)

  // The whole day of this pocket, so lines logged earlier show and nothing gets logged twice.
  const tapeKey = `${pocket.id}:${date}`
  useEffect(() => {
    let live = true
    getDayEntries({ data: { pocketId: pocket.id, date } }).then(
      (rows) => live && setTape({ key: tapeKey, rows }),
      () => live && setTape({ key: tapeKey, rows: null }),
    )
    return () => {
      live = false
    }
  }, [tapeKey, version])
  const rows = tape?.key === tapeKey ? tape.rows : null
  const tapeFailed = tape?.key === tapeKey && !tape.rows

  useEffect(() => {
    setEditing(null)
    setOpened(null)
  }, [tapeKey])

  // Opened from an entry list: load that entry as soon as its day's lines arrive.
  const pending = useRef(edit?.id)
  useEffect(() => {
    const r = rows?.find((x) => x.id === pending.current)
    if (!r) return
    pending.current = undefined
    fill(r, true)
  }, [rows])

  // Newest line last, so keep the tape scrolled to it.
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [rows?.length])

  const catName = (id: string | null) => pocket.categories.find((c) => c.id === id)?.name ?? ''
  const spent = rows?.reduce((s, r) => s + (r.kind === 'expense' ? r.amount : 0), 0) ?? 0

  // What this line does to its limit, before saving. A line being edited stops counting at its old amount.
  // Its state is worked out as Today works it out, so a category Today calls too fast is not shown green here.
  let effect: { left: number; state: LimitState; name: string; day?: string } | null = null
  if (kind === 'expense' && category && amount && category.limitType !== 'none') {
    const was = editing?.kind === 'expense' && editing.categoryId === category.id ? editing.amount : 0
    if (category.limitType === 'day' && rows) {
      const after = rows.reduce((s, r) => s + (r.kind === 'expense' && r.categoryId === category.id ? r.amount : 0), 0) - was + amount
      effect = { left: category.limitAmount - after, state: dayLimitState(after, category.limitAmount), name: category.name, day: date === shell.today ? undefined : date }
    }
    if (category.limitType === 'cycle' && date >= pocket.cycle.start && date <= pocket.cycle.end)
      effect = { name: category.name, ...cycleLimitState(category.spentCycle - was + amount, category.limitAmount, pocket.cycle.dayIndex, pocket.cycle.length) }
  }
  const effectText =
    effect &&
    // A daily limit is that day's, so another day's line names it: Today's figure is not the one changing.
    (effect.day
      ? t(effect.left < 0 ? 'overAfterOn' : 'leftAfterOn', { amount: money(Math.abs(effect.left)), category: effect.name, day: day(effect.day, true) })
      : t(effect.left < 0 ? 'overAfter' : 'leftAfter', { amount: money(Math.abs(effect.left)), category: effect.name })) +
      (effect.state === 'ahead' ? ` · ${t('statusAhead')}` : '')
  // Screen readers hear the effect once typing settles, not once per digit.
  const [heard, setHeard] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setHeard(effectText || ''), 600)
    return () => clearTimeout(id)
  }, [effectText])

  const defaultAccount = pocket.kind === 'personal' || kind === 'expense' ? accountId : null

  async function save(line: Line, id?: string) {
    if (busy) return false
    setBusy(true)
    setError('')
    try {
      const data = {
        pocketId: pocket.id,
        kind: line.kind,
        categoryId: line.kind === 'expense' ? line.categoryId : null,
        bankAccountId: line.bankAccountId,
        amount: line.amount,
        note: line.note,
        occurredOn: date,
      }
      if (id) await updateEntry({ data: { id, ...data } })
      else await addEntry({ data: line.billId ? { ...data, billId: line.billId, billFor: line.billFor } : data })
      setGone(null)
      setSaid(
        line.kind === 'income'
          ? t('savedIncome', { amount: money(line.amount) })
          : t('saved', { amount: money(line.amount), category: catName(line.categoryId) }),
      )
      setVersion((v) => v + 1)
      void router.invalidate()
      return true
    } catch {
      setError(t('somethingWrong'))
      return false
    } finally {
      setBusy(false)
    }
  }

  const canSave = !!amount && (kind === 'income' || !!category) && !busy

  async function submit(close: boolean, pickedId = categoryId) {
    if (!amount || busy || (kind === 'expense' && !pocket.categories.some((c) => c.id === pickedId))) return
    const line = {
      kind,
      amount,
      categoryId: pickedId,
      note: note.trim(),
      bankAccountId: editing ? editing.bankAccountId : defaultAccount,
      ...(link && !editing && link),
    }
    if (!(await save(line, editing?.id))) return
    // An edit started from an entry list, or a bill paid from Today, is the whole job, so the sheet closes after it.
    if ((editing && editing.id === edit?.id) || (line.billId && line.billId === bill?.billId)) close = true
    setLink(null)
    setAmountText('')
    // After an edit the composer goes back to a blank next line.
    if (!keep.note || editing) setNote('')
    if (!keep.category || editing) setCategoryId(null)
    setEditing(null)
    // Saved, so nothing is left to keep, even if the sheet unmounts before it renders again.
    latest.current = null
    if (close) onClose()
    else amountRef.current?.focus()
  }

  // C6 copy, or load a line to edit: the composer takes its kind, category, note and amount.
  function fill(r: DayEntry, edit: boolean) {
    setKind(r.kind)
    setCategoryId(r.categoryId)
    setNote(r.note)
    setAmountText(fieldAmount(r.amount))
    setEditing(edit ? r : null)
    setOpened(null)
    amountRef.current?.focus()
  }

  function cancelEdit() {
    setEditing(null)
    setAmountText('')
    setNote('')
    setCategoryId(null)
  }

  // A button that goes away hands focus on; a tap on the phone sheet never took it, so focus stays put (keepFocus).
  function handOff(to: HTMLElement | null | undefined) {
    if (!phone || document.activeElement instanceof HTMLButtonElement) to?.focus()
  }

  // Confirmed on the sheet's own status line, not a toast: the sheet's overlay would take the toast's Undo click.
  async function remove(r: DayEntry) {
    const i = rows?.findIndex((x) => x.id === r.id) ?? -1
    const next = rows?.[i + 1] ?? rows?.[i - 1]
    handOff((next && listRef.current?.querySelector<HTMLElement>(`[data-line="${next.id}"]`)) || amountRef.current)
    setOpened(null)
    setSaid('')
    setGone(null)
    if (editing?.id === r.id) cancelEdit()
    let was: Awaited<ReturnType<typeof deleteEntry>>
    try {
      was = await deleteEntry({ data: { id: r.id } })
    } catch {
      setError(t('somethingWrong'))
      return
    }
    setVersion((v) => v + 1)
    void router.invalidate()
    const name = `${r.note || (r.kind === 'income' ? t('income') : catName(r.categoryId))} ${money(r.amount)}`
    setGone(was)
    setSaid(t('removedName', { name }))
  }

  async function undo() {
    if (!gone) return
    handOff(amountRef.current)
    setGone(null)
    try {
      await addEntry({ data: gone })
      setVersion((v) => v + 1)
      void router.invalidate()
      setSaid(t('entryBack'))
    } catch {
      setError(t('somethingWrong'))
    }
  }

  function pickDate(d: string) {
    setDate(d)
    amountRef.current?.focus()
  }

  function toggleKeep(k: keyof Keep) {
    const next = { ...keep, [k]: !keep[k] }
    setKeep(next)
    try {
      localStorage.setItem(KEEP_KEY, JSON.stringify(next))
    } catch {}
  }

  // The phone's operator row: an operator swaps one just typed; = (also the = key) puts the worked-out sum in the field.
  function operate(op: Operator | '=') {
    if (op !== '=') return setAmountText((s) => typedAmount(s + op, true))
    if (amount) setAmountText(fieldAmount(amount))
  }

  // A tap on the phone sheet's chips leaves focus (and so the keyboard) where it is, so nothing jumps.
  const keepFocus = phone ? { onMouseDown: (e: MouseEvent) => e.preventDefault() } : {}

  // Filled from a past note: its category and, if none is typed yet, the amount it had the last time.
  function suggest(n: PastNote) {
    setNote(n.note)
    if (n.kind === 'expense' && n.categoryId) setCategoryId(n.categoryId)
    if (!amountText) setAmountText(fieldAmount(n.amount))
  }

  // Arrows move through categories like a radio group; Enter adds the focused one.
  function onCategoryKey(e: KeyboardEvent<HTMLDivElement>) {
    const cats = pocket.categories
    const focused = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id ?? categoryId
    if (e.key === 'Enter') {
      e.preventDefault()
      if (focused) setCategoryId(focused)
      void submit(e.metaKey || e.ctrlKey, focused)
      return
    }
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]
    if (!step || !cats.length) return
    e.preventDefault()
    const i = cats.findIndex((c) => c.id === focused)
    const next = cats[i < 0 ? (step > 0 ? 0 : cats.length - 1) : (i + step + cats.length) % cats.length]
    setCategoryId(next.id)
    e.currentTarget.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus()
  }

  const mod = typeof navigator !== 'undefined' && /Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl'

  const tapeBlock = (
    // Tapping the tape keeps the amount focused: its blur would drop the operator row and move the tap's target.
    <div className="grid" {...keepFocus}>
      {/* Logging last night's spending is the usual job, so the day stays in view rather than in the batch details. */}
      <div role="group" aria-label={t('when')} className="flex flex-wrap gap-1.5 pb-3">
        {/* Picking the day is a step on the way to typing, so the amount takes focus back (desktop). */}
        <Chip on={date === shell.today} onClick={() => pickDate(shell.today)}>{t('today')}</Chip>
        <Chip on={date === yesterday} onClick={() => pickDate(yesterday)}>{t('yesterday')}</Chip>
        <DatePicker
          value={date}
          max={addDays(shell.today, 1)}
          onChange={pickDate}
          label={t('pickDate')}
          className={cn(chipClass, date !== shell.today && date !== yesterday && chipOn)}
        >
          {date !== shell.today && date !== yesterday ? day(date) : t('pickDate')}
        </DatePicker>
      </div>
      <button
        type="button"
        aria-expanded={batch}
        onClick={() => setBatch(!batch)}
        className="flex items-baseline justify-between gap-3 border-b-2 border-rule-strong pt-2.5 pb-2 text-left"
      >
        <span className="caps flex min-w-0 items-center gap-1.5 text-[12px] text-ink-2">
          <span className="truncate text-ink underline decoration-ink-3 decoration-dashed underline-offset-4">
            {[shell.accounts.find((a) => a.id === accountId)?.name, shell.pockets.length > 1 ? pocket.name : null].filter(Boolean).join(' · ') ||
              t('thisBatch')}
          </span>
          {rows && <span className="shrink-0">· {rows.length === 1 ? t('lineOne') : t('lineCount', { n: rows.length })}</span>}
          <CaretDown weight="bold" className={cn('size-3 shrink-0 transition-transform motion-reduce:transition-none', batch && 'rotate-180')} />
        </span>
        {/* A failed load is not a ฿0 day. */}
        {!tapeFailed && <span className={cn('shrink-0 font-board text-[17px] font-semibold', !spent && 'text-ink-2')}>{money(spent)}</span>}
      </button>

      {tapeFailed && (
        <div role="alert" className="flex items-center justify-between gap-3 border-b border-rule py-2">
          <span className="text-[13px] text-ink-2">{t('tapeFailed')}</span>
          <Button type="button" size={phone ? 'default' : 'sm'} onClick={() => setVersion((v) => v + 1)}>
            {t('tryAgain')}
          </Button>
        </div>
      )}

      {batch && (
        <div className="grid gap-2.5 border-b border-rule py-3">
          {shell.accounts.length > 0 && (
            <ChipRow label={kind === 'income' ? t('paidInto') : t('paidFrom')}>
              {shell.accounts.map((a) => (
                <Chip key={a.id} on={a.id === accountId} onClick={() => setAccountId(a.id)}>
                  {a.name}
                </Chip>
              ))}
            </ChipRow>
          )}
          {shell.pockets.length > 1 && (
            <ChipRow label={t('pocket')}>
              {shell.pockets.map((p) => (
                <Chip
                  key={p.id}
                  on={p.id === pocket.id}
                  onClick={() => {
                    setPocketId(p.id)
                    setCategoryId(null)
                    setLink(null)
                  }}
                >
                  {p.name}
                </Chip>
              ))}
            </ChipRow>
          )}
          <p className="text-[13px] text-ink-2">{t('batchHint')}</p>
          <ChipRow label={t('keepNext')}>
            <Chip on={keep.category} onClick={() => toggleKeep('category')}>{t('category')}</Chip>
            <Chip on={keep.note} onClick={() => toggleKeep('note')}>{t('keepNote')}</Chip>
          </ChipRow>
        </div>
      )}

      {!!rows?.length && (
        <ul
          ref={listRef}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 4)}
          className={cn(
            // Rows fill edge to edge with their own inset; the fade, not a scrollbar, says it scrolls.
            '-mx-1.5 grid overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
            phone ? 'max-h-[154px]' : 'max-h-[440px]',
            // The fade says earlier lines sit above.
            scrolled && '[mask-image:linear-gradient(to_bottom,transparent,black_32px)]',
          )}
        >
          {rows.map((r) => {
            const mine = r.userId === shell.user.id
            const name = r.kind === 'income' ? t('income') : catName(r.categoryId)
            const meta = [r.note ? name : null, mine ? null : r.userName].filter(Boolean).join(' · ')
            const on = opened === r.id || editing?.id === r.id
            return (
              // The fill bleeds past the column; the rule stays at the header rule's width.
              <li key={r.id} className="relative grid after:absolute after:inset-x-1.5 after:bottom-0 after:h-px after:bg-rule">
                <button
                  type="button"
                  data-line={r.id}
                  aria-expanded={opened === r.id}
                  onClick={() => setOpened(opened === r.id ? null : r.id)}
                  className={cn(
                    'grid grid-cols-[8px_minmax(0,1fr)_auto] items-center gap-2.5 px-1.5 py-2 text-left transition-colors hover:bg-plate',
                    on && 'bg-plate',
                  )}
                >
                  <i aria-hidden className="size-2" style={{ background: r.kind === 'income' ? 'var(--ink-3)' : color(name) }} />
                  <span className="grid min-w-0 leading-tight">
                    <span className="truncate text-[15px] font-medium">{r.note || name}</span>
                    {meta && <span className="truncate text-[12px] text-ink-2">{meta}</span>}
                  </span>
                  <span className="font-board text-[16px] font-semibold">
                    {money(r.amount, { sign: r.kind === 'income' })}
                  </span>
                </button>
                {opened === r.id && (
                  <div className="flex gap-1.5 bg-plate px-1.5 pb-2">
                    <LineAction onClick={() => fill(r, false)}>{t('copy')}</LineAction>
                    {mine && <LineAction onClick={() => fill(r, true)}>{t('edit')}</LineAction>}
                    {mine && (
                      <LineAction danger onClick={() => void remove(r)}>
                        {t('remove')}
                      </LineAction>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  return (
    <form
      className={cn('grid gap-4', !phone && 'grid-cols-[minmax(0,1fr)_minmax(0,340px)] gap-0')}
      onSubmit={(e) => {
        e.preventDefault()
        void submit(false)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.defaultPrevented) return
        e.preventDefault()
        void submit(true)
      }}
    >
      <div className={cn('grid content-start gap-4', !phone && 'pr-6')}>
        <div className="flex items-center justify-between gap-3" {...keepFocus}>
          <Segmented
            label={t('kindLabel')}
            value={kind}
            onChange={(v) => setKind(v)}
            options={[
              { value: 'expense', label: t('expense') },
              { value: 'income', label: t('income') },
            ]}
            className="w-48"
          />
          {phone && <DoneLink onClick={onClose}>{t('done')}</DoneLink>}
        </div>

        {phone && tapeBlock}

        {/* The line being typed sits on the board: its note on the left, its amount in flaps on the right. */}
        <div
          className={cn(
            'board @container grid grid-cols-[minmax(7rem,1fr)_auto] items-center gap-3 rounded-sm',
            phone ? 'px-3.5 py-3' : 'min-h-20 px-4 py-3',
          )}
        >
          <div className="grid min-w-0 gap-1">
            <span className="caps flex items-baseline gap-2 text-[11px] text-on-board-2">
              {editing ? t('editingLine') : t('nextLine')}
              {editing && (
                <button
                  type="button"
                  onClick={() => {
                    handOff(amountRef.current)
                    cancelEdit()
                  }}
                  {...keepFocus}
                  className="text-on-board underline underline-offset-2"
                >
                  {t('cancelEdit')}
                </button>
              )}
            </span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('note')}
              maxLength={200}
              aria-label={t('note')}
              // Focus shows as an ink line under the text, as if writing on the line, not a box around the board.
              // Forced colours would paint the transparent rule as a line, so it keeps its own colours there.
              className="-my-1.5 min-h-11 w-full min-w-0 border-b-2 border-transparent bg-transparent py-1.5 text-[16px] text-on-board outline-none forced-color-adjust-none placeholder:text-on-board-2 focus:border-ink lg:min-h-0 forced-colors:text-[CanvasText] forced-colors:placeholder:text-[GrayText] forced-colors:focus:border-[Highlight]"
            />
          </div>
          {/* The real field is invisible over the tiles, so an ink line under them shows it has focus, like the note's. */}
          <label className="group relative flex min-w-24 justify-end">
            <span className="sr-only">{t('amount')}</span>
            {/* A long sum shrinks to leave the note its 7rem; a tile is at most about 0.9em, the sign one more. */}
            <span aria-hidden className="relative py-2" style={{ fontSize: `min(${phone ? 34 : 32}px, (100cqi - 8rem) / ${((amountText.length || 1) + 1) * 0.9})` }}>
              <Flap text={`${symbol}${amountText || '0'}`} dim={!amountText} />
              <span className="absolute inset-x-0 bottom-0 hidden h-0.5 rounded-full bg-ink forced-color-adjust-none group-has-[input:focus]:block forced-colors:bg-[Highlight]" />
            </span>
            {/* The real field lies over the tiles: typing goes to it, the tiles show it. */}
            <input
              ref={amountRef}
              inputMode="decimal"
              autoComplete="off"
              maxLength={24}
              value={amountText}
              // Digits, a decimal point and + − × ÷ for sums (120+45), within the cap; anything else never reaches the tiles.
              onChange={(e) => setAmountText(typedAmount(e.target.value, true))}
              onKeyDown={(e) => {
                if (e.key !== '=') return
                e.preventDefault()
                operate('=')
              }}
              aria-invalid={bad || undefined}
              aria-describedby={bad ? badId : undefined}
              onFocus={() => setAmountFocus(true)}
              onBlur={() => setAmountFocus(false)}
              className="absolute inset-0 cursor-text opacity-0"
            />
          </label>
        </div>
        {bad ? (
          <span id={badId} className="-mt-2 text-[13px] text-over-text">
            {t('badAmount')}
          </span>
        ) : (
          <SumResult text={amountText} amount={amount} money={money} className="-mt-2" />
        )}

        {/* Read out from the live line below, like "Saved", so it is heard once. */}
        {/* A removal holds the line until it times out, so its Undo stays where it was. */}
        {effect && !gone ? (
          <p
            aria-hidden
            className={cn(
              'caps flex items-center gap-2 rounded-sm px-3 py-2.5 text-[13px]',
              effect.state === 'over' ? 'bg-over/12 text-over-text' : 'bg-plate text-ink-2',
            )}
          >
            <i aria-hidden className={cn('size-2 shrink-0', effect.state === 'over' ? 'bg-over' : effect.state === 'ahead' ? 'bg-ahead' : 'bg-ok')} />
            {effectText}
          </p>
        ) : said ? (
          <p className="caps flex items-center gap-2 rounded-sm bg-plate px-3 py-2.5 text-[13px] text-ink-2" {...keepFocus}>
            <Check aria-hidden weight="bold" className="size-3.5 shrink-0 text-ok-text" />
            <span aria-hidden>{said}</span>
            {gone && (
              // Full tap height, overhanging the line's padding so the line keeps its height.
              <button
                type="button"
                onClick={() => void undo()}
                className="ml-auto -my-[13px] h-11 shrink-0 px-2 text-ink underline underline-offset-2 lg:-my-[7px] lg:h-8"
              >
                {t('undo')}
              </button>
            )}
          </p>
        ) : (
          // Its room is kept from the start, so neither the first digit nor a category pick pushes the grid under the thumb.
          kind === 'expense' && <p aria-hidden className="caps invisible px-3 py-2.5 text-[13px]">&nbsp;</p>
        )}

        {kind === 'expense' &&
          (pocket.categories.length ? (
            <div
              role="radiogroup"
              aria-label={t('category')}
              onKeyDown={onCategoryKey}
              {...keepFocus}
              // One ruled grid rather than a box per category: the gaps are the rules.
              className="grid grid-cols-4 gap-px overflow-hidden rounded-sm border border-rule bg-rule"
            >
              {pocket.categories.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  data-id={c.id}
                  aria-checked={c.id === categoryId}
                  tabIndex={c.id === categoryId || (!category && i === 0) ? 0 : -1}
                  onClick={() => setCategoryId(c.id)}
                  className={cn(
                    'grid min-w-0 justify-items-center gap-1 bg-board px-1.5 pt-2.5 pb-2 text-center text-[13px] text-ink-2 transition-colors hover:bg-plate hover:text-ink',
                    c.id === categoryId && 'font-medium text-ink ring-1 ring-ink ring-inset',
                  )}
                >
                  <CategoryMark name={c.name} />
                  <span className="w-full truncate">{c.name}</span>
                </button>
              ))}
              {Array.from({ length: (4 - (pocket.categories.length % 4)) % 4 }, (_, i) => (
                <span key={`fill-${i}`} aria-hidden className="bg-board" />
              ))}
            </div>
          ) : (
            <Link
              to="/settings"
              search={{ pocket: pocket.id }}
              onClick={onClose}
              className="flex min-h-11 items-center justify-between gap-3 rounded-sm border border-rule px-3 text-[14px] hover:bg-plate"
            >
              {t('noCategories')}
              <CaretRight aria-hidden className="size-4 shrink-0" weight="bold" />
            </Link>
          ))}

        {/* D3: bills still to pay; a fixed one logs at once, one that varies waits for its amount. */}
        {kind === 'expense' && pocket.dueBills.length > 0 && (
          <div className="grid gap-1.5">
            <span className="caps text-[12px] text-ink-2">{t('due')}</span>
            <div className="flex flex-wrap gap-2" {...keepFocus}>
              {pocket.dueBills.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!b.varies && b.amount !== null)
                      return void save({ kind: 'expense', amount: b.amount, categoryId: b.categoryId, note: b.name, bankAccountId: accountId, billId: b.id, billFor: b.due })
                    setCategoryId(b.categoryId)
                    setNote(b.name)
                    setAmountText('')
                    setLink({ billId: b.id, billFor: b.due })
                    amountRef.current?.focus()
                  }}
                  className={cn(oneTapClass, link?.billId === b.id && chipOn)}
                >
                  + {b.name} <span className="font-board font-semibold">{b.varies ? t('varies') : money(b.amount ?? 0)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Past notes that match the typed note take Log again's place; a tap fills the entry being typed but does not save it. */}
        {suggestions.length > 0 ? (
          <OneTapRow label={t('pastNotes')} scroll={phone} {...keepFocus}>
            {suggestions.map((n) => (
              <button key={n.note} type="button" onClick={() => suggest(n)} className={oneTapClass}>
                {n.note}
                {n.kind === 'expense' && n.categoryId && <span className="text-ink-2">· {catName(n.categoryId)}</span>}
                <span className="font-board font-semibold">{money(n.amount)}</span>
              </button>
            ))}
          </OneTapRow>
        ) : (
          kind === 'expense' &&
          pocket.logAgain.length > 0 && (
            <OneTapRow label={t('logAgain')} scroll={phone} {...keepFocus}>
              {pocket.logAgain.map((r) => {
                const c = pocket.categories.find((x) => x.id === r.categoryId)
                return (
                  <button
                    key={`${r.categoryId}-${r.amount}-${r.note}`}
                    type="button"
                    disabled={busy}
                    onClick={() => void save({ kind: 'expense', amount: r.amount, categoryId: r.categoryId, note: r.note, bankAccountId: accountId })}
                    className={oneTapClass}
                  >
                    + {r.note || c?.name} <span className="font-board font-semibold">{money(r.amount)}</span>
                  </button>
                )
              })}
            </OneTapRow>
          )
        )}

        {/* On the phone sheet Add and the operator row stay pinned above the keyboard while the options scroll. */}
        <div
          data-pinned={phone || undefined}
          className={cn(
            'grid gap-2',
            // The fade tells you the options continue under the pinned Add.
            phone &&
              'sticky bottom-0 -mx-4 bg-ground px-4 pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-[linear-gradient(to_top,var(--ground),transparent)]',
          )}
        >
          {error && (
            <p role="alert" className="text-[13px] text-over-text">
              {error}
            </p>
          )}
          {/* A plain Add leaves the keyboard up for the next entry. */}
          <Button type="submit" size="lg" disabled={!canSave} className="w-full" {...keepFocus}>
            {editing
              ? t('updateLine')
              : !amount
                ? t('add')
                : kind === 'income'
                  ? t('addIncome', { amount: money(amount) })
                  : category
                    ? t('addTo', { amount: money(amount), category: category.name })
                    : t('pickCategory')}
            {!phone && (
              <kbd aria-hidden className="rounded-xs border border-current/40 px-1.5 font-board text-[11px] font-semibold">
                Enter
              </kbd>
            )}
          </Button>
          {/* Hidden, not unmounted: removing it as the amount blurs made the dialog's focus trap steal the tap on the note. */}
          {phone && (
            <div role="group" aria-label={t('amountHint')} hidden={!amountFocus} className="grid grid-cols-5 gap-1.5" {...keepFocus}>
              {([...operators, '='] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => operate(op)}
                  aria-label={t(operatorLabels[op])}
                  className="grid h-11 place-items-center rounded-sm bg-plate font-board text-[24px] font-semibold active:bg-rule"
                >
                  {op}
                </button>
              ))}
            </div>
          )}
          {!phone && (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
              <KeyHint k="Tab">{t('category')}</KeyHint>
              <KeyHint k={`${mod} Enter`}>{t('addClose')}</KeyHint>
              <KeyHint k="Esc">{t('done')}</KeyHint>
            </p>
          )}
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
        <p className="sr-only" aria-live="polite">
          {heard}
        </p>
      </div>

      {!phone && (
        <div className="grid content-start gap-4 border-l-2 border-rule-strong pl-6">
          <div className="-my-1.5 flex h-11 items-center justify-end">
            <DoneLink onClick={onClose}>{t('done')}</DoneLink>
          </div>
          {tapeBlock}
        </div>
      )}
    </form>
  )
}

const chipClass =
  'inline-flex h-11 shrink-0 items-center rounded-sm border border-ink/25 px-3 text-[14px] whitespace-nowrap transition-colors hover:bg-plate lg:h-8'
// Log-again and Due chips save in one tap, so on a phone they get a full thumb-sized target.
export const oneTapClass =
  'inline-flex h-11 shrink-0 items-center gap-1 rounded-sm border border-ink/25 px-3 text-[14px] whitespace-nowrap transition-colors hover:bg-plate lg:h-9'
const chipOn = 'border-ink bg-ink text-ground hover:bg-ink'

/** A labelled row of one-tap chips; on the phone it scrolls sideways instead of wrapping. */
function OneTapRow({ label, scroll, children, ...rest }: { label: string; scroll?: boolean; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="grid gap-1.5">
      <span className="caps text-[12px] text-ink-2">{label}</span>
      <div
        {...rest}
        className={cn(
          'flex gap-2',
          // The fade at the edge says the row scrolls.
          scroll ? '-mx-1 overflow-x-auto px-1 pr-10 pb-1 [mask-image:linear-gradient(to_right,black_82%,transparent)]' : 'flex-wrap',
        )}
      >
        {children}
      </div>
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn(chipClass, on && chipOn)}>
      {children}
    </button>
  )
}

function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_1fr] items-start gap-2">
      <span className="caps pt-3 text-[11px] text-ink-2 lg:pt-2.5">{label}</span>
      <div className="flex flex-wrap gap-1.5 py-0.5">{children}</div>
    </div>
  )
}

function DoneLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="caps -mr-3 h-11 px-3 text-[13px] text-ink underline decoration-2 underline-offset-4">
      {children}
    </button>
  )
}

function LineAction({ danger, onClick, children }: { danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'caps h-11 flex-1 rounded-sm border border-ink/25 bg-ground text-[12px] transition-colors hover:border-ink lg:h-9',
        danger && 'border-over/50 text-over-text hover:border-over',
      )}
    >
      {children}
    </button>
  )
}

function KeyHint({ k, children }: { k: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <kbd className="rounded-xs border border-current/40 px-1.5 font-board text-[11px] font-semibold">{k}</kbd>
      {children}
    </span>
  )
}

/** A category tile's pictogram, or its initial when no pictogram fits. */
function CategoryMark({ name }: { name: string }) {
  const G = glyphFor(name)
  return G ? (
    <G aria-hidden className="size-5" />
  ) : (
    <span aria-hidden className="grid size-5 place-items-center font-board text-[15px] font-semibold">
      {name.charAt(0)}
    </span>
  )
}

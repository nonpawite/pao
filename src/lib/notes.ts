import type { EntryKind } from './budget.ts'

/** A note logged in a pocket lately, with the category and amount it had the last time. */
export type PastNote = { kind: EntryKind; note: string; categoryId: string | null; amount: number }

/** Past notes of the same kind that contain what is typed, case aside, in the order given (most used first). */
export function matchNotes(past: PastNote[], kind: EntryKind, typed: string) {
  const q = typed.trim().toLocaleLowerCase()
  if (!q) return []
  return past.filter((p) => p.kind === kind && p.note.toLocaleLowerCase().includes(q)).slice(0, 5)
}

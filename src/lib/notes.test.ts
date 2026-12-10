import assert from 'node:assert/strict'
import { test } from 'node:test'

import { matchNotes, type PastNote } from './notes'

// Ranked as the server sends them: most used first, then most recent.
const past: PastNote[] = [
  { kind: 'expense', note: 'ข้าวมันไก่', categoryId: 'food', amount: 5_000 },
  { kind: 'expense', note: 'Big C', categoryId: 'home', amount: 120_000 },
  { kind: 'income', note: 'Salary', categoryId: null, amount: 3_000_000 },
  { kind: 'expense', note: 'ร้านข้าวแกง', categoryId: 'food', amount: 6_000 },
  { kind: 'expense', note: 'Coffee', categoryId: 'treats', amount: 6_500 },
  { kind: 'expense', note: 'Iced coffee', categoryId: 'treats', amount: 7_000 },
]

test('a note suggests past notes that contain what is typed, anywhere in them', () => {
  assert.deepEqual(
    matchNotes(past, 'expense', 'ข้าว').map((n) => n.note),
    ['ข้าวมันไก่', 'ร้านข้าวแกง'],
  )
})

test('case does not matter, and the server ranking is kept', () => {
  assert.deepEqual(
    matchNotes(past, 'expense', 'COFF').map((n) => n.note),
    ['Coffee', 'Iced coffee'],
  )
})

test('an expense never suggests an income note, nor the other way round', () => {
  assert.deepEqual(matchNotes(past, 'expense', 'sal'), [])
  assert.deepEqual(
    matchNotes(past, 'income', 'a').map((n) => n.note),
    ['Salary'],
  )
})

test('an empty note suggests nothing, and at most 5 show', () => {
  assert.deepEqual(matchNotes(past, 'expense', '  '), [])
  const many = Array.from({ length: 8 }, (_, i): PastNote => ({ kind: 'expense', note: `Taxi ${i}`, categoryId: 'go', amount: 100 }))
  assert.equal(matchNotes(many, 'expense', 'taxi').length, 5)
})

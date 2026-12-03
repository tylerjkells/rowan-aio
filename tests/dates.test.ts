import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseDueDate } from '../src/shared/dates'

// a meeting on Friday, November 27 2026
const REF = '2026-11-27T15:00:00'
const due = (text: string): string | null => parseDueDate(text, REF)

test('weekdays mean the next one after the meeting', () => {
  assert.equal(due('Friday'), '2026-12-04')
  assert.equal(due('by Monday'), '2026-11-30')
  assert.equal(due('next Monday'), '2026-12-07')
  assert.equal(due('mon'), '2026-11-30')
  assert.equal(due('tues'), '2026-12-01')
  assert.equal(due('Thurs.'), '2026-12-03')
  assert.equal(due('wednesday'), '2026-12-02')
})

test('a month is not a Monday', () => {
  // these used to read as "next Monday" and "this Monday"
  assert.equal(due('next month'), '2026-12-31')
  assert.equal(due('this month'), '2026-11-30')
  assert.equal(due('end of next month'), '2026-12-31')
  assert.equal(due('by end of month'), '2026-11-30')
  assert.equal(due('end of the month'), '2026-11-30')
  assert.equal(due('EOM'), '2026-11-30')
  assert.equal(due('monthly'), null)
  assert.equal(due('saturation'), null)
})

test('next month from late in the year rolls into January', () => {
  assert.equal(parseDueDate('next month', '2026-12-10T09:00:00'), '2027-01-31')
})

test('relative days and weeks', () => {
  assert.equal(due('today'), '2026-11-27')
  assert.equal(due('tomorrow'), '2026-11-28')
  assert.equal(due('this week'), '2026-11-27')
  assert.equal(due('next week'), '2026-12-04')
})

test('calendar dates', () => {
  assert.equal(due('Dec 4'), '2026-12-04')
  assert.equal(due('by January 15th'), '2027-01-15')
  assert.equal(due('12/18'), '2026-12-18')
  // shortly before the meeting: this year's, so it shows overdue
  assert.equal(due('Nov 20'), '2026-11-20')
  assert.equal(due('Feb 30'), null)
})

test('vague timeframes stay text', () => {
  for (const t of ['soon', 'ASAP', 'end of Q3', 'ongoing', '']) assert.equal(due(t), null)
})

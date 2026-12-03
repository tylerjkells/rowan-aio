import { test } from 'node:test'
import assert from 'node:assert/strict'
import { joinPartVoices, normalize, type MeetingPrints, type VoiceResult } from '../src/main/voicejoin'
import type { Meeting, TranscriptSegment } from '../src/shared/types'

// ---- voiceprints with known distances between them ----------------------------

const DIM = 16

/** a unit vector along one axis: two different axes are distance 1 apart */
function axis(i: number): number[] {
  const v = new Array<number>(DIM).fill(0)
  v[i] = 1
  return v
}

/** a print at cosine distance d from the axis i (tilted toward axis j) */
function near(i: number, d: number, j = DIM - 1): number[] {
  const v = new Array<number>(DIM).fill(0)
  v[i] = 1 - d
  v[j] = Math.sqrt(1 - (1 - d) ** 2)
  return v
}

const MODEL = 'nemo_en_titanet_small'

/** the first recording: Alice (voice 0, named by you) and Bob (voice 1, a placeholder) */
function meetingBefore(): { meeting: Pick<Meeting, 'mode' | 'transcript' | 'voices'>; prints: MeetingPrints } {
  const transcript: TranscriptSegment[] = [
    { from: 0, to: 5000, text: 'Morning.', speaker: 'Alice', voice: 0 },
    { from: 5000, to: 12_000, text: 'Hi Alice.', speaker: 'Speaker 2', voice: 1 }
  ]
  return {
    meeting: {
      mode: 'in-person',
      transcript,
      voices: {
        '0': { name: 'Alice', source: 'you', seconds: 30 },
        '1': { name: 'Speaker 2', seconds: 20 }
      }
    },
    prints: {
      model: MODEL,
      voices: [
        { voice: 0, seconds: 30, cleanSeconds: 25, embedding: axis(0) },
        { voice: 1, seconds: 20, cleanSeconds: 15, embedding: axis(1) }
      ]
    }
  }
}

const OFFSET = 60_000

/** the meeting with the part's (unlabeled) lines appended, as the pipeline has it */
function withPart(m: Pick<Meeting, 'mode' | 'transcript' | 'voices'>, lines: TranscriptSegment[]) {
  return { ...m, transcript: [...(m.transcript ?? []), ...lines] }
}

const noLibrary = (): null => null

test("a resumed part's voices join the people already in the meeting, names and all", () => {
  const { meeting, prints } = meetingBefore()
  // in the part the engine numbers voices afresh: Bob speaks first now
  const part: VoiceResult = {
    durationSec: 20,
    model: MODEL,
    segments: [
      { start: 0, end: 6, voice: 0 },
      { start: 6, end: 14, voice: 1 }
    ],
    voices: [
      { voice: 0, seconds: 6, cleanSeconds: 6, embedding: near(1, 0.2) },
      { voice: 1, seconds: 8, cleanSeconds: 8, embedding: near(0, 0.25) }
    ]
  }
  const m = withPart(meeting, [
    { from: OFFSET, to: OFFSET + 6000, text: 'Where were we?', speaker: 'them' },
    { from: OFFSET + 6000, to: OFFSET + 14_000, text: 'The budget.', speaker: 'them' }
  ])
  const out = joinPartVoices(m, prints, part, OFFSET, noLibrary)

  // the lines before the part are untouched
  assert.deepEqual(out.transcript.slice(0, 2), meeting.transcript)
  // Bob's line is voice 1 and keeps his placeholder; Alice's is voice 0 and keeps her name
  assert.equal(out.transcript[2].voice, 1)
  assert.equal(out.transcript[2].speaker, 'Speaker 2')
  assert.equal(out.transcript[3].voice, 0)
  assert.equal(out.transcript[3].speaker, 'Alice')
  // names stay, and the new speech is counted
  assert.deepEqual(out.voices['0'], { name: 'Alice', source: 'you', seconds: 38 })
  assert.deepEqual(out.voices['1'], { name: 'Speaker 2', seconds: 26 })
  assert.equal(Object.keys(out.voices).length, 2)
  // voiceprints: still two voices, each moved toward what the part heard
  assert.deepEqual(
    out.prints.voices.map((v) => [v.voice, v.seconds, v.cleanSeconds]),
    [
      [0, 38, 33],
      [1, 26, 21]
    ]
  )
  const alice = out.prints.voices[0].embedding!
  assert.ok(alice[0] > 0.95 && alice[DIM - 1] > 0, 'mostly the old print, a little of the new')
})

test('someone who joins after the resume is a new voice with the next placeholder', () => {
  const { meeting, prints } = meetingBefore()
  const part: VoiceResult = {
    durationSec: 30,
    model: MODEL,
    segments: [
      { start: 0, end: 10, voice: 0 },
      { start: 10, end: 25, voice: 1 }
    ],
    voices: [
      { voice: 0, seconds: 10, cleanSeconds: 9, embedding: near(0, 0.1) },
      // nowhere near Alice or Bob
      { voice: 1, seconds: 15, cleanSeconds: 14, embedding: axis(5) }
    ]
  }
  const m = withPart(meeting, [
    { from: OFFSET, to: OFFSET + 10_000, text: 'Carol is joining us.' },
    { from: OFFSET + 10_000, to: OFFSET + 25_000, text: 'Hi all, sorry I am late.' }
  ])
  const out = joinPartVoices(m, prints, part, OFFSET, noLibrary)
  assert.equal(out.transcript[2].speaker, 'Alice')
  assert.equal(out.transcript[3].voice, 2, 'numbered after the voices the meeting has')
  assert.equal(out.transcript[3].speaker, 'Speaker 3')
  assert.deepEqual(out.voices['2'], { name: 'Speaker 3', seconds: 15 })
  assert.deepEqual(
    out.prints.voices.map((v) => v.voice),
    [0, 1, 2]
  )
  assert.deepEqual(out.prints.voices[2].embedding, axis(5))
  // Bob didn't speak in the part: his print is as it was
  assert.deepEqual(out.prints.voices[1], prints.voices[1])
})

test('a new voice the library knows gets its name; a weak guess stays a hint', () => {
  const { meeting, prints } = meetingBefore()
  const part: VoiceResult = {
    durationSec: 30,
    model: MODEL,
    segments: [
      { start: 0, end: 12, voice: 0 },
      { start: 12, end: 24, voice: 1 }
    ],
    voices: [
      { voice: 0, seconds: 12, cleanSeconds: 12, embedding: axis(6) },
      { voice: 1, seconds: 12, cleanSeconds: 11, embedding: axis(7) }
    ]
  }
  const m = withPart(meeting, [
    { from: OFFSET, to: OFFSET + 12_000, text: 'Dana here.' },
    { from: OFFSET + 12_000, to: OFFSET + 24_000, text: 'And Eve.' }
  ])
  const out = joinPartVoices(m, prints, part, OFFSET, (p) =>
    normalize(p.embedding!)[6] > 0.9
      ? { name: 'Dana', distance: 0.2, strong: true }
      : { name: 'Erin', distance: 0.5, strong: false }
  )
  assert.equal(out.transcript[2].speaker, 'Dana')
  assert.deepEqual(out.voices['2'], {
    name: 'Dana',
    source: 'voice',
    seconds: 12,
    match: { name: 'Dana', distance: 0.2, strong: true }
  })
  assert.equal(out.transcript[3].speaker, 'Speaker 3')
  assert.deepEqual(out.voices['3'].match, { name: 'Erin', distance: 0.5, strong: false })
})

test("on a call, a new voice that is mostly your microphone is you, and your lines stay yours", () => {
  const { meeting, prints } = meetingBefore()
  const m = withPart({ ...meeting, mode: 'virtual' }, [
    { from: OFFSET, to: OFFSET + 8000, text: 'Can you hear me now?', speaker: 'me' },
    { from: OFFSET + 8000, to: OFFSET + 9000, text: 'Yes.', speaker: 'them' }
  ])
  const part: VoiceResult = {
    durationSec: 10,
    model: MODEL,
    segments: [{ start: 0, end: 9, voice: 0 }],
    voices: [{ voice: 0, seconds: 9, cleanSeconds: 9, embedding: axis(9) }]
  }
  const out = joinPartVoices(m, prints, part, OFFSET, noLibrary)
  assert.deepEqual(out.voices['2'], { name: 'me', source: 'mic', seconds: 9 })
  assert.equal(out.transcript[2].speaker, 'me')
})

test('a short fragment joins a person at the looser cut; a long one needs the strict cut', () => {
  const { meeting, prints } = meetingBefore()
  const part: VoiceResult = {
    durationSec: 30,
    model: MODEL,
    segments: [
      { start: 0, end: 2, voice: 0 },
      { start: 2, end: 20, voice: 1 }
    ],
    voices: [
      // 2s at distance 0.5 from Alice: too short to trust alone, joins her
      { voice: 0, seconds: 2, cleanSeconds: 2, embedding: near(0, 0.5) },
      // 18s at distance 0.5 from Bob: a different person
      { voice: 1, seconds: 18, cleanSeconds: 18, embedding: near(1, 0.5, 4) }
    ]
  }
  const m = withPart(meeting, [
    { from: OFFSET, to: OFFSET + 2000, text: 'Mm.' },
    { from: OFFSET + 2000, to: OFFSET + 20_000, text: 'Let me share my screen.' }
  ])
  const out = joinPartVoices(m, prints, part, OFFSET, noLibrary)
  assert.equal(out.transcript[2].voice, 0)
  assert.equal(out.transcript[3].voice, 2)
})

test('a meeting with no voiceprints yet: the part numbers its voices clear of the ones in use', () => {
  const { meeting } = meetingBefore()
  const part: VoiceResult = {
    durationSec: 10,
    model: MODEL,
    segments: [{ start: 0, end: 9, voice: 0 }],
    voices: [{ voice: 0, seconds: 9, cleanSeconds: 9, embedding: axis(0) }]
  }
  const m = withPart(meeting, [{ from: OFFSET, to: OFFSET + 9000, text: 'Back again.' }])
  // voiceprints forgotten (or from another model): nothing to join to
  for (const earlier of [null, { model: 'other', voices: [] }]) {
    const out = joinPartVoices(m, earlier, part, OFFSET, noLibrary)
    assert.equal(out.transcript[2].voice, 2)
    assert.equal(out.transcript[2].speaker, 'Speaker 3')
    assert.deepEqual(out.voices['0'], meeting.voices!['0'])
    assert.deepEqual(
      out.prints.voices.map((v) => v.voice),
      [2]
    )
  }
})

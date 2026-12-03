import { test } from 'node:test'
import assert from 'node:assert/strict'
import fixWebmDuration from 'fix-webm-duration'
import { appendWebm, salvageWebm, webmEndMs } from '../src/main/webm'
import { appendPartTranscript } from '../src/shared/resume'

// ---- building recordings laid out the way MediaRecorder writes them --------

const UNKNOWN = Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])

/** an EBML size in its shortest form, as Chrome writes them */
function size(n: number): Buffer {
  if (n < 0x7f) return Buffer.from([0x80 | n])
  if (n < 0x3fff) return Buffer.from([0x40 | (n >> 8), n & 0xff])
  return Buffer.from([0x20 | (n >> 16), (n >> 8) & 0xff, n & 0xff])
}

function el(id: number[], data: Buffer | number[], unknown = false): Buffer {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data)
  return Buffer.concat([Buffer.from(id), unknown ? UNKNOWN : size(body.length), body])
}

function float32(v: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeFloatBE(v)
  return b
}

/** a block: track 1, time relative to its cluster, keyframe flag, then a payload naming it */
function block(rel: number, tag: number): Buffer {
  const b = Buffer.alloc(4 + 3)
  b[0] = 0x81
  b.writeInt16BE(rel, 1)
  b[3] = 0x80
  b[4] = 0xab
  b.writeUInt16BE(tag, 5)
  return el([0xa3], b)
}

interface FakeCluster {
  tc: number
  blocks: { rel: number; tag: number }[]
}

/** 60ms blocks, clusters of about a second: what Chrome's MediaRecorder produces */
function clustersFor(seconds: number, firstTag: number): FakeCluster[] {
  const clusters: FakeCluster[] = []
  let tag = firstTag
  for (let t = 0; t < seconds * 1000; t += 1020) {
    const blocks = []
    for (let rel = 0; rel < 1020 && t + rel < seconds * 1000; rel += 60) blocks.push({ rel, tag: tag++ })
    clusters.push({ tc: t, blocks })
  }
  return clusters
}

function recording(clusters: FakeCluster[], channels = 1): Buffer {
  const ebml = el([0x1a, 0x45, 0xdf, 0xa3], Buffer.concat([el([0x42, 0x82], Buffer.from('webm'))]))
  const info = el(
    [0x15, 0x49, 0xa9, 0x66],
    Buffer.concat([el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]), el([0x4d, 0x80], Buffer.from('Chrome'))])
  )
  const tracks = el(
    [0x16, 0x54, 0xae, 0x6b],
    el(
      [0xae],
      Buffer.concat([
        el([0xd7], [1]),
        el([0x86], Buffer.from('A_OPUS')),
        el([0xe1], Buffer.concat([el([0xb5], float32(48000)), el([0x9f], [channels])]))
      ])
    )
  )
  const body = clusters.map((c) =>
    Buffer.concat([
      Buffer.from([0x1f, 0x43, 0xb6, 0x75]),
      UNKNOWN,
      el([0xe7], c.tc < 256 ? [c.tc] : [c.tc >> 8, c.tc & 0xff]),
      ...c.blocks.map((b) => block(b.rel, b.tag))
    ])
  )
  return Buffer.concat([ebml, Buffer.from([0x18, 0x53, 0x80, 0x67]), UNKNOWN, info, tracks, ...body])
}

// ---- reading back what came out (known sizes only, as the output has) ------

function head(b: Buffer, p: number): { id: number; data: number; size: number } {
  let idLen = 1
  while (!(b[p] & (0x80 >> (idLen - 1)))) idLen++
  let id = 0
  for (let i = 0; i < idLen; i++) id = id * 256 + b[p + i]
  const q = p + idLen
  let sizeLen = 1
  while (!(b[q] & (0x80 >> (sizeLen - 1)))) sizeLen++
  let size = b[q] & ((0x80 >> (sizeLen - 1)) - 1)
  for (let i = 1; i < sizeLen; i++) size = size * 256 + b[q + i]
  const unknown = sizeLen === 8 && size === 2 ** 56 - 1
  return { id, data: q + sizeLen, size: unknown ? b.length - (q + sizeLen) : size }
}

/** every block's absolute time and tag, and the Duration header */
function read(b: Buffer): { blocks: { t: number; tag: number }[]; duration: number | null } {
  const ebml = head(b, 0)
  const seg = head(b, ebml.data + ebml.size)
  const blocks: { t: number; tag: number }[] = []
  let duration: number | null = null
  for (let p = seg.data; p < b.length; ) {
    const h = head(b, p)
    if (h.id === 0x1549a966) {
      for (let r = h.data; r < h.data + h.size; ) {
        const c = head(b, r)
        if (c.id === 0x4489) duration = b.readDoubleBE(c.data)
        r = c.data + c.size
      }
    }
    if (h.id === 0x1f43b675) {
      let tc = 0
      let r = h.data
      // a cluster of unknown size (or a patched one swallowing the rest) ends at the next cluster
      while (r < Math.min(b.length, h.data + h.size) && b.readUInt32BE(r) !== 0x1f43b675) {
        const c = head(b, r)
        if (c.id === 0xe7) tc = b.readUIntBE(c.data, c.size)
        if (c.id === 0xa3) blocks.push({ t: tc + b.readInt16BE(c.data + 1), tag: b.readUInt16BE(c.data + 5) })
        r = c.data + c.size
      }
      p = r
      continue
    }
    p = h.data + h.size
  }
  return { blocks, duration }
}

/** what the app stores: the recording with fix-webm-duration's header patch */
async function stored(raw: Buffer, durationMs: number): Promise<Buffer> {
  const g = globalThis as Record<string, unknown>
  g.FileReader ??= class {
    result: ArrayBuffer | null = null
    onloadend: (() => void) | null = null
    readAsArrayBuffer(blob: Blob): void {
      blob.arrayBuffer().then((ab) => {
        this.result = ab
        this.onloadend?.()
      })
    }
  }
  const fix = ((fixWebmDuration as unknown as { default?: typeof fixWebmDuration }).default ??
    fixWebmDuration) as typeof fixWebmDuration
  const blob = await fix(new Blob([raw], { type: 'audio/webm' }), durationMs, { logger: false })
  return Buffer.from(await blob.arrayBuffer())
}

// ---- joining ------------------------------------------------------------------

test('a resumed recording goes on the end, every block kept in order', () => {
  const first = recording(clustersFor(4, 0))
  const second = recording(clustersFor(3, 1000))
  const joined = appendWebm(first, second)

  // the first file's last block starts at 3960ms and runs 60ms
  assert.equal(joined.offsetMs, 4020)
  assert.equal(joined.durationMs, 4020 + 3000)

  const out = read(joined.data)
  const a = read(first).blocks
  const b = read(second).blocks
  assert.deepEqual(out.blocks, [...a, ...b.map((x) => ({ t: x.t + 4020, tag: x.tag }))])
  assert.equal(out.duration, 7020)
  assert.equal(webmEndMs(joined.data), 7020)
})

test("joins onto a stored recording, whose patched header nests the clusters", async () => {
  const raw = recording(clustersFor(5, 0))
  const first = await stored(raw, 5000)
  // patched: a Duration, and sizes filled in (the first cluster's covers the whole file)
  assert.equal(read(first).duration, 5000)
  assert.equal(webmEndMs(first), webmEndMs(raw))

  const second = recording(clustersFor(2, 500))
  const joined = appendWebm(first, second)
  const tags = read(joined.data).blocks.map((x) => x.tag)
  const expected = [...read(raw).blocks, ...read(second).blocks].map((x) => x.tag)
  assert.deepEqual(tags, expected)
  // and the result can itself be stored and joined again
  const again = appendWebm(await stored(joined.data, joined.durationMs), recording(clustersFor(1, 900)))
  assert.equal(again.offsetMs, joined.durationMs)
  assert.equal(read(again.data).blocks.length, expected.length + read(recording(clustersFor(1, 900))).blocks.length)
})

test('a meeting resumed twice keeps all three parts in order', () => {
  const one = appendWebm(recording(clustersFor(2, 0)), recording(clustersFor(2, 100)))
  const two = appendWebm(one.data, recording(clustersFor(2, 200)))
  const times = read(two.data).blocks.map((x) => x.t)
  assert.ok(times.every((t, i) => i === 0 || t > times[i - 1]), 'times only go forward')
  assert.equal(two.offsetMs, one.durationMs)
  assert.equal(read(two.data).blocks[read(two.data).blocks.length - 1].tag, read(recording(clustersFor(2, 200))).blocks.at(-1)!.tag)
})

test('recordings in different formats are not joined', () => {
  assert.throws(() => appendWebm(recording(clustersFor(1, 0), 1), recording(clustersFor(1, 0), 2)), /different audio formats/)
  assert.throws(() => appendWebm(Buffer.from('not a webm at all'), recording(clustersFor(1, 0))), /Not a WebM/)
})

// ---- rescuing a recording cut off mid-write ----------------------------------------

test('a recording cut off mid-block keeps every whole block before the cut', () => {
  const whole = recording(clustersFor(3, 0))
  const all = read(whole).blocks
  for (const cut of [whole.length - 1, whole.length - 5, Math.floor(whole.length * 0.6), Math.floor(whole.length * 0.3)]) {
    const s = salvageWebm(whole.subarray(0, cut))
    assert.ok(s, `something survives a cut at ${cut}`)
    const kept = read(s.data).blocks
    assert.ok(kept.length > 0 && kept.length <= all.length)
    assert.deepEqual(kept, all.slice(0, kept.length))
    assert.equal(read(s.data).duration, kept.at(-1)!.t + 60)
    assert.equal(s.durationMs, kept.at(-1)!.t + 60)
  }
})

test('trailing zeros after a power cut are dropped', () => {
  const whole = recording(clustersFor(2, 0))
  const s = salvageWebm(Buffer.concat([whole, Buffer.alloc(4096)]))
  assert.ok(s)
  assert.deepEqual(read(s.data).blocks, read(whole).blocks)
})

test('nothing to rescue gives null', () => {
  const whole = recording(clustersFor(1, 0))
  assert.equal(salvageWebm(Buffer.alloc(0)), null)
  assert.equal(salvageWebm(whole.subarray(0, 40)), null)
  assert.equal(salvageWebm(Buffer.from('garbage garbage garbage')), null)
})

// ---- the transcript ---------------------------------------------------------------

test("a resumed part's transcript moves to where it starts on the meeting's clock", () => {
  const before = [
    { from: 0, to: 4000, text: 'Hello everyone.' },
    { from: 4000, to: 9800, text: 'First item.', speaker: 'me' as const }
  ]
  const part = [
    { from: 0, to: 3000, text: 'Sorry, I dropped.' },
    { from: 3000, to: 5000, text: 'Where were we?', turn: true }
  ]
  const merged = appendPartTranscript(before, part, 10_020)
  assert.deepEqual(merged, [
    ...before,
    { from: 10_020, to: 13_020, text: 'Sorry, I dropped.' },
    { from: 13_020, to: 15_020, text: 'Where were we?', turn: true }
  ])
  // appending the same part again (a retry after a crash) doesn't double it
  assert.deepEqual(appendPartTranscript(merged, part, 10_020), merged)
  // an empty part leaves the transcript as it was
  assert.deepEqual(appendPartTranscript(before, [], 10_020), before)
})

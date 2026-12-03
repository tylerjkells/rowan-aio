/**
 * Just enough WebM (Matroska / EBML) to put recordings end to end, and to
 * rescue one that was cut off mid-write.
 *
 * MediaRecorder writes an EBML header, then a Segment of unknown size holding
 * Info, Tracks and a run of Clusters (also of unknown size), each a Timecode
 * followed by SimpleBlocks whose times are relative to it. Stitching keeps
 * the first file's header, rewrites Info with the new Duration, and copies
 * every cluster's blocks byte for byte, moving the later file's cluster
 * timecodes past the end of the earlier one. Nothing is decoded or
 * re-encoded, so it is fast and lossless.
 *
 * Parsing stops at the first element that is cut short, so a file that
 * ends mid-block (power lost while recording) keeps everything before it.
 */

const ID = {
  EBML: 0x1a45dfa3,
  Segment: 0x18538067,
  Info: 0x1549a966,
  Tracks: 0x1654ae6b,
  Cluster: 0x1f43b675,
  Cues: 0x1c53bb6b,
  SeekHead: 0x114d9b74,
  Tags: 0x1254c367,
  Chapters: 0x1043a770,
  Attachments: 0x1941a469,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
  BlockGroup: 0xa0,
  Block: 0xa1,
  TimecodeScale: 0x2ad7b1,
  Duration: 0x4489,
  TrackEntry: 0xae,
  CodecID: 0x86,
  Audio: 0xe1,
  SamplingFrequency: 0xb5,
  Channels: 0x9f
} as const

/** elements that end a Cluster of unknown size when they turn up inside it */
const SEGMENT_LEVEL = new Set<number>([
  ID.Cluster,
  ID.Cues,
  ID.Info,
  ID.Tracks,
  ID.SeekHead,
  ID.Tags,
  ID.Chapters,
  ID.Attachments,
  ID.EBML,
  ID.Segment
])

interface Head {
  /** where the element starts */
  start: number
  id: number
  /** where its data starts */
  data: number
  /** null: unknown size (runs to the end of its parent) */
  size: number | null
}

/** an element header at p, or null if it runs past the end or is malformed */
function readHead(b: Buffer, p: number, end: number): Head | null {
  if (p >= end) return null
  // id: 1-4 bytes, length marker kept
  const first = b[p]
  let idLen = 1
  while (idLen <= 4 && !(first & (0x80 >> (idLen - 1)))) idLen++
  if (idLen > 4 || p + idLen > end) return null
  let id = 0
  for (let i = 0; i < idLen; i++) id = id * 256 + b[p + i]

  // size: 1-8 bytes, length marker dropped; all ones means unknown
  const q = p + idLen
  if (q >= end) return null
  const s0 = b[q]
  let sizeLen = 1
  while (sizeLen <= 8 && !(s0 & (0x80 >> (sizeLen - 1)))) sizeLen++
  if (sizeLen > 8 || q + sizeLen > end) return null
  const mask = (0x80 >> (sizeLen - 1)) - 1
  let size = s0 & mask
  let allOnes = size === mask
  for (let i = 1; i < sizeLen; i++) {
    size = size * 256 + b[q + i]
    if (b[q + i] !== 0xff) allOnes = false
  }
  return { start: p, id, data: q + sizeLen, size: allOnes ? null : size }
}

function readUint(b: Buffer, p: number, len: number): number {
  let v = 0
  for (let i = 0; i < len; i++) v = v * 256 + b[p + i]
  return v
}

function readFloat(b: Buffer, p: number, len: number): number {
  return len === 4 ? b.readFloatBE(p) : len === 8 ? b.readDoubleBE(p) : NaN
}

/** EBML variable-length size, shortest form */
function encodeSize(n: number): Buffer {
  for (let len = 1; len <= 8; len++) {
    // all-ones is reserved for "unknown"
    if (n < 2 ** (7 * len) - 1) {
      const out = Buffer.alloc(len)
      let v = n
      for (let i = len - 1; i >= 0; i--) {
        out[i] = v % 256
        v = Math.floor(v / 256)
      }
      out[0] |= 0x80 >> (len - 1)
      return out
    }
  }
  throw new Error('EBML element too large')
}

function encodeId(id: number): Buffer {
  const bytes: number[] = []
  let v = id
  while (v > 0) {
    bytes.unshift(v & 0xff)
    v = Math.floor(v / 256)
  }
  return Buffer.from(bytes)
}

function element(id: number, data: Buffer): Buffer {
  return Buffer.concat([encodeId(id), encodeSize(data.length), data])
}

function uintElement(id: number, value: number): Buffer {
  const bytes: number[] = []
  let v = Math.max(0, Math.round(value))
  do {
    bytes.unshift(v % 256)
    v = Math.floor(v / 256)
  } while (v > 0)
  return element(id, Buffer.from(bytes))
}

interface Cluster {
  /** in TimecodeScale ticks */
  timecode: number
  /** the blocks, byte for byte */
  blocks: Buffer[]
  /** start time of each block, in ticks */
  times: number[]
}

interface ParsedWebm {
  /** the EBML header element, verbatim */
  ebml: Buffer
  /** Info's children other than Duration, verbatim */
  infoRest: Buffer
  tracks: Buffer
  /** nanoseconds per tick */
  scale: number
  codec: string
  channels: number
  rate: number
  clusters: Cluster[]
}

/** a block's time relative to its cluster: track number (vint), then int16 */
function blockRelTime(b: Buffer, data: number, end: number): number | null {
  const first = b[data]
  let len = 1
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++
  if (len > 8 || data + len + 2 > end) return null
  return b.readInt16BE(data + len)
}

/** the audio format of the first track (the only one an audio recording has) */
function parseTracks(b: Buffer, start: number, end: number): { codec: string; channels: number; rate: number } {
  const out = { codec: '', channels: 1, rate: 8000 }
  const walk = (from: number, to: number, inTrack: boolean): void => {
    for (let p = from; p < to; ) {
      const h = readHead(b, p, to)
      if (!h || h.size === null) return
      const next = Math.min(to, h.data + h.size)
      if (h.id === ID.TrackEntry && !inTrack) {
        walk(h.data, next, true)
        return
      }
      if (h.id === ID.Audio) walk(h.data, next, true)
      else if (h.id === ID.CodecID) out.codec = b.subarray(h.data, next).toString('latin1')
      else if (h.id === ID.Channels) out.channels = readUint(b, h.data, h.size)
      else if (h.id === ID.SamplingFrequency) out.rate = readFloat(b, h.data, h.size)
      p = next
    }
  }
  walk(start, end, false)
  return out
}

/** parse a recording, keeping every whole block; throws if it isn't a usable webm */
function parse(b: Buffer): ParsedWebm {
  const end = b.length
  const ebml = readHead(b, 0, end)
  if (!ebml || ebml.id !== ID.EBML || ebml.size === null || ebml.data + ebml.size > end) {
    throw new Error('Not a WebM file')
  }
  const seg = readHead(b, ebml.data + ebml.size, end)
  if (!seg || seg.id !== ID.Segment) throw new Error('WebM file has no Segment')
  const segEnd = seg.size === null ? end : Math.min(end, seg.data + seg.size)

  let infoRest: Buffer | null = null
  let tracks: Buffer | null = null
  let scale = 1_000_000
  let track = { codec: '', channels: 1, rate: 8000 }
  const clusters: Cluster[] = []

  let p = seg.data
  outer: while (p < segEnd) {
    const h = readHead(b, p, segEnd)
    if (!h) break
    if (h.id === ID.Cluster) {
      const cEnd = h.size === null ? segEnd : Math.min(segEnd, h.data + h.size)
      const cluster: Cluster = { timecode: -1, blocks: [], times: [] }
      let q = h.data
      let cut = false
      while (q < cEnd) {
        const c = readHead(b, q, cEnd)
        if (!c) {
          cut = true
          break
        }
        // ends a cluster of unknown size; and fix-webm-duration gives the
        // first cluster a size that swallows all the rest, so a cluster
        // turning up inside one is its sibling, not its child
        if (SEGMENT_LEVEL.has(c.id)) break
        if (c.size === null || c.data + c.size > cEnd) {
          cut = true
          break
        }
        const cNext = c.data + c.size
        if (c.id === ID.Timecode) {
          cluster.timecode = readUint(b, c.data, c.size)
        } else if (c.id === ID.SimpleBlock || c.id === ID.BlockGroup) {
          let rel: number | null = null
          if (c.id === ID.SimpleBlock) rel = blockRelTime(b, c.data, cNext)
          else {
            for (let r = c.data; r < cNext; ) {
              const g = readHead(b, r, cNext)
              if (!g || g.size === null) break
              if (g.id === ID.Block) rel = blockRelTime(b, g.data, g.data + g.size)
              r = g.data + g.size
            }
          }
          if (rel !== null && cluster.timecode >= 0) {
            cluster.blocks.push(b.subarray(c.start, cNext))
            cluster.times.push(cluster.timecode + rel)
          }
        }
        // Position, PrevSize and the like would be wrong once moved: dropped
        q = cNext
      }
      if (cluster.timecode >= 0 && cluster.blocks.length > 0) clusters.push(cluster)
      if (cut) break outer
      p = q
      continue
    }
    if (h.size === null || h.data + h.size > segEnd) break
    const next = h.data + h.size
    if (h.id === ID.Info) {
      const rest: Buffer[] = []
      for (let r = h.data; r < next; ) {
        const c = readHead(b, r, next)
        if (!c || c.size === null) break
        if (c.id === ID.TimecodeScale) scale = readUint(b, c.data, c.size) || scale
        if (c.id !== ID.Duration) rest.push(b.subarray(c.start, c.data + c.size))
        r = c.data + c.size
      }
      infoRest = Buffer.concat(rest)
    } else if (h.id === ID.Tracks) {
      tracks = b.subarray(h.start, next)
      track = parseTracks(b, h.data, next)
    }
    // SeekHead and Cues point at byte positions that move: dropped
    p = next
  }

  if (!infoRest || !tracks) throw new Error('WebM file is missing its header')
  return { ebml: b.subarray(0, ebml.data + ebml.size), infoRest, tracks, scale, ...track, clusters }
}

/** when the last block ends, in ticks: its start plus the usual gap between blocks */
function endTicks(clusters: Cluster[]): number {
  const times = clusters.flatMap((c) => c.times)
  if (times.length === 0) return 0
  const last = times[times.length - 1]
  const step = times.length > 1 ? Math.max(0, last - times[times.length - 2]) : 0
  return last + step
}

function build(head: ParsedWebm, clusters: Cluster[], durationTicks: number): Buffer {
  const duration = Buffer.alloc(8)
  duration.writeDoubleBE(durationTicks)
  const info = element(ID.Info, Buffer.concat([head.infoRest, element(ID.Duration, duration)]))
  const out: Buffer[] = [
    head.ebml,
    encodeId(ID.Segment),
    // unknown size, as MediaRecorder writes it
    Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]),
    info,
    head.tracks
  ]
  for (const c of clusters) {
    out.push(element(ID.Cluster, Buffer.concat([uintElement(ID.Timecode, c.timecode), ...c.blocks])))
  }
  return Buffer.concat(out)
}

const ticksToMs = (ticks: number, scale: number): number => (ticks * scale) / 1e6

/** How long a recording's audio runs, from its blocks (ms). Throws if it isn't a WebM. */
export function webmEndMs(data: Buffer): number {
  const w = parse(data)
  return ticksToMs(endTicks(w.clusters), w.scale)
}

/**
 * A recording cut off mid-write (the app or the PC went down), made whole:
 * every complete block, with a Duration so it seeks. Null if nothing
 * playable survived.
 */
export function salvageWebm(data: Buffer): { data: Buffer; durationMs: number } | null {
  let w: ParsedWebm
  try {
    w = parse(data)
  } catch {
    return null
  }
  if (w.clusters.length === 0) return null
  const ticks = endTicks(w.clusters)
  return { data: build(w, w.clusters, ticks), durationMs: ticksToMs(ticks, w.scale) }
}

/**
 * Put recording `next` straight after recording `first`, where `first`'s
 * audio ends (a gap would be squeezed out by decoders anyway, so the
 * transcript could no longer line up). Returns the joined file, where
 * `next` begins in it, and the new total length, in ms. Throws when the two
 * can't be joined (different formats, not WebM).
 */
export function appendWebm(first: Buffer, next: Buffer): { data: Buffer; offsetMs: number; durationMs: number } {
  const a = parse(first)
  const b = parse(next)
  if (a.codec !== b.codec || a.channels !== b.channels || a.rate !== b.rate) {
    throw new Error('The recordings use different audio formats')
  }
  if (a.scale !== b.scale) throw new Error('The recordings use different time scales')
  const offset = endTicks(a.clusters)
  const moved = b.clusters.map((c) => ({
    ...c,
    timecode: c.timecode + offset,
    times: c.times.map((t) => t + offset)
  }))
  const all = [...a.clusters, ...moved]
  const ticks = endTicks(all)
  return {
    data: build(a, all, ticks),
    offsetMs: ticksToMs(offset, a.scale),
    durationMs: ticksToMs(ticks, a.scale)
  }
}

import type { TranscriptSegment } from './types'

/**
 * A meeting's transcript with a resumed part's appended: the part's
 * segments (timed from the part's own start) move to where the part begins
 * on the meeting's clock. Anything already at or past that point came from
 * an earlier try at appending this part, so it is replaced, not doubled.
 */
export function appendPartTranscript(
  before: TranscriptSegment[],
  part: TranscriptSegment[],
  offsetMs: number
): TranscriptSegment[] {
  const kept = before.filter((s) => s.from < offsetMs)
  const moved = part.map((s) => ({ ...s, from: Math.round(s.from + offsetMs), to: Math.round(s.to + offsetMs) }))
  return [...kept, ...moved]
}

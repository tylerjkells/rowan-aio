import { useEffect, useState } from 'react'
import type { AutoEndReason } from '../../shared/types'

/**
 * "Still in the meeting?" A recording that stopped without the user asking
 * (the auto-end rules, or the app or PC going down mid-meeting) is offered
 * back for a while, so carrying on keeps it one meeting instead of two.
 */

export interface ResumeOfferInfo {
  id: string
  title: string
  reason: AutoEndReason | 'crash'
  /** epoch ms the offer goes away by itself */
  until: number
}

/** how long an offer stays up */
export const RESUME_OFFER_MS = 20 * 60 * 1000

export function ResumeOffer({
  offer,
  onResume,
  onDismiss
}: {
  offer: ResumeOfferInfo | null
  /** rejects with a reason the offer shows */
  onResume: (id: string) => Promise<void>
  onDismiss: () => void
}): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setError(null)
    if (!offer) return
    const t = setTimeout(onDismiss, Math.max(0, offer.until - Date.now()))
    return () => clearTimeout(t)
  }, [offer, onDismiss])

  if (!offer) return <></>

  const what =
    offer.reason === 'crash'
      ? `“${offer.title}” was cut off when Rowan AIO closed unexpectedly. What it recorded is saved.`
      : offer.reason === 'silence'
        ? `“${offer.title}” stopped by itself after it went quiet.`
        : offer.reason === 'callEnded'
          ? `“${offer.title}” stopped by itself when the call app let go of the microphone.`
          : `“${offer.title}” stopped by itself after it ran past its scheduled end.`

  async function resume(): Promise<void> {
    if (!offer || busy) return
    setBusy(true)
    setError(null)
    try {
      await onResume(offer.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resume the recording.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="autoend-prompt resume-offer" role="alertdialog" aria-live="polite">
      <span className="digest-prompt-text">
        <strong>Still in the meeting?</strong> {what} Resume to keep it all in one meeting.
        {error && <span className="field-note error resume-offer-error">{error}</span>}
      </span>
      <button className="btn btn-ghost" onClick={onDismiss}>
        Dismiss
      </button>
      <button className="btn btn-primary" onClick={resume} disabled={busy}>
        <span className="resume-dot" aria-hidden="true" />
        {busy ? 'Starting…' : 'Resume recording'}
      </button>
    </div>
  )
}

import { useEffect, useRef } from 'react'
import type { Participant } from '../../types/classroom'

/** People already in the room when I arrive don't chime. */
const SETTLE_MS = 4000
/** Several people joining together chime once. */
const GAP_MS = 1500

let context: AudioContext | null = null

/**
 * A soft two-note rising chime, like Google Meet's "someone joined". Drawn
 * with Web Audio, so there is no sound file to load. The person already
 * clicked to join, so the browser lets it play.
 */
export function playJoinChime() {
  try {
    context ??= new AudioContext()
    const ctx = context
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime + 0.02
    const notes: [frequency: number, offset: number][] = [
      [659.25, 0], // E5
      [987.77, 0.14], // B5
    ]
    for (const [frequency, offset] of notes) {
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      const at = start + offset
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.45)
      oscillator.connect(gain).connect(ctx.destination)
      oscillator.start(at)
      oscillator.stop(at + 0.5)
    }
  } catch {
    // No audio on this device; joining still shows in the People list.
  }
}

/**
 * Chimes when someone new joins the room, so the tutor notices without
 * watching the screen. Each person chimes once per visit.
 */
export function useJoinChime(participants: Participant[], enabled: boolean) {
  const seen = useRef(new Set<string>())
  const since = useRef(0)
  const lastChime = useRef(0)

  useEffect(() => {
    if (!enabled) {
      seen.current.clear()
      since.current = 0
      return
    }
    const now = Date.now()
    if (since.current === 0) since.current = now
    const settling = now - since.current < SETTLE_MS
    let joined = false
    for (const person of participants) {
      if (person.isSelf || seen.current.has(person.id)) continue
      seen.current.add(person.id)
      if (!settling) joined = true
    }
    if (joined && now - lastChime.current > GAP_MS) {
      lastChime.current = now
      playJoinChime()
    }
  }, [participants, enabled])
}

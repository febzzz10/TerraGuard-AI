/**
 * Opt-in Web Audio API geotechnical alert tone.
 * Never plays without explicit user opt-in (browser autoplay & UX discipline).
 */
let audioCtx = null

function getContext() {
  if (typeof window === 'undefined') return null
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  if (!audioCtx) {
    audioCtx = new AudioCtx()
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

export function playCriticalChime() {
  const ctx = getContext()
  if (!ctx) return

  const now = ctx.currentTime
  const tones = [
    { freq: 587.33, start: 0, dur: 0.14 },     // D5
    { freq: 880.0, start: 0.16, dur: 0.22 },   // A5
  ]

  tones.forEach(({ freq, start, dur }) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, now + start)

    gain.gain.setValueAtTime(0.0001, now + start)
    gain.gain.exponentialRampToValueAtTime(0.11, now + start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur)

    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now + start)
    osc.stop(now + start + dur + 0.02)
  })
}

export function playAckTick() {
  const ctx = getContext()
  if (!ctx) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(520, now)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.05, now + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.08)
}

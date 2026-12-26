import bankUrl from './buzz.wav'
import cues from './buzz.json'
import { audioContext, play } from './sound'

// One mono WAV, indexed by [start frame, frame count] at its original sample rate.
// Convert to seconds because decodeAudioData resamples to the device rate.
const rate = 22050
const effects = Object.values(cues)
let remaining: number[][] = []
let last: number[] | undefined
let bank: AudioBuffer | undefined
let loading = false
let active: AudioBufferSourceNode | undefined

function enabled() {
  return window.AudioContext && localStorage.muted !== 'yes' && localStorage.buzzMuted !== 'yes'
}

// Only the host calls this. Fetch during the lobby, before the first race.
export function prepareBuzzer() {
  if (!enabled() || bank || loading) return
  loading = true
  void fetch(bankUrl)
    .then(async (res) => {
      if (!res.ok) return
      bank = await audioContext().decodeAudioData(await res.arrayBuffer())
    })
    .catch(() => {
      // A failed asset request must not block the game. Use a short chime instead.
    })
    .finally(() => {
      loading = false
    })
}

export function unlockBuzzer() {
  if (!enabled()) return
  const ctx = audioContext()
  if (ctx.state !== 'running') void ctx.resume().catch(() => {})
}

export function stopBuzzer() {
  active?.stop()
  active = undefined
}

export function buzz() {
  if (!enabled()) return
  const ctx = audioContext()
  // Never queue a stale signal for a later user gesture.
  if (ctx.state !== 'running') return
  if (!bank) {
    prepareBuzzer()
    play(660, 440)
    return
  }
  stopBuzzer()
  if (!remaining.length) remaining = effects.slice()
  let i = Math.floor(Math.random() * remaining.length)
  if (remaining[i] === last) i = (i + 1) % remaining.length
  last = remaining.splice(i, 1)[0]
  const [offset, length] = last
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()
  gain.gain.value = 0.72
  source.buffer = bank
  source.connect(gain).connect(ctx.destination)
  source.onended = () => {
    source.disconnect()
    gain.disconnect()
    if (active === source) active = undefined
  }
  active = source
  source.start(0, offset / rate, length / rate)
}

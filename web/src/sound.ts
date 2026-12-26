let audio: AudioContext | undefined
export function audioContext() {
  return (audio ??= new AudioContext())
}
export function play(...notes: number[]) {
  if (localStorage.muted === 'yes' || !window.AudioContext) return
  const ctx = audioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  notes.forEach((hz, index) => {
    const t = ctx.currentTime + index * 0.11
    const osc = ctx.createOscillator(),
      volume = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = hz
    volume.gain.setValueAtTime(0.0001, t)
    volume.gain.exponentialRampToValueAtTime(0.13, t + 0.008)
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.29)
    osc.connect(volume).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.3)
  })
}

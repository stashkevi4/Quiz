let audio: AudioContext | undefined
export function play(...notes: number[]) {
  if (localStorage.muted === 'yes' || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
  const ctx = audio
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

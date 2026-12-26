import { audioContext } from './sound'

// Only one source may play at a time. Creating/resuming the context directly
// from a tap also unlocks playback for the server-confirmed reveal on iOS.
let context: AudioContext | undefined
let active: AudioBufferSourceNode | undefined
const rate = 44100

export function enableAudio() {
  context ??= audioContext()
  return context.resume()
}
export function stopAudio() {
  if (active) {
    active.onended = null
    active.stop()
    active.disconnect()
    active = undefined
  }
}
export function playAudio(buffer: AudioBuffer, ended: () => void) {
  if (!context || context.state !== 'running') return false
  stopAudio()
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(context.destination)
  source.onended = () => {
    source.disconnect()
    if (active === source) {
      active = undefined
      ended()
    }
  }
  active = source
  source.start()
  return true
}

async function decode(bytes: ArrayBuffer) {
  try {
    return await new OfflineAudioContext(2, 1, rate).decodeAudioData(bytes)
  } catch {
    throw Error('Не вдалося відкрити аудіо. Спробуйте MP3 або WAV.')
  }
}

export const hints = ['Складний', 'Легкий'] as const
export type Clip = { hash: string; name: string; duration?: number }
export type Track = { title: string; clips: (Clip | null)[] }

export async function loadAudio(hash: string) {
  const response = await fetch('/api/audio/' + hash)
  if (!response.ok) throw Error('Аудіо недоступне. Перевірте з’єднання або завантажте файл ще раз.')
  return decode(await response.arrayBuffer())
}

// Encode every decoded frame, using the same format for hints and reveals.
async function upload(samples: AudioBuffer, name: string): Promise<Clip> {
  const count = samples.length
  if (count * 4 + 44 > 32 * 1024 * 1024) throw Error('Розмір аудіо після обробки перевищує 32 МіБ.')
  const data = new ArrayBuffer(44 + count * 4)
  const v = new DataView(data)
  const tag = (at: number, word: string) =>
    new Uint8Array(data, at, word.length).set(new TextEncoder().encode(word))
  tag(0, 'RIFF')
  v.setUint32(4, data.byteLength - 8, true)
  tag(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 2, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 4, true)
  v.setUint16(32, 4, true)
  v.setUint16(34, 16, true)
  tag(36, 'data')
  v.setUint32(40, count * 4, true)
  for (let channel = 0; channel < 2; channel++) {
    const input = samples.getChannelData(Math.min(channel, samples.numberOfChannels - 1))
    for (let i = 0; i < count; i++) {
      const sample = Math.max(-1, Math.min(1, input[i]))
      v.setInt16(44 + 4 * i + channel * 2, sample * 32767, true)
    }
  }
  const result = await fetch('/api/audio', {
    method: 'POST',
    body: new Blob([data], { type: 'audio/wav' }),
  })
  if (!result.ok) throw Error((await result.text()).trim() || 'Не вдалося зберегти аудіо')
  return { hash: (await result.json()).hash, name, duration: count / rate }
}

export async function uploadClip(file: File) {
  if (file.size > 48 * 1024 * 1024) throw Error('Максимальний розмір файлу — 48 МіБ.')
  const samples = await decode(await file.arrayBuffer())
  return upload(samples, file.name)
}

// Short, original instrumental arrangements of public-domain melodies.
// Each hint is actually cut from the same recording used for the reveal.
export async function examples() {
  const tracks: Track[] = []
  for (const [title, notes] of [
    [
      'Jingle Bells',
      [
        64, 64, 64, 0, 64, 64, 64, 0, 64, 67, 60, 62, 64, 0, 0, 0, 65, 65, 65, 65, 65, 64, 64, 64, 64,
        62, 62, 64, 62, 0, 67, 0,
      ],
    ],
    [
      'Ода до радості — Людвіг ван Бетховен',
      [
        64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, 0, 64, 64, 65, 67, 67, 65, 64, 62,
        60, 60, 62, 64, 62, 60, 60, 0,
      ],
    ],
  ] as const) {
    const beat = Math.floor(rate * 0.343)
    const sample = new AudioBuffer({
      length: beat * notes.length + rate,
      sampleRate: rate,
      numberOfChannels: 1,
    })
    const data = sample.getChannelData(0)
    notes.forEach((note, n) => {
      if (!note) return
      const hz = 440 * 2 ** ((note - 69) / 12)
      for (let j = 0; j < rate; j++) {
        const t = j / rate,
          phase = 2 * Math.PI * hz * t
        const wave = Math.sin(phase) + 0.26 * Math.sin(2 * phase) + 0.16 * Math.sin(3 * phase)
        data[n * beat + j] += 0.45 * wave * Math.min(1, j / 180) * Math.exp(-5 * t)
      }
    })
    const clips: Clip[] = []
    for (const [start, seconds] of [
      [12, 1],
      [0, 3],
    ]) {
      const hint = new AudioBuffer({ length: seconds * rate, sampleRate: rate, numberOfChannels: 1 })
      const frames = hint.getChannelData(0)
      frames.set(data.subarray(start * beat, start * beat + hint.length))
      // Soften the cuts in the generated demo only.
      for (let i = 0; i < 175; i++) {
        frames[i] *= i / 175
        frames[frames.length - 1 - i] *= i / 175
      }
      clips.push(await upload(hint, 'Демо · ' + (clips.length + 1)))
    }
    clips.push(await upload(sample, 'Демо · відповідь'))
    tracks.push({ title, clips })
  }
  return tracks
}

import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Check,
  Disc3,
  Headphones,
  Music2,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { enter, message, post, type Ticket } from './model'
import {
  enableAudio,
  examples,
  hints,
  loadAudio,
  playAudio,
  stopAudio,
  uploadClip,
  type Clip,
  type Track,
} from './musicAudio'
import './music.css'

const labels = [...hints, 'Розкриття']
const blank = (): Track => ({ title: '', clips: labels.map(() => null) })
const complete = (track: Track) => track.title.trim() && track.clips.every(Boolean)
const seconds = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 })

function loadDraft(): Track[] {
  // Leave the original four-file draft intact as a backup.
  const saved = localStorage.musicDraftV2 || localStorage.musicDraft
  if (!saved) return [blank()]
  const tracks: Track[] = JSON.parse(saved)
  return tracks.map(({ title, clips }) => ({
    title,
    clips: clips.length === 4 ? [clips[0], clips[2] ?? clips[1], clips[3]] : clips,
  }))
}

export default function MusicEditor() {
  const [tracks, setTracks] = useState<Track[]>(loadDraft)
  const [index, select] = useState(0)
  const [busy, setBusy] = useState('')
  const [playing, setPlaying] = useState(-1)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const track = tracks[index]
  useEffect(() => {
    localStorage.musicDraftV2 = JSON.stringify(tracks)
  }, [tracks])
  useEffect(
    () => () => {
      generation.current++
      stopAudio()
    },
    [],
  )
  function cancel() {
    generation.current++
    stopAudio()
    setPlaying(-1)
    setError('')
  }
  function choose(i: number) {
    cancel()
    select(i)
  }
  function patch(change: Partial<Track>) {
    setTracks((list) => list.map((song, n) => (n === index ? { ...song, ...change } : song)))
  }
  function move(step: number) {
    const copy = tracks.slice()
    copy.splice(index, 1)
    copy.splice(index + step, 0, track)
    setTracks(copy)
    choose(index + step)
  }
  function remove() {
    if ((track.title || track.clips.some(Boolean)) && !confirm('Видалити цей раунд із плейлиста?'))
      return
    setTracks(tracks.length === 1 ? [blank()] : tracks.filter((_, i) => i !== index))
    choose(Math.max(0, index - 1))
  }
  async function run(key: string, job: () => Promise<void>) {
    if (busy) return
    cancel()
    setBusy(key)
    try {
      await job()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy('')
    }
  }
  function attach(i: number, file?: File) {
    if (!file) return
    void run(String(i), async () => {
      const clip = await uploadClip(file)
      patch({ clips: track.clips.map((c, n) => (n === i ? clip : c)) })
    })
  }
  async function preview(i: number, clip: Clip) {
    cancel()
    if (i === playing) return
    const id = generation.current
    setPlaying(i)
    try {
      const [buffer] = await Promise.all([loadAudio(clip.hash), enableAudio()])
      if (id !== generation.current) return
      if (!playAudio(buffer, () => setPlaying(-1))) throw Error('Увімкніть аудіо на пристрої')
    } catch (e) {
      if (id === generation.current) {
        setPlaying(-1)
        setError(message(e))
      }
    }
  }
  function demo() {
    void run('demo', async () => {
      const result = await examples()
      const previous = tracks.length === 1 && !track.title && !track.clips.some(Boolean) ? [] : tracks
      setTracks([...previous, ...result])
      select(previous.length)
    })
  }
  function create() {
    const incomplete = tracks.findIndex((t) => !complete(t))
    if (incomplete !== -1) {
      choose(incomplete)
      setError('Заповніть назву та додайте три уривки для раунду ' + (incomplete + 1) + '.')
      return
    }
    void run('create', async () => {
      const songs = tracks.map((t) => ({ title: t.title.trim(), clips: t.clips.map((c) => c!.hash) }))
      const ticket = await post<Ticket>('rooms', { mode: 'music', songs })
      if (location.hash === '#music') enter('host', ticket)
    })
  }
  return (
    <main className="music-setup card">
      <div className="music-editor-heading row">
        <button className="icon soft" aria-label="Назад" onClick={() => (location.hash = '')}>
          <ArrowLeft />
        </button>
        <h1>Вгадай пісню за 1 секунду</h1>
      </div>
      <div className="music-layout">
        <aside className="playlist">
          <div className="row between">
            <h3>Плейлист</h3>
            <span>{tracks.length}</span>
          </div>
          <div className="music-tracks">
            {tracks.map((song, i) => (
              <button key={i} disabled={!!busy} aria-current={i === index} onClick={() => choose(i)}>
                <b>{i + 1}</b>
                <span>{song.title || 'Нова пісня'}</span>
                {complete(song) ? <Check /> : <Music2 />}
              </button>
            ))}
          </div>
          <button
            className="soft wide"
            disabled={!!busy}
            onClick={() => {
              setTracks([...tracks, blank()])
              choose(tracks.length)
            }}
          >
            <Plus />
            Додати раунд
          </button>
          <button className="text wide" disabled={!!busy} onClick={demo}>
            <Headphones />
            {busy === 'demo' ? 'Готуємо демо…' : 'Додати 2 демопісні'}
          </button>
        </aside>
        <section className="track-editor">
          <div className="row between">
            <h2>Раунд {index + 1}</h2>
            <div className="row track-tools">
              <button
                className="soft icon"
                disabled={!!busy || !index}
                aria-label="Підняти раунд"
                onClick={() => move(-1)}
              >
                <ArrowUp />
              </button>
              <button
                className="soft icon"
                disabled={!!busy || index === tracks.length - 1}
                aria-label="Опустити раунд"
                onClick={() => move(1)}
              >
                <ArrowDown />
              </button>
              <button
                className="danger icon"
                disabled={!!busy}
                aria-label="Видалити раунд"
                onClick={remove}
              >
                <Trash2 />
              </button>
            </div>
          </div>
          <label>
            Пісня та виконавець
            <input
              value={track.title}
              maxLength={160}
              placeholder="Назва, яку побачать після відповіді"
              disabled={!!busy}
              onChange={(e) => {
                patch({ title: e.target.value })
                setError('')
              }}
            />
          </label>
          <p className="muted">
            Додайте складний уривок за 2 бали, легкий за 1 бал і окремий уривок для розкриття пісні.
            Кожен файл відтворюється повністю.
          </p>
          <div className="clip-list">
            {labels.map((label, i) => {
              const clip = track.clips[i]
              return (
                <div
                  className={'clip-row ' + (i === hints.length ? 'reveal-clip' : '')}
                  key={i}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    attach(i, e.dataTransfer.files[0])
                  }}
                >
                  <strong>{i === hints.length ? <Disc3 /> : hints.length - i}</strong>
                  <div>
                    <b>{label}</b>
                    <small title={clip?.name}>
                      {busy === String(i) ? (
                        'Завантажуємо…'
                      ) : clip ? (
                        <>
                          <span>{seconds.format(clip.duration)} с</span> · <span>{clip.name}</span>
                        </>
                      ) : (
                        'Аудіофайл'
                      )}
                    </small>
                  </div>
                  {clip && (
                    <button
                      disabled={!!busy}
                      className="soft icon"
                      aria-label={(playing === i ? 'Зупинити' : 'Прослухати') + ' · ' + label}
                      onClick={() => preview(i, clip)}
                    >
                      {playing === i ? <Pause /> : <Play fill="currentColor" />}
                    </button>
                  )}
                  <label className="file-label">
                    <Upload />
                    {clip ? 'Замінити' : 'Додати'}
                    <input
                      type="file"
                      aria-label={'Аудіо · ' + label}
                      accept="audio/*,.m4a,.mp3,.wav,.ogg,.flac"
                      disabled={!!busy}
                      onChange={(e) => {
                        attach(i, e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>
              )
            })}
          </div>
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          <div className="row between wrap music-create">
            <span>
              Готово {tracks.filter(complete).length} з {tracks.length}
            </span>
            <button className="primary" disabled={!!busy} onClick={create}>
              Створити кімнату
              <ArrowRight />
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}

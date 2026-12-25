import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Crown,
  Disc3,
  Eye,
  EyeOff,
  FastForward,
  Headphones,
  LockKeyhole,
  Music2,
  Play,
  RotateCcw,
  Snowflake,
  Square,
  Trophy,
  Undo2,
  X,
  Zap,
} from 'lucide-react'
import { nameOf, message, type RoomProps, type State } from './model'
import { enableAudio, hints, loadAudio, playAudio, stopAudio } from './musicAudio'
import './music.css'

const points = (value: number) => value + (value === 1 ? ' бал' : ' бали')
const time = (ms: number) => (ms / 1000).toFixed(3).replace('.', ',') + ' с'

// Remount for every new song, not for guesses. A snapshot received on
// reconnect must never start playback again on its own.
function HostDeck({ s, send }: RoomProps) {
  const music = s.music!
  const [buffers, setBuffers] = useState<AudioBuffer[]>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [playing, setPlaying] = useState(0)
  const [show, setShow] = useState(false)
  const last = useRef(music.sequence)
  const sources = music.clips!.join(',')
  const solved = s.phase === 'solution'
  const judging = s.phase === 'judging'
  const first = s.buzzes?.[0]
  const voters = music.requests || []
  useEffect(() => {
    let live = true
    setError('')
    Promise.all(sources.split(',').map(loadAudio))
      .then((clips) => {
        if (live) setBuffers(clips)
      })
      .catch((e) => {
        if (live) setError(message(e))
      })
    return () => {
      live = false
      stopAudio()
    }
  }, [sources, retry])
  useEffect(() => {
    if (last.current === music.sequence || !buffers) return
    last.current = music.sequence
    const index = music.played
    if (playAudio(buffers[index - 1], () => setPlaying(0))) {
      setPlaying(index)
    } else {
      setError('Відтворення призупинено. Натисніть кнопку уривка ще раз.')
    }
  }, [buffers, music.sequence, music.played])
  function act(type: string, fields: Record<string, unknown> = {}) {
    setError('')
    void enableAudio()
      .then(() => send(type, fields))
      .catch(() => setError('Не вдалося ввімкнути звук на цьому пристрої.'))
  }
  function play(index: number) {
    const override = judging && index > music.part
    if (override && !confirm('Відкрити підказку й скасувати поточну спробу без балів?')) return
    act('play', { index, force: override })
  }
  function reveal() {
    if (!confirm('Розкрити пісню без нарахування балів?')) return
    if (!buffers) send('reveal', { force: judging })
    else act('reveal', { force: judging })
  }
  const stopButton = (
    <button
      className={solved ? 'glass' : 'glass icon'}
      aria-label="Зупинити звук"
      onClick={() => {
        stopAudio()
        setPlaying(0)
      }}
    >
      <Square fill="currentColor" />
      {solved && 'Зупинити звук'}
    </button>
  )
  return (
    <>
      {!solved && (
        <div className="host-key">
          <div className="deck-tools">
            <button className="glass slim" onClick={() => setShow(!show)}>
              {show ? <EyeOff /> : <Eye />}
              {show ? 'Сховати назву' : 'Показати назву'}
            </button>
            {playing > 0 && stopButton}
          </div>
          {show && <strong>{music.title}</strong>}
        </div>
      )}
      {!buffers && !error && <p role="status">Завантажуємо уривки…</p>}
      {error && (
        <div className="error" role="alert">
          {error}{' '}
          {!buffers && (
            <button className="text" onClick={() => setRetry((n) => n + 1)}>
              Спробувати ще раз
            </button>
          )}
        </div>
      )}
      <div className="deck-buttons">
        {hints.map((label, i) => {
          const index = i + 1
          const replay = index <= music.part
          const locked = !replay && (solved || index > music.part + 1)
          const live = playing === index
          return (
            <button
              key={label}
              disabled={!buffers || locked}
              aria-label={(replay ? 'Повторити' : 'Відкрити') + ' уривок ' + index}
              className={(replay ? 'available' : '') + (live ? ' live' : '')}
              onClick={() => play(index)}
            >
              <span>
                {locked ? <LockKeyhole /> : replay ? <RotateCcw /> : <Play fill="currentColor" />}
                {label}
              </span>
              <b>{replay ? 'Повторити' : points(hints.length - i)}</b>
            </button>
          )
        })}
      </div>
      {solved ? (
        <div className="row center wrap">
          {playing > 0 ? (
            stopButton
          ) : (
            <button className="glass" disabled={!buffers} onClick={() => play(hints.length + 1)}>
              <RotateCcw />
              Повторити відповідь
            </button>
          )}
          <button className="primary" onClick={() => send('next')}>
            {s.round === s.total ? 'Підсумки гри' : 'Наступна пісня'}
            <ArrowRight />
          </button>
        </div>
      ) : (
        <>
          {judging && first && (
            <div className="row center wrap">
              <button className="good" onClick={() => act('judge', { player: first.id, correct: true })}>
                <Check />
                Правильно +{music.points}
              </button>
              <button
                className="bad"
                onClick={() => send('judge', { player: first.id, correct: false })}
              >
                <X />
                Неправильно
              </button>
              <button className="glass slim" onClick={() => send('cancelBuzz', { player: first.id })}>
                <Undo2 /> Скасувати натискання
              </button>
            </div>
          )}
          {music.part > 0 && music.part < hints.length && (
            <p className="requests">
              <FastForward />
              Просять ще уривок · {voters.length} / {s.players.length}
            </p>
          )}
          <button className="skip-song" onClick={reveal}>
            Розкрити без балів
            <ArrowRight />
          </button>
        </>
      )}
    </>
  )
}

function PlayerDeck({ s, send }: RoomProps) {
  const m = s.music!
  const mine = s.buzzes?.find((b) => b.id === s.me)
  const frozen = s.attempted?.includes(s.me)
  const requested = m.requests?.includes(s.me)
  const wait = !m.part
  function press() {
    if (wait || mine || frozen) return
    send('buzz')
  }
  return (
    <>
      <button
        className="buzz song-buzz"
        disabled={wait || !!mine || frozen}
        onPointerDown={(e) => {
          if (e.button === 0) press()
        }}
        onClick={(event) => {
          if (event.detail === 0) press()
        }}
      >
        {wait ? (
          <>
            <LockKeyhole />
            Чекайте уривок
          </>
        ) : frozen ? (
          <>
            <Snowflake />
            Спробу використано
          </>
        ) : mine ? (
          <>{s.buzzes?.[0] === mine ? 'Ви перші!' : '+' + time(mine.delay)}</>
        ) : (
          <>
            <Zap fill="currentColor" />
            {s.phase === 'judging' ? 'Перевірити час' : 'Відповісти'}
          </>
        )}
      </button>
      {frozen && (
        <p>
          Ви зможете відповісти знову{' '}
          {m.part < hints.length ? 'після легкої підказки' : 'на наступну пісню'}.
        </p>
      )}
      {m.part > 0 && m.part < hints.length && (
        <button className="glass" aria-pressed={!!requested} onClick={() => send('more')}>
          {requested ? <Check /> : <FastForward />}
          {requested ? 'Запит надіслано' : 'Ще уривок'} · {m.requests?.length || 0}/{s.players.length}
        </button>
      )}
    </>
  )
}

function MusicScores({ s }: { s: State }) {
  const end = s.phase === 'finished'
  const roster = [...s.players].sort((a, b) => b.score - a.score)
  const race = s.buzzes || s.music!.previous
  const tie = race && race.length > 1 && race[1].delay === 0
  return (
    <section className={'music-scores card' + (end ? ' complete-scores' : '')}>
      <h2>
        <Trophy /> {end ? 'Результати гри' : 'Рахунок'}
      </h2>
      {!!race?.length && !end && <p>{!s.buzzes ? 'Попередня спроба' : 'Час від першого натискання'}</p>}
      <ol>
        {roster.map((p) => {
          const pressed = race?.find((b) => b.id === p.id)
          const first = pressed && race?.[0] === pressed
          const frozen = !end && s.phase !== 'solution' && s.attempted?.includes(p.id)
          return (
            <li
              key={p.id}
              className={(first && !end ? 'race-first ' : '') + (s.me === p.id ? 'my-score' : '')}
            >
              <span className="rank">
                {p.score === roster[0].score && end ? (
                  <Crown />
                ) : (
                  roster.findIndex((q) => q.score === p.score) + 1
                )}
              </span>
              <span className="score-name">
                {p.name}
                {p.id === s.me ? ' (Ви)' : ''}
                {!p.online && ' · офлайн'}
                {!end && pressed && <small>{first ? 'Перший сигнал' : '+' + time(pressed.delay)}</small>}
              </span>
              {frozen && <Snowflake aria-label="Спробу використано" />}
              {!end && s.phase !== 'solution' && s.music!.requests?.includes(p.id) && (
                <FastForward aria-label="Ще уривок" />
              )}
              <b>{p.score}</b>
            </li>
          )
        })}
      </ol>
      {tie && !end && <p>Збіг до мілісекунди. Першого визначено жеребом.</p>}
    </section>
  )
}

export function MusicGame(props: RoomProps) {
  const { s, send, code } = props
  const m = s.music!
  const host = s.me === 'host'
  const first = s.buzzes?.[0]
  const correct = s.outcome === 'correct'
  const solved = s.phase === 'solution'
  const stuck = s.attempted?.length === s.players.length
  const last = s.attempted?.at(-1)
  if (s.phase === 'finished')
    return (
      <main className="stage">
        <div className="music-results stack">
          <MusicScores s={s} />
          {host && (
            <button className="primary" onClick={() => send('again')}>
              <RotateCcw />
              Зіграти ще раз
            </button>
          )}
          <button className="glass" onClick={() => (location.hash = '')}>
            На головну
          </button>
        </div>
      </main>
    )
  return (
    <main className="game music-game">
      <div className="gamebar">
        <span>
          <Music2 />
          Раунд {s.round} з {s.total}
        </span>
        <span>
          {host ? (
            'Ведучий'
          ) : (
            <>
              {nameOf(s, s.me)} <strong>{s.players.find((p) => p.id === s.me)?.score}</strong>
            </>
          )}
        </span>
        <span className="code">
          Код гри <b>{code}</b>
        </span>
      </div>
      <div className="music-stage">
        <section className="music-console stack">
          <div className="music-meter" aria-hidden="true">
            {Array.from({ length: 31 }, (_, i) => (
              <i
                key={i}
                style={{
                  height: 16 + Math.abs(Math.sin(i * 19.6) * Math.cos(i * 0.55)) * 83 + '%',
                  animationDelay: -i * 0.13 + 's',
                }}
              />
            ))}
            <span className="vinyl">
              <b>{solved ? <Disc3 /> : <Music2 />}</b>
            </span>
          </div>
          <div className="now-playing" aria-live="polite">
            <span>
              {solved
                ? 'Відповідь'
                : !m.part
                  ? 'Вгадай пісню за 1 секунду'
                  : 'Уривок ' + m.played + ' · ' + points(m.points)}
            </span>
            <h1>
              {solved
                ? m.title
                : first
                  ? first.id === s.me
                    ? 'Відповідайте вголос'
                    : 'Відповідає ' + nameOf(s, first.id)
                  : !m.part
                    ? host
                      ? 'Увімкніть перший уривок'
                      : 'Приготуйтеся слухати'
                    : stuck
                      ? 'Усі використали спробу'
                      : host
                        ? 'Хто знає пісню?'
                        : 'Впізнали пісню?'}
            </h1>
            {solved ? (
              <p>
                {correct && first
                  ? nameOf(s, first.id) + ' · +' + points(m.points)
                  : 'Пісню розкрито без балів'}
              </p>
            ) : first ? (
              <p>Час від відкриття підказки · {time(m.reaction ?? 0)}</p>
            ) : stuck ? (
              <p>{m.part === hints.length ? 'Час розкрити пісню' : 'Потрібен легкий уривок'}</p>
            ) : last ? (
              <p>{nameOf(s, last)} — неправильна відповідь. Решта можуть відповідати.</p>
            ) : (
              <p className="music-caption">
                <Headphones />
                {!m.part
                  ? 'Звук із пристрою ведучого'
                  : m.played < m.part
                    ? 'Повтор попереднього уривка'
                    : 'Підказка ' + m.part + ' з ' + hints.length}
              </p>
            )}
          </div>
          {host ? (
            <HostDeck key={s.round} {...props} />
          ) : !solved ? (
            <PlayerDeck {...props} />
          ) : (
            <p>Очікуємо на ведучого…</p>
          )}
        </section>
        <MusicScores s={s} />
      </div>
    </main>
  )
}

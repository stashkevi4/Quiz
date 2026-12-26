import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Crown,
  Eye,
  Image as Picture,
  LockKeyhole,
  Mic,
  MonitorPlay,
  Music2,
  TreePine,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { money, nameOf, type RoomProps, type State, type Send } from './model'
import { buzz, prepareBuzzer, stopBuzzer, unlockBuzzer } from './buzzer'
import { play } from './sound'
import { Final } from './Final'
import { Clue, Next } from './Clue'
import { MusicGame } from './MusicGame'
import './room.css'

function signal(s: State) {
  switch (s.phase) {
    case 'pricing':
      play(523, 784, 1046, 1318)
      break
    case 'buzzing':
      play(658, 880)
      break
    case 'solution':
      if (s.outcome === 'correct') play(523, 659, 784)
      else play(294, 220)
      break
    case 'revealing':
    case 'board':
      play(587)
      break
    case 'finished':
      play(523, 659, 784, 1046, 784, 1046)
      break
    default:
      play(440, 554)
  }
}

export function Room({
  route,
  code,
  onMode,
}: {
  route: string
  code: string
  onMode: (music: boolean) => void
}) {
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState('')
  const [connected, setConnected] = useState(false)
  const socket = useRef<WebSocket | null>(null)
  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(''), 3500)
    return () => clearTimeout(t)
  }, [error])
  useEffect(() => {
    let stopped = false,
      retry = 0
    const token = sessionStorage.getItem(route) || localStorage.getItem(route)
    if (!token) {
      setFatal('У цьому браузері немає ключа входу до кімнати')
      return
    }
    function connect() {
      // The first snapshot on every connection is state, not a new press.
      let previous: State | undefined
      const ws = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') +
          location.host +
          '/api/rooms/' +
          code +
          '/ws',
      )
      socket.current = ws
      ws.onopen = () => ws.send(JSON.stringify({ token }))
      ws.onmessage = (event) => {
        if (stopped || ws !== socket.current) return
        const msg = JSON.parse(event.data)
        if (msg.fatal) {
          if (localStorage.resume === route) delete localStorage.resume
          sessionStorage.removeItem(route)
          if (localStorage.getItem(route) === token) localStorage.removeItem(route)
          stopped = true
          setFatal(msg.fatal)
          ws.close()
          return
        }
        if (msg.error) {
          setError(msg.error)
          return
        }
        const s: State = msg
        onMode(!!s.music)
        if (previous && (s.phase !== previous.phase || s.turn !== previous.turn)) {
          if (s.phase === 'judging') {
            if (
              s.turn === previous.turn &&
              s.me === 'host' &&
              s.buzzes?.length &&
              (previous.phase === 'buzzing' || previous.phase === 'listening')
            )
              buzz()
          } else if (!s.music) signal(s)
          window.scrollTo(0, 0)
          setError('')
        }
        if (s.phase !== 'finished') localStorage.resume = route
        else if (localStorage.resume === route) delete localStorage.resume
        previous = s
        setConnected(true)
        setState(s)
      }
      ws.onclose = () => {
        if (stopped || ws !== socket.current) return
        setConnected(false)
        retry = window.setTimeout(connect, 1300)
      }
    }
    connect()
    function resume() {
      if (document.hidden || stopped) return
      if (socket.current?.readyState !== WebSocket.OPEN) {
        clearTimeout(retry)
        socket.current?.close()
        connect()
      }
    }
    document.addEventListener('visibilitychange', resume)
    return () => {
      stopped = true
      clearTimeout(retry)
      socket.current?.close()
      document.removeEventListener('visibilitychange', resume)
    }
  }, [route, code, onMode])
  const host = state?.me === 'host'
  useEffect(() => {
    if (!host) return
    prepareBuzzer()
    // Unlock Web Audio from a host gesture, including after a page reload.
    document.addEventListener('click', unlockBuzzer, true)
    return () => {
      document.removeEventListener('click', unlockBuzzer, true)
      stopBuzzer()
    }
  }, [host])
  const send: Send = (type, fields = {}) => {
    if (!state || socket.current?.readyState !== WebSocket.OPEN) return
    setError('')
    socket.current.send(JSON.stringify({ type, turn: state.turn, ...fields }))
  }
  if (fatal || !state)
    return (
      <main className="stage">
        <div className="card stack">
          <h2>{fatal || 'Підключення до гри…'}</h2>
          <button className="secondary" onClick={() => (location.hash = '')}>
            На головну
          </button>
        </div>
      </main>
    )
  const props = { s: state, send, code }
  const { phase } = state
  const final = ['betting', 'writing', 'grading', 'finished'].includes(phase)
  return (
    <>
      {phase === 'lobby' ? (
        <Lobby {...props} />
      ) : state.music ? (
        <MusicGame {...props} />
      ) : (
        <main className="game" data-theme={state.theme}>
          <div className="gamebar">
            <span>
              {final ? (
                <Crown />
              ) : state.theme === 'christmas' ? (
                <TreePine />
              ) : (
                <Zap fill="currentColor" />
              )}
              {final ? 'Фінал' : 'Раунд ' + state.round + ' з ' + state.total}
            </span>
            <span>
              {state.me === 'host' ? (
                <>
                  <MonitorPlay />
                  Ведучий
                </>
              ) : (
                <>
                  {nameOf(state, state.me)}{' '}
                  <strong>{money(state.players.find((p) => p.id === state.me)!.score)}</strong>
                </>
              )}
            </span>
            <span className="code">
              Код гри <b>{code}</b>
            </span>
          </div>
          {final ? (
            <Final {...props} />
          ) : (
            <>
              {phase === 'board' || phase === 'revealing' ? <Board {...props} /> : <Clue {...props} />}
              <Scores s={state} />
            </>
          )}
        </main>
      )}
      {!connected && <div className="reconnect">Відновлюємо з’єднання…</div>}
      {error && (
        <div className="toast" role="alert">
          {error}
        </div>
      )}
    </>
  )
}

function Invite({ code }: { code: string }) {
  const [ip, setIp] = useState('')
  const [copied, setCopied] = useState(false)
  const [unreachable, setUnreachable] = useState(false)
  useEffect(() => {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return
    // Loading a game asset through the invite address also detects a server
    // bound to loopback only. No player credentials are sent in the probe.
    const controller = new AbortController()
    const probe = new Image()
    const timeout = setTimeout(() => setUnreachable(true), 4000)
    probe.onload = () => {
      clearTimeout(timeout)
      setUnreachable(false)
    }
    probe.onerror = () => setUnreachable(true)
    fetch('/api/network', { signal: controller.signal })
      .then((r) => r.json())
      .then(({ ip }) => {
        if (controller.signal.aborted) return
        if (!ip) {
          setUnreachable(true)
          return
        }
        setIp(ip)
        const asset = new URL('/bolt.svg', location.href)
        asset.hostname = ip
        asset.search = '?check=' + Date.now()
        probe.src = asset.href
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnreachable(true)
      })
    return () => {
      controller.abort()
      clearTimeout(timeout)
      probe.onload = probe.onerror = null
    }
  }, [])
  const link = new URL('/#join/' + code, location.href)
  if (ip) link.hostname = ip
  async function copy() {
    try {
      await navigator.clipboard.writeText(link.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      prompt('Посилання на гру', link.href)
    }
  }
  return (
    <>
      <div className="invite">
        <QRCodeSVG value={link.href} size={148} fgColor="#221553" marginSize={4} />
        <div>
          <b>Код гри</b>
          <strong>{code}</strong>
          <button className="text" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? 'Скопійовано' : 'Копіювати посилання'}
          </button>
        </div>
      </div>
      {unreachable ? (
        <p className="network-warning" role="status">
          Не вдалося відкрити адресу для телефонів. Перевірте доступ до локальної мережі та налаштування
          брандмауера.
        </p>
      ) : (
        <p className="muted">
          Гравці можуть відсканувати QR-код з телефону в тій самій мережі Wi-Fi або ввести код гри.
        </p>
      )}
      <a className="text" href={'/#join/' + code} target="_blank" rel="noopener noreferrer">
        Відкрити гру для гравця в новій вкладці
      </a>
    </>
  )
}

function Lobby({ s, send, code }: RoomProps) {
  const host = s.me === 'host'
  const [selected, setSelected] = useState('')
  return (
    <main className="stage">
      <section className="card lobby stack" data-theme={s.theme}>
        {s.music && (
          <div className="music-lobby">
            <h3 className="row center">
              <Music2 />
              Вгадай пісню за 1 секунду
            </h3>
            <p>
              Раундів — {s.total}.{' '}
              {host ? 'Під’єднайте колонки до цього пристрою.' : 'Слухайте музику з пристрою ведучого.'}
            </p>
          </div>
        )}
        {s.theme === 'christmas' && (
          <span className="holiday-chip">
            <TreePine /> Різдвяна гра
          </span>
        )}
        <h1>{host ? 'Кімната гри' : 'Ви у грі!'}</h1>
        {host ? (
          <Invite code={code} />
        ) : (
          <p>
            Код гри <b>{code}</b> · Очікуємо на ведучого
          </p>
        )}
        <div className="row between wrap">
          <h3 className="row">
            <Users />
            Гравці ({s.players.length})
          </h3>
          {host && !s.music && s.players.length > 0 && <b>Оберіть, хто починає</b>}
        </div>
        <div className="roster">
          {s.players.length === 0 && <p className="muted">Очікуємо на гравців…</p>}
          {s.players.map((p) => (
            <div key={p.id} className={'person ' + (selected === p.id ? 'chosen' : '')}>
              <button
                disabled={!host || !!s.music}
                onClick={() => setSelected(selected === p.id ? '' : p.id)}
                aria-pressed={selected === p.id}
              >
                <i className={p.online ? 'online' : ''} />
                {p.name}
                {s.me === p.id ? ' (Ви)' : ''}
                {!p.online ? ' · офлайн' : ''}
                {selected === p.id && <Crown />}
              </button>
              {host && (
                <button
                  className="remove"
                  aria-label={'Видалити ' + p.name}
                  onClick={() => {
                    if (confirm('Видалити гравця ' + p.name + '?')) send('remove', { player: p.id })
                  }}
                >
                  <X />
                </button>
              )}
            </div>
          ))}
        </div>
        {host && (
          <button
            className="primary wide"
            disabled={s.music ? !s.players.length : !s.players.some((p) => p.id === selected)}
            onClick={() => send('start', { player: selected })}
          >
            {s.music ? 'Почати гру' : 'Почати раунд'}
            <ArrowRight />
          </button>
        )}
      </section>
    </main>
  )
}

function Board(props: RoomProps) {
  const { s, send } = props
  const host = s.me === 'host'
  const revealing = s.phase === 'revealing'
  const chooser = s.chooser === s.me
  const cats = s.categories!
  const allRevealed = s.revealed === cats.length
  const [selection, setSelection] = useState<{ turn: number; index: number }>()
  const current = selection?.turn === s.turn ? selection.index : revealing ? s.revealed - 1 : -1
  const intro = host ? cats[current] : undefined
  function showIntro(index: number) {
    setSelection({ turn: s.turn, index })
  }
  const rows = Math.max(...cats.map((c) => c.tiles.length))
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!area.current || !s.revealed) return
    const root = area.current.parentElement!
    if (root.scrollWidth > root.clientWidth)
      root.scrollTo({
        left: Math.max(
          0,
          area.current.children[s.revealed - 1].getBoundingClientRect().right -
            root.getBoundingClientRect().right +
            root.scrollLeft,
        ),
        behavior: 'smooth',
      })
  }, [s.revealed])
  return (
    <>
      <div className="board-actions">
        <h2>
          {revealing && allRevealed && !host ? (
            'Ведучий представляє категорії'
          ) : revealing ? (
            'Відкрито категорій ' + s.revealed + ' / ' + cats.length
          ) : s.complete ? (
            'Раунд завершено!'
          ) : chooser ? (
            'Оберіть запитання'
          ) : (
            <>
              Обирає <em>{nameOf(s, s.chooser)}</em>
            </>
          )}
        </h2>
        {revealing ? (
          host &&
          (allRevealed ? (
            <button className="primary" onClick={() => send('beginBoard')}>
              До запитань <ArrowRight />
            </button>
          ) : (
            <button className="primary" onClick={() => send('reveal')}>
              <Eye />
              Відкрити категорію
            </button>
          ))
        ) : (
          <Next {...props} />
        )}
      </div>
      {intro?.description && (
        <aside className="category-intro" aria-live="polite">
          <div>
            <strong>
              <Mic aria-hidden="true" />
              {intro.name}
            </strong>
            <p>{intro.description}</p>
          </div>
          <button aria-label="Сховати опис" onClick={() => showIntro(-1)}>
            <X />
          </button>
        </aside>
      )}
      <div className="board-scroll">
        <div
          className="board"
          ref={area}
          style={{
            gridTemplateColumns: 'repeat(' + cats.length + ',minmax(0,1fr))',
            gridTemplateRows: 'minmax(58px,max-content) repeat(' + rows + ', minmax(48px,1fr))',
            minWidth: cats.length * 116,
          }}
        >
          {cats.map((cat, c) => (
            <section key={c}>
              <h3 className={cat.name ? 'revealed' : ''}>
                {host && cat.description ? (
                  <button
                    className="category-title"
                    aria-label={'Опис категорії «' + cat.name + '»'}
                    aria-expanded={current === c}
                    onClick={() => showIntro(current === c ? -1 : c)}
                  >
                    <BookOpen aria-hidden="true" />
                    {cat.name}
                  </button>
                ) : (
                  cat.name || <LockKeyhole />
                )}
              </h3>
              {cat.tiles.map((tile, i) => (
                <button
                  key={i}
                  aria-label={cat.name + ' ' + tile.value}
                  className={
                    'tile ' +
                    (tile.used ? 'used' : !cat.name ? 'hidden' : '') +
                    (tile.value >= 10000 ? ' large-value' : '')
                  }
                  disabled={revealing || tile.used || (!host && !chooser)}
                  onClick={() => send('pick', { category: c, index: i })}
                >
                  {!tile.used && (
                    <>
                      {tile.value}
                      {tile.image && <Picture />}
                    </>
                  )}
                </button>
              ))}
            </section>
          ))}
        </div>
      </div>
    </>
  )
}

function Scores({ s }: { s: State }) {
  return (
    <div className="scores">
      {s.players.map((p) => (
        <div key={p.id} className={p.id === s.chooser ? 'score current' : 'score'}>
          <span>
            {p.id === s.chooser && <Crown />}
            {p.name}
            {p.id === s.me ? ' (Ви)' : ''}
          </span>
          <strong className={p.score < 0 ? 'negative' : ''}>{money(p.score)}</strong>
        </div>
      ))}
    </div>
  )
}

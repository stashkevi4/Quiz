import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  Bell,
  BellOff,
  CircleHelp,
  Hash,
  LogOut,
  Mic,
  UserRound,
  Volume2,
  VolumeX,
  X,
  Snowflake,
} from 'lucide-react'
import '@fontsource-variable/rubik'
import '@fontsource-variable/nunito'
import './style.css'
import './editor.css'
import './modes.css'
import { enter, message, post, type Ticket } from './model'
import { prepareBuzzer, stopBuzzer, unlockBuzzer } from './buzzer'
import { play } from './sound'
import { Room } from './Room'
const Editor = lazy(() => import('./Editor'))
const MusicEditor = lazy(() => import('./MusicEditor'))

function Wordmark() {
  return (
    <span className="wordmark">
      Stash<span>Quiz</span>
    </span>
  )
}

function Header({ inGame, music, host }: { inGame: boolean; music: boolean; host: boolean }) {
  const [muted, setMuted] = useState(localStorage.muted === 'yes')
  const [buzzMuted, setBuzzMuted] = useState(localStorage.buzzMuted === 'yes')
  const silent = muted || buzzMuted
  const buzzLabel = muted
    ? 'Спершу увімкніть звукові ефекти'
    : buzzMuted
      ? 'Увімкнути сигнали відповідей'
      : 'Вимкнути сигнали відповідей'
  const help = useRef<HTMLDialogElement>(null)
  const home = () => {
    if (!inGame || confirm('Вийти на головну? Ви зможете повернутися з цього браузера.'))
      location.hash = ''
  }
  return (
    <header>
      <button className="brand" onClick={home} aria-label="StashQuiz. На головну">
        <Wordmark />
      </button>
      <nav>
        {host && (
          <button
            className="glass buzz-toggle"
            title={buzzLabel}
            aria-label={buzzLabel}
            disabled={muted}
            onClick={() => {
              localStorage.buzzMuted = buzzMuted ? 'no' : 'yes'
              setBuzzMuted(!buzzMuted)
              if (buzzMuted) {
                unlockBuzzer()
                prepareBuzzer()
              } else stopBuzzer()
            }}
          >
            {silent ? <BellOff /> : <Bell />}
            <span>Сигнали</span>
          </button>
        )}
        <button
          className="glass icon"
          title="Звукові ефекти"
          aria-label={muted ? 'Увімкнути звукові ефекти' : 'Вимкнути звукові ефекти'}
          onClick={() => {
            localStorage.muted = muted ? 'no' : 'yes'
            setMuted(!muted)
            if (!muted) stopBuzzer()
            else {
              play(523, 784)
              if (host) prepareBuzzer()
            }
          }}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button className="glass" onClick={() => help.current?.showModal()}>
          <CircleHelp />
          Як грати
        </button>
        {inGame && (
          <button className="glass icon" aria-label="Вийти" onClick={home}>
            <LogOut />
          </button>
        )}
      </nav>
      <dialog
        className="card"
        ref={help}
        onClick={(e) => {
          if (e.target === help.current) help.current.close()
        }}
      >
        <div className="row between">
          <h2>Як грати</h2>
          <button className="icon soft" aria-label="Закрити" onClick={() => help.current?.close()}>
            <X />
          </button>
        </div>
        {host && (
          <p>
            Дзвіночок у верхній панелі вмикає або вимикає випадковий звук першого натискання
            «Відповісти». Його чує лише ведучий. Звук пісень не змінюється.
          </p>
        )}
        <h3 className="help-mode">Вгадай пісню за 1 секунду</h3>
        <ol>
          <li>
            Ведучий додає дві підказки та уривок для розкриття пісні. Кожен файл звучить повністю лише на
            пристрої ведучого. Гравці входять за кодом або QR-кодом.
          </li>
          <li>
            Коли почуєте уривок, тисніть «Відповісти». Перший гравець називає пісню вголос. Якщо сервер
            отримав кілька натискань в одну мілісекунду, переможця визначає жереб.
          </li>
          <li>
            За складний уривок можна отримати 2 бали. Коли ведучий відкриває легкий, залишається 1 бал,
            навіть якщо знову звучить складний. Помилка блокує кнопку до нової підказки або наступної
            пісні.
          </li>
          <li>
            «Ще уривок» передає прохання ведучому. Ведучий може відкрити легкий уривок у будь-який момент
            або розкрити пісню без балів.
          </li>
        </ol>
        {!music && (
          <>
            <h3 className="help-mode">Класична вікторина</h3>
            <ol>
              <li>
                <b>Зберіться разом.</b> Ведучий створює гру з готовими або власними запитаннями. Решта
                вводять код гри й своє ім’я або сканують QR-код.
              </li>
              <li>
                <b>Оберіть запитання.</b> Ведучий визначає першого гравця, відкриває категорії та зачитує
                описи. Коли поле стане активним, назвіть категорію й вартість уголос або натисніть на
                клітинку. Якщо відкрили не ту, ведучий може натиснути «Скасувати вибір».
              </li>
              <li>
                <b>Встигніть першими.</b> Ведучий читає запитання й натискає «Дозволити відповідати».
                Тисніть кнопку та відповідайте вголос, якщо випередили інших. Якщо натиснули випадково,
                ведучий може натиснути «Скасувати натискання» без зміни рахунку.
              </li>
              <li>
                <b>Набирайте бали.</b> Правильна відповідь додає вартість запитання та дає право вибору.
                За помилку ви втрачаєте цю суму, а решта можуть відповідати далі. Якщо ніхто не знає
                відповіді, ведучий натискає «Немає відповіді». Вибір залишається за попереднім гравцем.
              </li>
              <li>
                <b>Знайдіть сюрприз.</b> На полях гри заховано до трьох запитань-сюрпризів. Лише гравець,
                який обрав клітинку, визначає її вартість від $1 до максимуму поля й одразу відповідає
                вголос. Натискати «Відповісти» не потрібно. За помилку гравець втрачає ставку.
              </li>
              <li>
                <b>Ризикніть у фіналі.</b> Поставте від $1 до всієї суми. За нульового чи від’ємного
                рахунку ви отримаєте $1 і зможете поставити до $1 000. Відповідь надсилайте приватно.
                Ведучий перевірить її та відкриє результати.
              </li>
            </ol>
          </>
        )}
        <button className="primary wide" onClick={() => help.current?.close()}>
          Зрозуміло
        </button>
      </dialog>
    </header>
  )
}

function Modes() {
  const last = localStorage.resume
  const go = (route: string) => {
    play(494, 659)
    location.hash = route
  }
  return (
    <main className="modes">
      <h1>
        <Snowflake aria-hidden="true" />
        Оберіть гру
        <Snowflake aria-hidden="true" />
      </h1>
      <div className="mode-grid">
        <button className="mode-card" aria-label="Класична вікторина" onClick={() => go('create')}>
          <img className="poster" src="/holiday/gift.webp" alt="" />
          <span className="mode-name">
            Класична вікторина
            <ArrowRight />
          </span>
        </button>
        <button className="mode-card" aria-label="Вгадай пісню за 1 секунду" onClick={() => go('music')}>
          <img className="poster" src="/holiday/headphones.webp" alt="" />
          <span className="mode-name">
            Вгадай пісню
            <br /> за 1 секунду
            <ArrowRight />
          </span>
        </button>
      </div>
      <div className="mode-join">
        <button className="primary" onClick={() => go('join')}>
          <Hash />
          Приєднатися за кодом
        </button>
        {last && (
          <button className="glass" onClick={() => go(last)}>
            Повернутися до гри {last.split('/')[1]}
            <ArrowRight />
          </button>
        )}
      </div>
    </main>
  )
}

function Home({ initial }: { initial: string }) {
  const [code, setCode] = useState(initial)
  const last = localStorage.resume || ''
  const resume =
    code.length === 6 && localStorage.getItem('play/' + code)
      ? 'play/' + code
      : !code || last.endsWith('/' + code)
        ? last
        : ''
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function join(e: FormEvent) {
    e.preventDefault()
    if (code.length !== 6) return setError('Введіть 6 цифр коду гри')
    if (!name.trim()) return setError('Введіть своє ім’я')
    setBusy(true)
    play(440, 660)
    try {
      enter('play', await post<Ticket>('rooms/' + code + '/join', { name }))
    } catch (e) {
      setError(message(e))
      setBusy(false)
    }
  }
  return (
    <main className="home">
      <div className="hero">
        <img src="/game.svg" alt="" />
        <Wordmark />
      </div>
      <section className="join card">
        <h1>Увійти в гру</h1>
        {resume && (
          <button className="text resume" onClick={() => (location.hash = resume)}>
            Повернутися до гри {resume.split('/')[1]}
            <ArrowRight />
          </button>
        )}
        <form onSubmit={join}>
          <label>
            Код гри
            <span className="field">
              <Hash />
              <input
                inputMode="numeric"
                autoComplete="off"
                placeholder="Введіть код гри"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  setError('')
                }}
              />
            </span>
          </label>
          <label>
            Ім’я гравця
            <span className="field">
              <UserRound />
              <input
                autoComplete="nickname"
                maxLength={24}
                placeholder="Введіть своє ім’я"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setError('')
                }}
              />
            </span>
          </label>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <button className="primary wide" disabled={busy}>
            {busy ? 'Вхід…' : 'Приєднатися'}
            <ArrowRight />
          </button>
        </form>
        <div className="separator">або</div>
        <button
          className="secondary wide"
          onClick={() => {
            play(494, 659)
            location.hash = ''
          }}
        >
          <Mic />
          Обрати гру
        </button>
      </section>
    </main>
  )
}

function App() {
  const [route, setRoute] = useState(location.hash.slice(1))
  useEffect(() => {
    function change() {
      setRoute(location.hash.slice(1))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const [role, code] = route.split('/')
  const room = (role === 'host' || role === 'play') && /^\d{6}$/.test(code)
  const home = !room && !['create', 'christmas', 'music'].includes(route)
  const [musicRoom, setMusicRoom] = useState(false)
  return (
    <div className={'app ' + (home ? 'landing' : 'inside')}>
      <div className="sky" aria-hidden="true" />
      <Header
        host={room && role === 'host'}
        inGame={room}
        music={route === 'music' || (room && musicRoom)}
      />
      {room ? (
        <Room key={route} route={route} code={code} onMode={setMusicRoom} />
      ) : role === 'join' ? (
        <Home key={route} initial={role === 'join' && /^\d{6}$/.test(code) ? code : ''} />
      ) : home ? (
        <Modes />
      ) : (
        <Suspense fallback={<main className="stage">Завантаження…</main>}>
          {route === 'music' ? <MusicEditor /> : <Editor key={route} holiday={route === 'christmas'} />}
        </Suspense>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

import { useEffect, useState } from 'react'
import { ArrowRight, Check, Eye, EyeOff, Gift, LockKeyhole, Timer, X, Zap } from 'lucide-react'
import { money, nameOf, type RoomProps, type Question } from './model'

function Surprise({ s, send }: RoomProps) {
  const max = s.maximum!
  const [value, setValue] = useState('')
  const chooser = s.me === s.chooser
  return (
    <section className="clue stack">
      <div className="card stack surprise-card">
        <div className="present">
          <Gift />
        </div>
        <h2>Запитання-сюрприз!</h2>
        <strong>{s.topic}</strong>
        {chooser ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              send('price', { bet: Number(value) })
            }}
          >
            <p>
              Лише ви можете відповісти. Спочатку оберіть суму. Якщо помилитеся або не встигнете за 30
              секунд, ви її втратите.
            </p>
            <label>
              Вартість від $1 до {money(max)}
              <input
                type="number"
                min={1}
                max={max}
                step={1}
                required
                placeholder="Ваша сума"
                inputMode="numeric"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
            <div className="row center wrap">
              {[...new Set([1, Math.ceil(max / 2), max])].map((n) => (
                <button className="soft" type="button" key={n} onClick={() => setValue(String(n))}>
                  {money(n)}
                </button>
              ))}
            </div>
            <button className="primary wide" disabled={!value}>
              Відкрити запитання
              <ArrowRight />
            </button>
          </form>
        ) : (
          <>
            <p>
              <b>{nameOf(s, s.chooser)}</b> визначає вартість від $1 до {money(max)}. Тільки цей гравець
              зможе відповісти.
            </p>
            {s.me === 'host' && (
              <button
                className="text"
                onClick={() => {
                  if (confirm('Пропустити запитання, не відкриваючи його? Рахунок не зміниться.'))
                    send('skip')
                }}
              >
                Пропустити запитання
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

export function Next({ s, send }: RoomProps) {
  if (s.me !== 'host') return null
  const last = s.round === s.total
  return (
    <button
      className={s.complete ? 'primary' : 'glass slim'}
      onClick={() => {
        if (s.complete || confirm('Завершити раунд і пропустити решту запитань?'))
          send('next', { force: !s.complete })
      }}
    >
      {last ? 'До фіналу' : 'Наступний раунд'}
      <ArrowRight />
    </button>
  )
}

export function Prompt({ q }: { q: Question }) {
  const [intro, ...paragraphs] = q.text.split('\n\n')
  const verse = paragraphs.some((p) => p.includes('\n'))
  return (
    <div className={verse ? 'prompt verse' : 'prompt'}>
      {q.image && <img src={q.image} alt="Зображення до запитання" />}
      {verse && <p>{intro}</p>}
      <h2>{verse ? paragraphs.join('\n\n') : q.text}</h2>
    </div>
  )
}

export function Key({ answer }: { answer: string }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="key">
      <button className="glass slim" onClick={() => setShown(!shown)}>
        {shown ? <EyeOff /> : <Eye />}
        {shown ? 'Сховати відповідь' : 'Показати відповідь'}
      </button>
      {shown && <p>{answer}</p>}
    </div>
  )
}

function useRemaining(now: number, deadline: number) {
  const [remaining, setRemaining] = useState(deadline - now)
  useEffect(() => {
    if (!deadline || deadline <= now) {
      setRemaining(0)
      return
    }
    const start = performance.now()
    let handle = 0
    function tick() {
      const left = Math.max(0, deadline - now - (performance.now() - start))
      setRemaining(left)
      if (left > 0) handle = window.setTimeout(tick, 60)
    }
    tick()
    return () => clearTimeout(handle)
  }, [now, deadline])
  return Math.max(0, remaining)
}
const seconds = (ms: number) => (ms / 1000).toFixed(3).replace('.', ',') + ' с'

function Buzzer({ s, send }: RoomProps) {
  const left = useRemaining(s.now, s.deadline)
  const [sent, setSent] = useState(false)
  const first = s.buzzes?.[0]
  const mine = s.buzzes?.find((b) => b.id === s.me)
  const spectator = s.surprise && s.me !== s.chooser
  const eligible = !spectator && !s.attempted?.includes(s.me)
  const host = s.me === 'host'
  const reading = s.phase === 'reading'
  const locked = !eligible || reading || !!mine || !left || sent
  const buzz = () => {
    if (!locked) {
      setSent(true)
      send('buzz')
    }
  }
  return (
    <>
      {!first && (
        <div className="clock">
          <b>
            <Timer />
            {reading ? '00:30' : '00:' + String(Math.ceil(left / 1000)).padStart(2, '0')}
          </b>
          <div>
            <i style={{ width: (reading ? 100 : left / 300) + '%' }} />
          </div>
        </div>
      )}
      {first && (
        <div className="buzz-log" aria-live="polite">
          <h2>
            {first.id === s.me ? (
              s.surprise ? (
                'Відповідайте вголос'
              ) : (
                'Ви перші! Відповідайте вголос'
              )
            ) : (
              <>
                Відповідає <em>{nameOf(s, first.id)}</em>
              </>
            )}
          </h2>
          {s.buzzes!.slice(1).map((b) => (
            <span key={b.id} className={b.id === s.me ? 'mine' : ''}>
              {b.id === s.me ? 'Ви' : nameOf(s, b.id)} +{seconds(b.delay)}
            </span>
          ))}
        </div>
      )}
      {s.surprise && !first && (
        <p>
          {spectator ? (
            <>
              Відповідає лише <b>{nameOf(s, s.chooser)}</b>
            </>
          ) : (
            'Це ваше персональне запитання'
          )}
        </p>
      )}
      {s.attempted?.includes(s.me) && <p>Ви вже відповідали на це запитання</p>}
      {!host && eligible && !mine && (
        <div className="stack buzz-area">
          <button
            className="buzz"
            disabled={locked}
            onPointerDown={(e) => {
              if (e.button === 0) buzz()
            }}
            onClick={buzz}
          >
            {reading ? <LockKeyhole /> : <Zap fill="currentColor" />}
            {reading ? 'Чекайте старту' : first ? 'Перевірити час' : 'Відповісти'}
          </button>
          <p>
            {reading
              ? 'Кнопка стане активною після запуску таймера'
              : first
                ? 'Натисніть, щоб побачити різницю в часі'
                : s.surprise
                  ? 'Натисніть і відповідайте вголос'
                  : 'Перший гравець відповідає вголос'}
          </p>
        </div>
      )}
      {host &&
        (first ? (
          <div className="row center wrap">
            <button className="good" onClick={() => send('judge', { correct: true })}>
              <Check />
              Правильно +{money(s.question!.value!)}
            </button>
            <button className="bad" onClick={() => send('judge', { correct: false })}>
              <X />
              Неправильно −{money(s.question!.value!)}
            </button>
          </div>
        ) : (
          <div className="row center wrap">
            {reading && (
              <button className="primary" onClick={() => send('timer')}>
                <Timer />
                Запустити таймер
              </button>
            )}
            <button
              className="glass"
              onClick={() => {
                if (confirm('Завершити запитання без відповіді?')) send('skip')
              }}
            >
              Пропустити
            </button>
          </div>
        ))}
    </>
  )
}

export function Clue(props: RoomProps) {
  const { s, send } = props
  if (s.phase === 'pricing') return <Surprise {...props} />
  const host = s.me === 'host'
  const solution = s.phase === 'solution'
  const question = s.question!
  return (
    <div className="clue stack">
      {s.surprise && (
        <div className="surprise-label">
          <Gift />
          Запитання-сюрприз
        </div>
      )}
      <div className="topic">
        {s.topic} <em>{money(question.value!)}</em>
      </div>
      <Prompt q={question} />
      {solution ? (
        <div className="stack">
          <h3>
            {s.outcome === 'correct'
              ? nameOf(s, s.chooser) + ' +' + money(question.value!)
              : s.surprise && (s.outcome === 'timeout' || s.outcome === 'missed')
                ? (s.outcome === 'timeout' ? 'Час вийшов. ' : 'Помилка. ') +
                  nameOf(s, s.chooser) +
                  ' −' +
                  money(question.value!)
                : s.outcome === 'timeout'
                  ? 'Час вийшов'
                  : s.outcome === 'skipped'
                    ? 'Запитання пропущено'
                    : 'Ніхто не вгадав'}
          </h3>
          <h2 className="answer">{question.answer}</h2>
          {host &&
            (s.complete ? (
              <Next {...props} />
            ) : (
              <button className="primary" onClick={() => send('back')}>
                До поля
                <ArrowRight />
              </button>
            ))}
        </div>
      ) : (
        <>
          <Buzzer key={s.turn} {...props} />
          {host && <Key answer={question.answer} />}
        </>
      )}
    </div>
  )
}

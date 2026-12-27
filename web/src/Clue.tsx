import { useState } from 'react'
import { ArrowRight, Check, Eye, EyeOff, Gift, LockKeyhole, Undo2, X, Zap } from 'lucide-react'
import { money, nameOf, type RoomProps, type Question } from './model'
import { ClueImage } from './ClueImage'

function CancelPick({ send }: Pick<RoomProps, 'send'>) {
  return (
    <button
      className="glass slim"
      onClick={() => {
        if (
          confirm(
            'Повернути запитання на поле? Той самий гравець зможе обрати ще раз. Рахунок не зміниться.',
          )
        )
          send('cancelPick')
      }}
    >
      <Undo2 /> Скасувати вибір
    </button>
  )
}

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
              Оберіть суму й одразу відповідайте вголос. За правильну відповідь ви її отримаєте, за
              помилку — втратите.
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
              <>
                <CancelPick send={send} />
                <button
                  className="text"
                  onClick={() => {
                    if (confirm('Пропустити запитання, не відкриваючи його? Рахунок не зміниться.'))
                      send('skip')
                  }}
                >
                  Пропустити запитання
                </button>
              </>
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

function promptStyle(intro: string, body: string, image?: string) {
  if (body && intro === '★☆☆☆☆') return 'rating'
  if (!image && /^«.+»\.?$/u.test(body || intro)) return 'quote'
  if (!body) return ''
  if (/^\p{Extended_Pictographic}/u.test(body)) return 'rebus'
  if (image) return 'caption'
  if (!body.includes('\n')) return ''
  return body.split('\n').length >= 12 ? 'verse long-verse' : 'verse'
}

export function Prompt({ q, revealed }: { q: Question; revealed?: boolean }) {
  const blocks = q.text.split('\n\n')
  const options = blocks.at(-1)!
  if (blocks.length > 1 && /^А\. .+\nБ\. .+\nВ\. .+\nГ\. .+$/u.test(options)) {
    return (
      <div className={q.image ? 'prompt choices illustrated' : 'prompt choices'}>
        {q.image && <ClueImage src={q.image} revealed={revealed} answer={q.answer} />}
        <div className="choice-list">
          {blocks.slice(0, -2).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          <h2>{blocks.at(-2)}</h2>
          <ol>
            {options.split('\n').map((option) => (
              <li
                key={option}
                className={revealed && option === q.answer ? 'correct-choice' : undefined}
              >
                <em>{option.slice(0, 2)}</em> {option.slice(3)}
              </li>
            ))}
          </ol>
        </div>
      </div>
    )
  }
  const [intro, ...paragraphs] = blocks
  const body = paragraphs.join('\n\n')
  const style = promptStyle(intro, body, q.image)
  const hasIntro = style && body
  const hasHint =
    style === 'caption' && paragraphs.length === 2 && q.image?.startsWith('/pictures/greeting-')
  return (
    <div className={style ? 'prompt ' + style : 'prompt'}>
      {q.image && <ClueImage src={q.image} revealed={revealed} answer={q.answer} />}
      {hasIntro && <p>{intro}</p>}
      <h2>{hasHint ? paragraphs[0] : hasIntro ? body : q.text}</h2>
      {hasHint && <p className="year-hint">{paragraphs[1]}</p>}
    </div>
  )
}

export function Key({ answer, hint }: { answer: string; hint?: string }) {
  const [shown, setShown] = useState<'hint' | 'answer' | null>(null)
  return (
    <div className="key">
      <div className="row center wrap">
        {hint && (
          <button className="glass slim" onClick={() => setShown(shown === 'hint' ? null : 'hint')}>
            {shown === 'hint' ? 'Сховати підказку' : 'Показати підказку'}
          </button>
        )}
        <button className="glass slim" onClick={() => setShown(shown === 'answer' ? null : 'answer')}>
          {shown === 'answer' ? <EyeOff /> : <Eye />}
          {shown === 'answer' ? 'Сховати відповідь' : 'Показати відповідь'}
        </button>
      </div>
      {shown && <p>{shown === 'hint' ? hint : answer}</p>}
    </div>
  )
}

const seconds = (ms: number) => (ms / 1000).toFixed(3).replace('.', ',') + ' с'

function Buzzer({ s, send }: RoomProps) {
  const [sent, setSent] = useState(false)
  const responder = s.surprise ? s.chooser : s.buzzes?.[0]?.id
  const mine = s.buzzes?.find((b) => b.id === s.me)
  const eligible = !s.surprise && !s.attempted?.includes(s.me)
  const host = s.me === 'host'
  const reading = s.phase === 'reading'
  const locked = !eligible || reading || !!mine || sent
  const buzz = () => {
    if (!locked) {
      setSent(true)
      send('buzz')
    }
  }
  return (
    <>
      {responder && (
        <div className={s.surprise ? 'buzz-log buzz-area' : 'buzz-log'} aria-live="polite">
          <h2>
            {responder === s.me ? (
              s.surprise ? (
                'Відповідайте вголос'
              ) : (
                'Ви перші! Відповідайте вголос'
              )
            ) : (
              <>
                Відповідає <em>{nameOf(s, responder)}</em>
              </>
            )}
          </h2>
          {s.buzzes?.slice(1).map((b) => (
            <span key={b.id} className={b.id === s.me ? 'mine' : ''}>
              {b.id === s.me ? 'Ви' : nameOf(s, b.id)} +{seconds(b.delay)}
            </span>
          ))}
        </div>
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
            {reading ? 'Чекайте старту' : responder ? 'Перевірити час' : 'Відповісти'}
          </button>
          <p>
            {reading
              ? 'Ведучий ще читає запитання'
              : responder
                ? 'Натисніть, щоб побачити різницю в часі'
                : 'Перший гравець відповідає вголос'}
          </p>
        </div>
      )}
      {host && (
        <>
          {!responder && !reading && <p role="status">Очікуємо на відповідь…</p>}
          <div className="row center wrap">
            {responder ? (
              <>
                <button className="good" onClick={() => send('judge', { correct: true })}>
                  <Check />
                  Правильно +{money(s.question!.value!)}
                </button>
                <button className="bad" onClick={() => send('judge', { correct: false })}>
                  <X />
                  Неправильно −{money(s.question!.value!)}
                </button>
              </>
            ) : (
              reading && (
                <button className="primary" onClick={() => send('open')}>
                  <Zap fill="currentColor" />
                  Дозволити відповідати
                </button>
              )
            )}
            {responder && !s.surprise ? (
              <button className="glass slim" onClick={() => send('cancelBuzz', { player: responder })}>
                <Undo2 /> Скасувати натискання
              </button>
            ) : (
              <>
                <button
                  className="glass"
                  onClick={() => {
                    if (
                      confirm(
                        'Показати правильну відповідь і завершити запитання? Рахунок не зміниться.',
                      )
                    )
                      send('skip')
                  }}
                >
                  {reading || s.surprise ? 'Пропустити' : 'Немає відповіді'}
                </button>
                {!s.attempted?.length && <CancelPick send={send} />}
              </>
            )}
          </div>
        </>
      )}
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
      <Prompt q={question} revealed={solution} />
      {solution ? (
        <div className="stack">
          <h3>
            {s.outcome === 'correct'
              ? nameOf(s, s.chooser) + ' +' + money(question.value!)
              : s.surprise && s.outcome === 'missed'
                ? 'Помилка. ' + nameOf(s, s.chooser) + ' −' + money(question.value!)
                : s.outcome === 'skipped'
                  ? 'Запитання пропущено'
                  : s.outcome === 'unanswered'
                    ? 'Запитання без відповіді'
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
          {host && <Key answer={question.answer} hint={question.hint} />}
        </>
      )}
    </div>
  )
}

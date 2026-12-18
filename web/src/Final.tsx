import { useState } from 'react'
import {
  ArrowRight,
  Check,
  Crown,
  LockKeyhole,
  RotateCcw,
  SendHorizontal,
  Trophy,
  X,
} from 'lucide-react'
import { money, type Player, type RoomProps } from './model'
import { Key, Prompt } from './Clue'

function Submission({ s, send }: RoomProps) {
  const p = s.players.find((p) => p.id === s.me)!
  const limit = p.reset ? 1000 : p.score
  const [bet, setBet] = useState('')
  const [answer, setAnswer] = useState('')
  if (s.phase === 'betting' && !p.hasBet)
    return (
      <form
        className="card final-form stack"
        onSubmit={(e) => {
          e.preventDefault()
          send('bet', { bet: Number(bet) })
        }}
      >
        <h2>Зробіть ставку</h2>
        {p.reset && <p>Ваш рахунок оновлено до $1. Можна поставити до $1 000.</p>}
        <label>
          Ставка від $1 до {money(limit)}
          <input
            type="number"
            inputMode="numeric"
            placeholder="Сума ставки"
            value={bet}
            min={1}
            max={limit}
            required
            onChange={(e) => setBet(e.target.value)}
          />
        </label>
        <button type="button" className="text" onClick={() => setBet(String(limit))}>
          Поставити максимум
        </button>
        <button className="primary wide">
          <LockKeyhole />
          Підтвердити ставку
        </button>
      </form>
    )
  if (s.phase === 'writing' && !p.hasAnswer)
    return (
      <form
        className="card final-form stack"
        onSubmit={(e) => {
          e.preventDefault()
          send('write', { answer })
        }}
      >
        <label>
          Ваша відповідь
          <textarea
            maxLength={500}
            required
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Напишіть відповідь"
          />
        </label>
        <button className="primary wide" disabled={!answer.trim()}>
          Надіслати
          <SendHorizontal />
        </button>
        <small>Відповідь побачить лише ведучий до оголошення результатів.</small>
      </form>
    )
  return (
    <div className="stack">
      <h3>Ваша ставка {money(p.bet!)}</h3>
      {p.hasAnswer && <p>{p.response}</p>}
      <h3>
        {s.phase === 'grading'
          ? 'Ведучий перевіряє відповіді…'
          : s.phase === 'betting'
            ? 'Очікуємо на запитання…'
            : 'Відповідь надіслано!'}
      </h3>
    </div>
  )
}

function Grade({ s, send }: RoomProps) {
  return (
    <div className="card stack review">
      <h3>Правильна відповідь</h3>
      <h2>{s.question!.answer}</h2>
      {s.players.map((p) => (
        <div key={p.id} className="row between grade">
          <div>
            <b>
              {p.name} · {money(p.bet!)}
            </b>
            <p>{p.response || 'Немає відповіді'}</p>
          </div>
          <div className="row">
            <button
              className="icon good"
              aria-label={'Правильно ' + p.name}
              aria-pressed={p.correct === true}
              disabled={!p.response}
              onClick={() => send('grade', { player: p.id, correct: true })}
            >
              <Check />
            </button>
            <button
              className="icon bad"
              aria-label={'Неправильно ' + p.name}
              aria-pressed={p.correct === false}
              disabled={!p.response}
              onClick={() => send('grade', { player: p.id, correct: false })}
            >
              <X />
            </button>
          </div>
        </div>
      ))}
      <button
        className="primary wide"
        disabled={!s.players.every((p) => p.correct !== undefined)}
        onClick={() => send('results')}
      >
        <Trophy />
        Відкрити результати
      </button>
    </div>
  )
}

function Ranking({ s, send }: RoomProps) {
  const list = [...s.players].sort((a, b) => b.score - a.score)
  const winners = list.filter((p) => p.score === list[0].score)
  const position = (p: Player) => list.findIndex((item) => item.score === p.score) + 1
  return (
    <section className="stack ranking">
      <Trophy className="trophy" />
      <h1>
        {winners.length > 1 ? 'Переможці' : 'Перемога'} —{' '}
        <em>{winners.map((p) => p.name).join(', ')}!</em>
      </h1>
      <div className="card stack review">
        <h3>Результати гри</h3>
        <p>
          Правильна відповідь — <b>{s.question!.answer}</b>
        </p>
        {list.map((p) => (
          <div key={p.id} className="row grade">
            <div className="rank">{position(p) === 1 ? <Crown /> : position(p)}</div>
            <div className="grow">
              <b>{p.name}</b>
              <p>{p.response || 'Немає відповіді'}</p>
            </div>
            <div className="amount">
              <strong>{money(p.score)}</strong>
              <p className={p.correct ? 'plus' : 'minus'}>
                {p.correct ? '+' : '−'}
                {money(p.bet!)}
              </p>
            </div>
          </div>
        ))}
        {s.me === 'host' && (
          <button className="primary wide" onClick={() => send('again')}>
            <RotateCcw />
            Зіграти ще раз
          </button>
        )}
        <button className="text" onClick={() => (location.hash = '')}>
          На головну
        </button>
      </div>
    </section>
  )
}

export function Final(props: RoomProps) {
  const { s, send } = props
  const host = s.me === 'host',
    betting = s.phase === 'betting'
  const ready = (p: Player) => (betting ? p.hasBet : p.hasAnswer)
  const count = s.players.filter(ready).length
  const all = count === s.players.length
  function proceed() {
    if (
      !all &&
      !confirm(
        betting
          ? 'Ще не всі зробили ставку. Призначити решті ставку $1?'
          : 'Ще не всі відповіли. Зарахувати відсутні відповіді як помилкові?',
      )
    )
      return
    send(betting ? 'question' : 'close', { force: !all })
  }
  if (s.phase === 'finished') return <Ranking {...props} />
  return (
    <section className="clue final stack">
      <div className="topic">
        Тема фіналу · <em>{s.topic}</em>
      </div>
      {s.question && <Prompt q={s.question} />}
      {!host ? (
        <Submission {...props} />
      ) : s.phase === 'grading' ? (
        <Grade {...props} />
      ) : (
        <>
          <h2>
            {betting ? 'Приймаємо ставки' : 'Приймаємо відповіді'} · {count} / {s.players.length}
          </h2>
          <div className="row wrap center">
            {s.players.map((p) => (
              <span className={'ready ' + (ready(p) ? 'done' : '')} key={p.id}>
                {ready(p) && <Check />}
                {p.name} · {money(p.score)}
              </span>
            ))}
          </div>
          {betting && (
            <p>Гравці з нульовим або від’ємним рахунком отримали $1 і можуть поставити до $1 000.</p>
          )}
          <button className="primary" onClick={proceed}>
            {betting ? 'Показати запитання' : 'Завершити прийом відповідей'}
            <ArrowRight />
          </button>
          {s.question && <Key answer={s.question.answer} />}
        </>
      )}
    </section>
  )
}

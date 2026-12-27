import { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Crown,
  FilePlus2,
  Images,
  PencilLine,
  Plus,
  RotateCcw,
  TreePine,
  Trash2,
  X,
} from 'lucide-react'
import {
  enter,
  post,
  message,
  money,
  type Question,
  type Category,
  type Ticket,
  type Quiz,
} from './model'
import { sample } from './sample'
import { christmas } from './christmas'
import { quizDraftVersion, updateQuizDraft } from './draft'
import { ClueImage } from './ClueImage'
import { play } from './sound'

const blankQuestion = (value?: number): Question => ({ value, text: '', answer: '' })
const blankCategory = (step = 200): Category => ({ name: '', questions: [blankQuestion(step)] })
const blank = (): Quiz => ({
  rounds: [[blankCategory()], [blankCategory()], [blankCategory()]],
  topic: '',
  final: blankQuestion(),
})
// Drafts keep base values. Changing a previous round updates every later
// preview without compounding the offset on each save.
function offset(quiz: Quiz, round: number) {
  if (quiz.theme === 'christmas') return 0
  return quiz.rounds
    .slice(0, round)
    .reduce((sum, cats) => sum + Math.max(...cats.flatMap((c) => c.questions.map((q) => q.value!))), 0)
}

function EditCategory({
  initial,
  base,
  step,
  final,
  save,
  close,
  remove,
}: {
  initial: Category
  base: number
  step: number
  final: boolean
  save: (c: Category) => void
  close: () => void
  remove?(): void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [cat, setCat] = useState(initial)
  const [idx, setIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  const q = cat.questions[idx]
  function patch(fields: Partial<Question>) {
    setCat((c) => ({
      ...c,
      questions: c.questions.map((item, i) => (i === idx ? { ...item, ...fields } : item)),
    }))
  }
  async function upload(file: File) {
    setError('')
    setBusy(true)
    try {
      if (file.size > 5 * 1024 * 1024) throw Error('Максимальний розмір файлу — 5 МБ')
      patch(await post<{ image: string }>('images', file))
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  function submit() {
    const values = cat.questions.map((q) => q.value)
    if (!cat.name.trim()) return setError('Додайте назву')
    if (
      !final &&
      (new Set(values).size !== values.length ||
        values.some((v) => !v || !Number.isInteger(v) || v > 100000 || v < 1))
    )
      return setError(
        'Укажіть різну вартість від ' + (base + 1) + ' до ' + (base + 100000) + ' для кожного запитання',
      )
    const missing = cat.questions.findIndex((q) => !q.text.trim() || !q.answer.trim())
    if (missing !== -1) {
      setIdx(missing)
      return setError('Введіть запитання та відповідь')
    }
    save({
      ...cat,
      description: cat.description?.trim(),
      questions: [...cat.questions].sort((a, b) => a.value! - b.value!),
    })
  }
  return (
    <dialog className="card edit-dialog" ref={ref} onCancel={close}>
      <div className="row between">
        <h2>{final ? 'Фінал' : 'Категорія'}</h2>
        <button className="icon soft" aria-label="Закрити" onClick={close}>
          <X />
        </button>
      </div>
      <label>
        {final ? 'Тема фіналу' : 'Назва категорії'}
        <input
          value={cat.name}
          maxLength={60}
          placeholder="Введіть назву"
          onChange={(e) => setCat({ ...cat, name: e.target.value })}
        />
      </label>
      {!final && (
        <label>
          Опис для ведучого
          <textarea
            value={cat.description ?? ''}
            maxLength={320}
            rows={3}
            placeholder="Що зачитати під час відкриття категорії (необов’язково)"
            onChange={(e) => setCat({ ...cat, description: e.target.value })}
          />
        </label>
      )}
      {!final && (
        <div className="row tabs">
          {cat.questions.map((item, i) => (
            <button
              key={i}
              disabled={busy}
              className={idx === i ? 'selected' : ''}
              onClick={() => {
                setIdx(i)
                setError('')
              }}
            >
              {item.value ? item.value + base : '?'}
            </button>
          ))}
          {cat.questions.length < 8 && (
            <button
              disabled={busy}
              aria-label="Додати запитання"
              onClick={() => {
                const value = Math.max(...cat.questions.map((q) => q.value || 0)) + step
                setCat({ ...cat, questions: [...cat.questions, blankQuestion(value)] })
                setIdx(cat.questions.length)
              }}
            >
              <Plus />
            </button>
          )}
        </div>
      )}
      {!final && (
        <div className="row between">
          <label className="row value">
            Вартість
            <input
              type="number"
              min={base + 1}
              max={base + 100000}
              value={q.value === undefined ? '' : q.value + base}
              onChange={(e) =>
                patch({ value: e.target.value ? Number(e.target.value) - base : undefined })
              }
            />
          </label>
          {cat.questions.length > 1 && (
            <button
              className="danger"
              disabled={busy}
              onClick={() => {
                setCat({ ...cat, questions: cat.questions.filter((_, i) => i !== idx) })
                setIdx(Math.max(0, idx - 1))
              }}
            >
              <Trash2 />
              Видалити запитання
            </button>
          )}
        </div>
      )}
      {!final && (
        <small className="muted">
          Складніші запитання оцінюйте вище. Після збереження вони розташуються за зростанням вартості.
          {base > 0 && ' Мінімум цього раунду — $' + (base + 1) + '.'}
        </small>
      )}
      <label>
        Запитання
        <textarea
          value={q.text}
          maxLength={1000}
          rows={Math.min(11, Math.max(3, q.text.split('\n').length + 1))}
          placeholder="Текст запитання"
          onChange={(e) => patch({ text: e.target.value })}
        />
      </label>
      <label>
        Правильна відповідь
        <input
          maxLength={500}
          value={q.answer}
          placeholder="Відповідь для ведучого"
          onChange={(e) => patch({ answer: e.target.value })}
        />
      </label>
      {q.hint !== undefined && (
        <label>
          Підказка для ведучого
          <input maxLength={320} value={q.hint} onChange={(e) => patch({ hint: e.target.value })} />
        </label>
      )}
      <div className="row media">
        {q.image && (
          <>
            <ClueImage src={q.image} />
            <button
              className="danger"
              disabled={busy}
              aria-label="Видалити зображення"
              onClick={() => patch({ image: '' })}
            >
              <X />
            </button>
          </>
        )}
        <label className="upload">
          <Images />
          {busy ? 'Завантаження…' : q.image ? 'Замінити' : 'Зображення або GIF'}
          <input
            type="file"
            disabled={busy}
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={(e) => {
              if (e.target.files?.[0]) void upload(e.target.files[0])
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <div className="row between actions">
        {remove && (
          <button
            className="danger"
            onClick={() => {
              if (confirm('Видалити категорію з усіма запитаннями?')) remove()
            }}
          >
            <Trash2 />
            Видалити категорію
          </button>
        )}
        <button className="primary" disabled={busy} onClick={submit}>
          Зберегти
        </button>
      </div>
    </dialog>
  )
}

export default function Editor({ holiday }: { holiday: boolean }) {
  const draftKey = holiday ? 'christmasDraft' : 'quizDraft'
  const template = holiday ? christmas : sample
  const [{ quiz, count }, setDraft] = useState<{ quiz: Quiz; count: number }>(() => {
    if (!localStorage[draftKey]) return { quiz: template, count: holiday ? template.rounds.length : 1 }
    const draft: { quiz: Quiz; count: number; version?: number } = JSON.parse(localStorage[draftKey])
    updateQuizDraft(draft.quiz, template, draft.version)
    if (holiday) draft.count = draft.quiz.rounds.length
    return draft
  })
  const [round, setRound] = useState(0)
  const [edit, setEdit] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cats = quiz.rounds[round]
  const base = offset(quiz, round)
  const step = holiday ? template.rounds[round][0].questions[0].value! : 200
  useEffect(() => {
    localStorage[draftKey] = JSON.stringify({ quiz, count, version: quizDraftVersion })
    setError('')
  }, [quiz, count, draftKey])
  function reset(q: Quiz) {
    if (!confirm('Замінити поточну чернетку? Зміни буде втрачено.')) return
    setRound(0)
    setDraft({ quiz: q, count })
  }
  async function create() {
    setBusy(true)
    play(523, 659, 784)
    try {
      enter('host', await post<Ticket>('rooms', { ...quiz, rounds: quiz.rounds.slice(0, count) }))
    } catch (e) {
      setError(message(e))
      setBusy(false)
    }
  }
  function changeCats(list: Category[]) {
    setDraft({ count, quiz: { ...quiz, rounds: quiz.rounds.map((v, i) => (i === round ? list : v)) } })
    setEdit(null)
  }
  return (
    <main className={'editor card' + (holiday ? ' christmas' : '')}>
      <div className="row between wrap">
        <div className="row">
          <button
            className="icon soft"
            aria-label="Назад"
            onClick={() => (location.hash = holiday ? 'create' : '')}
          >
            <ArrowLeft />
          </button>
          <h1>{holiday ? 'Різдвяна гра' : 'Нова гра'}</h1>
        </div>
        <div className="row wrap">
          {!holiday && (
            <button className="text" onClick={() => reset(blank())}>
              <FilePlus2 />З нуля
            </button>
          )}
          <button className="text" onClick={() => reset(template)}>
            <RotateCcw />
            {holiday ? 'Відновити запитання' : 'Відновити приклад'}
          </button>
        </div>
      </div>
      {holiday ? (
        <div className="holiday-banner">
          <TreePine />
          <span>
            <strong>Три раунди й фінал</strong>
            <small>На кожному полі заховано один сюрприз. Зміни зберігаються окремо.</small>
          </span>
        </div>
      ) : (
        <button className="holiday-banner" onClick={() => (location.hash = 'christmas')}>
          <TreePine />
          <span>
            <strong>Різдвяна гра</strong>
            <small>Три святкові поля й фінал про історію реклами</small>
          </span>
          <ChevronRight />
        </button>
      )}
      {!holiday && (
        <div className="row between wrap round-select">
          <h3>Кількість раундів</h3>
          <div className="row tabs">
            {[1, 2, 3].map((i) => (
              <button
                key={i}
                className={count === i ? 'selected' : ''}
                onClick={() => {
                  setDraft({ quiz, count: i })
                  setRound(Math.min(i - 1, round))
                }}
              >
                {i}
              </button>
            ))}
            <span>+ фінал</span>
          </div>
        </div>
      )}
      <div className="row round-tabs">
        {quiz.rounds.slice(0, count).map((_, i) => (
          <button key={i} className={round === i ? 'active' : ''} onClick={() => setRound(i)}>
            Раунд {i + 1}
          </button>
        ))}
      </div>
      {count > 1 && (
        <p className="muted">
          {holiday
            ? `Стандартна вартість запитань у цьому раунді — від ${money(step)} до ${money(step * 5)}.`
            : round === 0
              ? 'Кожне наступне поле стартує вище максимуму попереднього.'
              : 'До вартості кожного запитання додано максимум попереднього поля — $' + base + '.'}
        </p>
      )}
      <div className="categories">
        {cats.map((c, i) => (
          <button key={i} onClick={() => setEdit(i)}>
            <span>
              <strong>{c.name || 'Нова категорія'}</strong>
              <small>{c.questions.map((item) => base + item.value!).join(' · ')}</small>
            </span>
            <PencilLine />
          </button>
        ))}
        {cats.length < 8 && (
          <button className="add" onClick={() => setEdit(cats.length)}>
            <Plus />
            Додати категорію
          </button>
        )}
      </div>
      <button className="final-link" onClick={() => setEdit(-1)}>
        <Crown />
        <span>Фінал</span>
        <strong>{quiz.topic || 'Додайте тему'}</strong>
        <ChevronRight />
      </button>
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      <button className="primary wide" disabled={busy} onClick={create}>
        Створити кімнату
        <ArrowRight />
      </button>
      {edit !== null && (
        <EditCategory
          base={edit === -1 ? 0 : base}
          step={step}
          initial={
            edit === -1
              ? { name: quiz.topic, questions: [quiz.final] }
              : cats[edit] || blankCategory(step)
          }
          final={edit === -1}
          close={() => setEdit(null)}
          remove={
            cats.length > 1 && cats[edit]
              ? () => changeCats(cats.filter((_, i) => i !== edit))
              : undefined
          }
          save={(c) => {
            if (edit === -1) {
              setDraft({ count, quiz: { ...quiz, topic: c.name, final: c.questions[0] } })
              setEdit(null)
            } else {
              const list = [...cats]
              list[edit] = c
              changeCats(list)
            }
          }}
        />
      )}
    </main>
  )
}

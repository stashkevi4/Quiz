import type { Question, Quiz } from './model'
import { holidayFood, karaoke } from './christmas'
import { boardGameReviews, fairyTales, newYearStep, threads } from './newYear'

export const quizDraftVersion = 5

// Match old built-in text, answer and any image without shipping retired questions in the editor.
// The song column includes previous single-line clues and shorter verses.
const previousClues: Record<string, Record<number, string[]>> = {
  'Новорічний треш': {
    200: ['5df3528b'],
    400: ['a0e9d759'],
    600: ['e87acf7c', '874c4d57'],
    800: ['83a8c083', '36869912'],
    1000: ['b2cd7f62', '5763fbaa'],
  },
  'Кіно, яке ми всі бачили': {
    200: ['50b3022f'],
    400: ['c1fd51eb'],
    600: ['7ba5db46', 'e515dd82'],
    800: ['7afe0d87', '3f32609b'],
    1000: ['7290d5d3', '8cbe1bb4'],
  },
  'Абсурдна ерудиція': {
    200: ['901acd75'],
    400: ['9066f436'],
    600: ['15f859ac', '3070ae26'],
    800: ['3b49d27f', '0b709a86'],
    1000: ['ccf66cf7', 'fb8314df'],
  },
  [karaoke]: {
    200: ['94b6b374'],
    400: ['2f6bde4c'],
    600: ['2f9ae20f', '0f11274d', 'd959fb8a'],
    800: ['bc035c97', '51fa7713'],
    1000: ['0dca8c0a', 'bcc291d1', '53ba7fba'],
  },
  'Кіно з AliExpress': {
    200: ['e527846c'],
    400: ['72dc806b'],
    600: ['c518db55', '3e6ae1be'],
    800: ['25f1f178', '1a08f6de', '28781d4c'],
    1000: ['3d75a978', 'fdb7c26b'],
  },
  [holidayFood]: {
    200: ['83ab6008'],
    400: ['ba4e5709', 'b94e30b4'],
    600: ['2923bc9f', '689bf375', '536a9d29'],
    800: ['3df90b74', '03df3780', 'c68385fa', '126ae29c'],
    1000: ['d81c02ff', '3002af14', '253b9a55'],
  },
  'Кіногерої в емодзі': {
    300: ['56f30f58'],
    600: ['d907bfc1'],
    900: ['c2ef604d'],
    1500: ['d321f19b'],
  },
  'З яким роком вітали?': {
    300: ['34f66cc6'],
    600: ['1094a12e'],
    900: ['6392e9bf'],
    1200: ['452e2dc3'],
    1500: ['9c7847f2'],
  },
  [boardGameReviews]: {
    300: ['4754570f'],
    600: ['2ef8952d', 'cb7f07bd'],
    900: ['2313810c', '3ba83485'],
    1200: ['54809e96'],
    1500: ['2eacc7d5'],
  },
  [fairyTales]: {
    300: ['dc90f00a'],
    600: ['ea5eb329'],
    900: ['648163bc'],
    1200: ['ff00b920'],
    1500: ['b7b2706f'],
  },
  [threads]: { 900: ['d3ac7acc'], 1200: ['b9061be4'] },
  'Пісня за постером': {
    300: ['7bd7a53c'],
    600: ['4abdea31'],
    900: ['f2860330'],
    1200: ['181abaa0'],
    1500: ['1a64c34e'],
  },
  'Де так святкують?': {
    300: ['4d181423'],
    600: ['62aaf6fe'],
    900: ['9839649b'],
    1200: ['caa58752'],
    1500: ['6f81e198'],
  },
  'Задачки Таємного Санти': {
    300: ['54c19acd'],
    600: ['cf9e7d03'],
    900: ['5c8569bf'],
    1200: ['1afa3f2e'],
    1500: ['e8d5882c'],
  },
}

const renamedCategories: Record<string, string> = {
  'Новорічні пісні (прямий переклад)': karaoke,
  'Кіно, яке ми всі бачили': 'Хо-хо-холівуд',
  'Абсурдна ерудиція': 'Нащо мені ця інформація?',
  'Свята на смак': holidayFood,
  'Настілки на одну зірку': boardGameReviews,
  'Колядки в робочому чаті': fairyTales,
  'Де так святкують?': threads,
  'Задачки Таємного Санти': 'Пісня за постером',
}

// Match only previous built-in introductions, including those from before a category rename.
const previousIntros: Record<string, string[]> = {
  'Новорічний треш': ['b8bfc4fe', 'eff10262'],
  'Хо-хо-холівуд': ['bf7c2d4e', '868c114e'],
  'Нащо мені ця інформація?': ['22788b60', 'b16b6348'],
  [karaoke]: ['9c8d6404'],
  'Кіно з AliExpress': ['477b213c', '70b8c514'],
  [holidayFood]: ['30e6c1ca', '2c2ac7c2'],
  'Кіногерої в емодзі': ['7157ee23', 'b5391ccb'],
  'З яким роком вітали?': ['c58ca674', 'a6c1c5e7'],
  [boardGameReviews]: ['fa669683'],
  [fairyTales]: ['cb85d4dc', 'ebb5f942'],
  [threads]: ['2e1242be', '2013bcd4'],
  'Пісня за постером': ['d67139bb', '855b4d8c'],
  Тварини: ['5c6cd03c'],
  'Навколо світу': ['e4f7ec92'],
  'У космосі': ['7de38dd9'],
  'Смачна тема': ['06fdd656'],
  Україна: ['46f48a1d'],
  'Швидка логіка': ['2d81f27f'],
  Музика: ['a3852187'],
  Кольори: ['227c6ea1'],
  Спорт: ['de5dddc6'],
  Наука: ['ebcc5d9a'],
  Література: ['9331a658'],
  Цифри: ['6a8427f2'],
  Міста: ['014dffbb'],
  Рослини: ['ac77636d'],
  Технології: ['1e857d2e'],
  Мистецтво: ['cdb1fc01'],
  Погода: ['13d41de5'],
  'Українська мова': ['5b975ac9'],
}

function fingerprint(source: string) {
  let hash = 2166136261 // FNV-1a over UTF-16 code units
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

// Only swap a matching pair. Preserve any edits to the prompts and answers.
function swapClues(questions: Question[], a: number, imageA: string, b: number, imageB: string) {
  const first = questions.find((q) => q.value === a && q.image === imageA)
  const second = questions.find((q) => q.value === b && q.image === imageB)
  if (!first || !second) return
  first.value = b
  second.value = a
  questions.sort((left, right) => left.value! - right.value!)
}

export function updateQuizDraft(quiz: Quiz, template: Quiz, version = 0) {
  const holiday = template.theme === 'christmas'
  if (
    holiday &&
    !quiz.final.image &&
    fingerprint(quiz.final.text + '\0' + quiz.final.answer) === '1b1f53bd'
  ) {
    quiz.final = template.final
    if (quiz.topic === 'Різдво у світі Гаррі Поттера') quiz.topic = template.topic
  }
  // Existing holiday drafts have either just the opening board or the opening and closing boards.
  const movedBoard = holiday && quiz.rounds.length === 2 ? quiz.rounds[1] : undefined
  if (holiday && quiz.rounds.length === 1) quiz.rounds.push(...template.rounds.slice(1))
  if (movedBoard) quiz.rounds.splice(1, 0, template.rounds[1])
  // The former one-question bonus is now part of the five Threads clues.
  if (holiday && version < 2) {
    const round = quiz.rounds[2]
    const bonus = round.findIndex((c) => {
      if (c.name !== 'Бренди у Threads' || c.questions.length !== 1) return false
      const q = c.questions[0]
      return (
        q.value === 300 &&
        !q.image &&
        fingerprint(q.text + '\0' + q.answer) === '7ca302d7' &&
        fingerprint(c.description ?? '') === 'c3ba4ebb'
      )
    })
    const replacement = template.rounds[2].find((c) => c.name === threads)
    if (bonus >= 0 && replacement) {
      if (round.some((c) => c.name === threads || c.name === 'Де так святкують?')) round.splice(bonus, 1)
      else round[bonus] = replacement
    }
  }
  for (const [index, round] of quiz.rounds.entries()) {
    for (const column of round) {
      if (column.name === 'Де так святкують?' && round.some((c) => c.name === threads)) continue
      const name = holiday ? (renamedCategories[column.name] ?? column.name) : column.name
      const stock = template.rounds[index]?.find((c) => c.name === name)
      if (!stock) continue

      // Missing fields predate introductions. Keep an intentionally cleared description empty.
      if (
        column.description === undefined ||
        previousIntros[name]?.includes(fingerprint(column.description))
      ) {
        column.description = stock.description
      }
      if (!holiday) continue
      if (version < 3 && column.name === threads) {
        swapClues(column.questions, 300, '/pictures/thread-a.png', 900, '/pictures/thread-c.png')
      }
      if (version < 4 && column.name === 'Пісня за постером') {
        swapClues(column.questions, 900, '/pictures/lyrics-c.jpg', 1500, '/pictures/lyrics-e.jpg')
      }
      const old = previousClues[column.name] ?? previousClues[name]
      // These categories keep their theme even when the host has edited every clue.
      if (name === karaoke || name === holidayFood || name === boardGameReviews) column.name = name
      if (!old) continue
      for (const q of column.questions) {
        if (!q.value || !old[q.value]) continue
        const source = q.text + '\0' + q.answer + (q.image ? '\0' + q.image : '')
        if (!old[q.value].includes(fingerprint(source))) continue
        const current =
          round === movedBoard
            ? stock.questions[q.value / 300 - 1]
            : stock.questions.find((item) => item.value === q.value)
        if (current) {
          Object.assign(q, current, { value: q.value })
          column.name = stock.name
        }
      }
    }
  }
  // Historical swaps and fingerprints use the old prices. Reprice only the
  // standard scale afterwards, leaving any custom pricing in a category intact.
  for (const { questions } of movedBoard ?? []) {
    if (questions.every((q, i) => q.value === (i + 1) * 300)) {
      questions.forEach((q, i) => (q.value = (i + 1) * newYearStep))
    }
  }
}

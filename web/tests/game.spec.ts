import { test, expect, type Page } from '@playwright/test'

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const capture = async (p: Page, name: string) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({
    path: test.info().outputPath(name + '.png'),
    fullPage: true,
    animations: 'disabled',
  })
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}
// Only the answer sound bank uses start(when, offset, duration).
async function trackBuzzes(page: Page) {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    const offsets: number[] = []
    Object.assign(window, { offsets })
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (args[2] !== undefined) offsets.push(args[1] ?? 0)
      return start.apply(this, args)
    }
  })
}
const buzzes = (page: Page) =>
  page.evaluate(() => (window as Window & typeof globalThis & { offsets: number[] }).offsets)

async function enter(p: Page, code: string, name: string) {
  await p.goto('/#join/' + code)
  await expect(p.getByPlaceholder('Введіть код гри')).toHaveValue(code)
  await p.getByPlaceholder('Введіть своє ім’я').fill(name)
  await btn(p, 'Приєднатися').click()
  await expect(p.getByText('Ви у грі!')).toBeVisible()
}

test('StashQuiz branding and game selection on desktop and mobile', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('StashQuiz — Гра для компанії')
  await expect(page.locator('.brand')).toHaveText('StashQuiz')
  for (const [width, height] of [
    [390, 844],
    [1366, 800],
  ]) {
    await page.setViewportSize({ width, height })
    for (const poster of await page.locator('.mode-card img').all()) {
      await expect
        .poll(() => poster.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0)
    }
    await expect(btn(page, 'Приєднатися за кодом')).toBeInViewport({ ratio: 1 })
    await capture(page, 'modes-' + width)
    await btn(page, 'Приєднатися за кодом').click()
    await expect(page.locator('.hero .wordmark')).toHaveText('StashQuiz')
    await capture(page, 'join-' + width)
    await btn(page, 'StashQuiz. На головну').click()
    await expect(page.locator('.mode-card')).toHaveCount(2)
  }
})

test('A host and two players play through the final', async ({ page: host, browser, baseURL }) => {
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL }
  const a = await browser.newPage(phone),
    b = await browser.newPage(phone)
  const errors: string[] = []
  for (const page of [host, a, b]) page.on('pageerror', (err) => errors.push(err.message))
  await host.setViewportSize({ width: 1366, height: 800 })
  for (const p of [host, a, b]) await trackBuzzes(p)
  await host.goto('/')
  await capture(host, 'home')
  await btn(host, 'Класична вікторина').click()
  await host.locator('.editor').waitFor()
  await capture(host, 'editor')
  await btn(host, 'Створити кімнату').click()
  const code = await host.locator('.invite strong').innerText()
  await enter(a, code, 'Оля')
  await enter(b, code, 'Іван')
  await btn(host, 'Оля').click()
  await btn(host, 'Оля').click()
  await expect(btn(host, 'Почати раунд')).toBeDisabled()
  await btn(host, 'Оля').click()
  await capture(host, 'lobby')
  await btn(host, 'Почати раунд').click()
  for (let i = 0; i < 6; i++) {
    await btn(host, 'Відкрити категорію').click()
    if (i < 5) await expect(host.locator('.revealed')).toHaveCount(i + 1)
  }
  await btn(host, 'До запитань').click()
  await expect(btn(a, 'Тварини 600')).toBeEnabled()
  await expect(btn(b, 'Тварини 600')).toBeDisabled()
  await host.waitForTimeout(400)
  await capture(host, 'board')
  await capture(a, 'board-mobile')
  // Any tile may be a surprise. Find a normal $600 tile for the race.
  host.on('dialog', (d) => d.accept())
  const candidates = [
    ['Тварини 600', 'греблі', 'Бобер'],
    ['Навколо світу 600', 'океан', 'Тихий океан'],
    ['У космосі 600', 'Червоною', 'Марс'],
    ['Смачна тема 600', 'гуакамоле', 'Авокадо'],
  ]
  let picked = '',
    answer = ''
  for (const [name, clue, key] of candidates) {
    await btn(a, name).tap()
    await host.locator('.prompt,.surprise-card').waitFor()
    if (await host.locator('.surprise-card').isVisible()) {
      await btn(host, 'Пропустити запитання').click()
      await host.locator('.board').waitFor()
      continue
    }
    picked = name
    answer = key
    await expect(host.locator('.prompt')).toContainText(clue)
    break
  }
  expect(picked).not.toBe('')
  await expect(btn(a, 'Скасувати вибір')).toHaveCount(0)
  await btn(host, 'Скасувати вибір').click()
  await expect(btn(b, picked)).toBeDisabled()
  await btn(a, picked).tap()
  await expect(btn(a, 'Чекайте старту')).toBeDisabled()
  await expect(b.getByText(answer)).toHaveCount(0)
  await btn(host, 'Дозволити відповідати').click()
  await capture(a, 'buzz-mobile')
  await btn(a, 'Відповісти').tap()
  await btn(b, 'Перевірити час').tap()
  await expect(b.locator('.mine')).toHaveText(/Ви \+\d+,\d{3} с/)
  await capture(host, 'judge')
  expect(await buzzes(host)).toHaveLength(1)
  expect(await buzzes(a)).toHaveLength(0)
  expect(await buzzes(b)).toHaveLength(0)
  await expect(a.locator('.buzz-toggle')).toHaveCount(0)
  await btn(host, 'Вимкнути сигнали відповідей').click()
  await btn(host, 'Скасувати натискання').click()
  await expect(btn(a, 'Відповісти')).toBeEnabled()
  await expect(btn(b, 'Відповісти')).toBeEnabled()
  await btn(a, 'Відповісти').tap()
  await btn(host, 'Неправильно −$600').click()
  expect(await buzzes(host)).toHaveLength(1)
  await btn(host, 'Увімкнути сигнали відповідей').click()
  await expect(a.getByText('Ви вже відповідали на це запитання')).toBeVisible()
  await expect(a.locator('.gamebar')).toContainText('−$600')
  await expect(btn(b, 'Відповісти')).toBeEnabled()
  await expect(btn(host, 'Немає відповіді')).toBeVisible()
  await btn(b, 'Відповісти').tap()
  await btn(host, 'Правильно +$600').click()
  expect(new Set(await buzzes(host)).size).toBe(2)
  await expect(a.locator('.answer')).toHaveText(answer)
  await btn(host, 'До поля').click()
  await expect(btn(b, picked)).toBeDisabled()
  await expect(btn(b, 'Тварини 400')).toBeEnabled()
  await btn(host, 'У космосі 200').click()
  await b.locator('.prompt,.surprise-card').waitFor()
  if (await b.locator('.surprise-card').isVisible()) {
    await btn(b, '$1').click()
    await btn(b, 'Відкрити запитання').click()
  }
  await expect(a.locator('.prompt img')).toBeVisible()
  await capture(a, 'picture-mobile')
  await btn(host, 'Пропустити').click()
  await btn(host, 'До поля').click()
  await btn(host, 'До фіналу').click()
  await expect(a.locator('.gamebar')).toContainText('$1')
  await expect(b.locator('.gamebar')).toContainText('$600')
  await capture(a, 'final-mobile')
  for (const p of [a, b]) {
    await btn(p, 'Поставити максимум').click()
    await expect(p.getByPlaceholder('Сума ставки')).toHaveValue(p === a ? '1000' : '600')
    await btn(p, 'Підтвердити ставку').click()
  }
  await expect(host.locator('.done')).toHaveCount(2)
  await btn(host, 'Показати запитання').click()
  for (const p of [a, b]) {
    await p.getByPlaceholder('Напишіть відповідь').fill(p === a ? 'Ніл Армстронг' : 'Інша відповідь')
    await btn(p, 'Надіслати').click()
  }
  await expect(host.locator('.done')).toHaveCount(2)
  await expect(a.getByText('Інша відповідь')).toHaveCount(0)
  await btn(host, 'Завершити прийом відповідей').click()
  await expect(host.getByText('Інша відповідь')).toBeVisible()
  await btn(host, 'Правильно Оля').click()
  await btn(host, 'Неправильно Іван').click()
  await expect(a.getByText('Інша відповідь')).toHaveCount(0)
  await btn(host, 'Відкрити результати').click()
  await expect(b.locator('.ranking')).toContainText('Оля!')
  await expect(a.locator('.amount strong').first()).toHaveText('$1 001')
  await expect(host.locator('.amount strong').last()).toHaveText('$0')
  await a.reload()
  await expect(a.locator('.ranking')).toContainText('Інша відповідь')
  await capture(a, 'results-mobile')
  await btn(host, 'Зіграти ще раз').click()
  await expect(a.locator('.lobby')).toBeVisible()
  expect(errors).toEqual([])
  await a.close()
  await b.close()
})

test('Custom three-round quiz with uploaded GIF and draft recovery', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/#create')
  page.on('dialog', (d) => d.accept())
  await btn(page, '3').click()
  await btn(page, 'З нуля').click()
  for (let i = 1; i <= 4; i++) {
    if (i <= 3) {
      await btn(page, 'Раунд ' + i).click()
      await page.locator('.categories button').first().click()
    } else await page.locator('.final-link').click()
    await page.getByPlaceholder('Введіть назву').fill('Тема ' + i)
    if (i === 1) await page.getByLabel('Опис для ведучого').fill('Мій вступ для гравців.')
    if (i === 4) await expect(page.getByLabel('Опис для ведучого')).toHaveCount(0)
    await page.getByPlaceholder('Текст запитання').fill('Запитання ' + i)
    await page.getByPlaceholder('Відповідь для ведучого').fill('Відповідь ' + i)
    if (i === 1) {
      await page.locator('input[type=file]').setInputFiles({
        name: 'test.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('R0lGODlhAQABAIABAP///wAAACwAAAAAAQABAAACAkQBADs=', 'base64'),
      })
      await expect(page.locator('.media img')).toBeVisible()
      await capture(page, 'edit-mobile')
    }
    await btn(page, 'Зберегти').click()
  }
  await page.reload()
  await expect(page.locator('.categories')).toContainText('Тема 1')
  await page.locator('.categories button').first().click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue('Мій вступ для гравців.')
  await btn(page, 'Зберегти').click()
  await btn(page, 'Створити кімнату').click()
  await expect(page.locator('.invite strong')).toHaveText(/^\d{6}$/)
})

test('Host closes unanswered questions after reconnecting across multiple rounds', async ({
  page: host,
  browser,
  baseURL,
}) => {
  test.setTimeout(75000)
  const player = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } })
  await host.goto('/#create')
  await btn(host, '3').click()
  await btn(host, 'Створити кімнату').click()
  const code = await host.locator('.invite strong').innerText()
  await enter(player, code, 'Софія')
  await btn(host, 'Софія').click()
  await btn(host, 'Почати раунд').click()
  host.on('dialog', (d) => d.accept())
  for (let round = 1; round <= 3; round++) {
    await expect(player.locator('.gamebar')).toContainText('Раунд ' + round + ' з 3')
    for (let i = 1; i <= 6; i++) {
      await btn(host, 'Відкрити категорію').click()
      await expect(host.locator('.revealed')).toHaveCount(i)
      await expect(host.locator('.category-intro strong')).toHaveText(
        await host
          .locator('.board h3')
          .nth(i - 1)
          .innerText(),
      )
    }
    await btn(host, 'До запитань').click()
    await expect(host.locator('.board section').first().locator('.tile')).toHaveText(
      [200, 400, 600, 800, 1000].map((n) => String(n + 1000 * (round - 1))),
    )
    if (round === 1) {
      await btn(host, 'Тварини 400').click()
      await host.locator('.prompt,.surprise-card').waitFor()
      if (await host.locator('.surprise-card').isVisible()) {
        await btn(host, 'Пропустити запитання').click()
        await btn(host, 'Тварини 800').click()
      }
      await btn(host, 'Дозволити відповідати').click()
      await expect(btn(player, 'Відповісти')).toBeEnabled()
      player.once('dialog', (d) => d.accept())
      await btn(player, 'Вийти').click()
      await btn(player, 'Повернутися до гри ' + code).click()
      await expect(btn(player, 'Відповісти')).toBeEnabled()
      await host.reload()
      await expect(btn(host, 'Немає відповіді')).toBeEnabled()
      await expect(host.locator('.clock')).toHaveCount(0)
      await expect(player.locator('.clock')).toHaveCount(0)
      await expect(btn(player, 'Відповісти')).toBeEnabled()
      await capture(host, 'quiz-open')
      await btn(host, 'Немає відповіді').click()
      await expect(player.getByText('Запитання без відповіді')).toBeVisible()
      await expect(player.locator('.answer')).toBeVisible()
      await expect(player.locator('.gamebar')).toContainText('$0')
      await btn(host, 'До поля').click()
      await expect(player.locator('.board-actions')).toContainText('Оберіть запитання')
    }
    await btn(host, round === 3 ? 'До фіналу' : 'Наступний раунд').click()
  }
  await expect(player.locator('.final-form')).toContainText('Зробіть ставку')
  await player.close()
})

test('Host can open a local player tab if a Wi-Fi invitation is unavailable', async ({ page }) => {
  await page.route('**/api/network', (route) => route.fulfill({ json: { ip: '' } }))
  await page.goto('/#create')
  await btn(page, 'Створити кімнату').click()
  const code = await page.locator('.invite strong').innerText()
  await expect(page.getByRole('status')).toContainText('Не вдалося відкрити адресу')
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Відкрити гру для гравця в новій вкладці' }).click()
  const player = await popup
  await expect(player.getByPlaceholder('Введіть код гри')).toHaveValue(code)
  await player.getByPlaceholder('Введіть своє ім’я').fill('Марко')
  await btn(player, 'Приєднатися').click()
  await expect(btn(page, 'Марко')).toBeEnabled()
  await player.close()
})

test('Christmas game has 90 clues, speeches, hidden song titles, three solo stakes and a private final', async ({
  page: host,
  browser,
  baseURL,
}) => {
  test.setTimeout(150000)
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL }
  const a = await browser.newPage(phone)
  const b = await browser.newPage(phone)
  const errors: string[] = []
  for (const page of [host, a, b]) page.on('pageerror', (err) => errors.push(err.message))
  host.on('dialog', (d) => d.accept())
  await host.setViewportSize({ width: 1366, height: 800 })
  await host.goto('/#create')
  await btn(host, '2').click()
  await btn(host, 'Раунд 2').click()
  await expect(host.locator('.categories small').first()).toHaveText('1200 · 1400 · 1600 · 1800 · 2000')
  await host.locator('.holiday-banner').click()
  await expect(host.locator('.categories small')).toHaveCount(6)
  await capture(host, 'xmas-editor')
  await btn(host, 'Раунд 2').click()
  await expect(host.locator('.categories small')).toHaveText([
    ...Array(6).fill('300 · 600 · 900 · 1200 · 1500'),
  ])
  await expect(host.locator('.categories strong')).toHaveText([
    'Автомобільні анаграми',
    'Телешоу навиворіт',
    'Мульти на мінімалках',
    'Озвуч мем',
    'Рідний розлив',
    'Продуктова прописка',
  ])
  await capture(host, 'middle-editor')
  await btn(host, 'Раунд 3').click()
  await expect(host.locator('.categories small')).toHaveText(
    Array(6).fill('400 · 800 · 1200 · 1600 · 2000'),
  )
  await capture(host, 'new-year-editor')
  await btn(host, 'Створити кімнату').click()
  const code = await host.locator('.invite strong').innerText()
  await enter(a, code, 'Катя')
  await enter(b, code, 'Денис')
  await btn(host, 'Катя').click()
  await btn(host, 'Почати раунд').click()
  const intro = host.locator('.category-intro')
  await expect(intro).toHaveCount(0)
  for (let i = 1; i <= 6; i++) {
    await btn(host, 'Відкрити категорію').click()
    await expect(host.locator('.revealed')).toHaveCount(i)
    await expect(intro.locator('strong')).toHaveText(
      await host
        .locator('.board h3')
        .nth(i - 1)
        .innerText(),
    )
    await expect(intro.locator('p')).toHaveText(/.{50}/)
    if (i === 4) {
      await expect(intro).toContainText('Google Перекладачі')
      await expect(intro).toContainText('оригінальну назву пісні англійською')
      await capture(host, 'read-intro')
      await expect(host.locator('.scores')).toBeInViewport({ ratio: 1 })
    }
  }
  await expect(a.locator('.category-intro')).toHaveCount(0)
  await expect(a.locator('.board button:enabled')).toHaveCount(0)
  await host.reload()
  await expect(intro).toContainText('Що в роті - те і свято')
  await expect(intro).toContainText('вгадайте страву або продукт')
  await btn(host, 'До запитань').click()
  await expect(intro).toHaveCount(0)
  await btn(host, 'Опис категорії «Кіно з AliExpress»').click()
  await expect(intro).toContainText('на AliExpress продають фільми')
  await expect(intro).toContainText('за текстом та емодзі')
  await btn(host, 'Сховати опис').click()
  await expect(intro).toHaveCount(0)
  await expect(a.locator('.board button:enabled')).toHaveCount(30)
  await expect(a.locator('.board h3')).toHaveText([
    'Новорічний треш',
    'Хо-хо-холівуд',
    'Нащо мені ця інформація?',
    'Караоке для тих, хто не знає англійської',
    'Кіно з AliExpress',
    'Що в роті - те і свято',
  ])
  await host.waitForTimeout(350)
  await capture(host, 'xmas-board')
  await capture(a, 'xmas-mobile')
  const songs = [
    'Last Christmas',
    'Jingle Bells',
    'All I Want for Christmas Is You',
    'Happy New Year',
    'Carol of the Bells',
  ]
  const food = [
    ['Волині', 'Кутя'],
    ['Дрездені', 'Штолен'],
    ['свині в ковдрах', 'У бекон.'],
    ['на відкритому вогні', 'Каштани.'],
    ['Вінниччини', 'Холодець.'],
  ]
  const firstThreeCategories = [
    ['вимкнули світло', 'Павербанк / ліхтарик / гірлянда на батарейках.'],
    ['білизну', 'Червону.'],
    ['«нічого не треба»', 'Шкарпетки, гель для душу, чашка.'],
    ['12 штук', 'Виноградини.'],
    ['у формі овоча', 'Огірок.'],
    ['хотів купити', 'Зубну щітку.'],
    ['три розміри', 'Серце.'],
    ['місіс Візлі', 'В’язаний светр. Ронові щороку діставався бордовий, а він не любив цей колір.'],
    ['до спагеті', 'Кленовий сироп.'],
    ['Полярний експрес', 'Дзвін дзвіночка з упряжки Санти.'],
    ['разом із печивом', 'Молоко.'],
    ['з червоним носом', 'Рудольф.'],
    ['рахувати й Марлі', 'Чотири.'],
    ['зі справжнього срібла', 'Мішуру.'],
    ['KFC на Різдво', 'Японія.'],
  ]
  const films = [
    ['блискучий сонце ✨🧊', 'Сутінки'],
    ['сердитий огірок 🥒🎄', 'Грінч'],
    ['зуби 100 штук 🦖🌴', 'Парк Юрського періоду'],
    ['раптом лев 🦁🎲', 'Джуманджі'],
    ['кукурудза 🌽🚀', 'Інтерстеллар'],
  ]
  const secondAnswers = [
    'Ауді',
    'Шкода',
    'Мазда',
    'Сканія',
    'Астон Мартін',
    'Міняю жінку',
    'Голос країни',
    'Танцюють всі!',
    'Кохання на виживання',
    'Половинки',
    'Попелюшка',
    'Злюки бобри',
    'Пригоди Джекі Чана',
    'Сімпсони',
    'Мулан',
    '«Мені нравиться, як воно горить, як люди суєтятся…»',
    '«У тебя скучное лицо, тебе никто денег не даст».',
    '«Скоро вже буде Пасха, замовляйте м’ясо!»',
    '«Сфоткала?» — «Та я відео знімаю!»',
    '«Ми в церкву ходимо перед каждою ігрою!»',
    'Живчик',
    'Квас Тарас',
    'Біола',
    'Бон Буассон',
    'Росинка',
    'Херсонська область',
    'Одеська область',
    'Чернігівська область',
    'Запорізька область',
    'Львівська область',
  ]
  const thirdAnswers = [
    'Кевін',
    'Барбі',
    'Олаф',
    'Макклейн',
    'Віллі Вонка',
    '2021 рік',
    '2003 рік',
    '2008 рік',
    '2011 рік',
    '1992 рік',
    'Монополія',
    'Catan',
    'EXIT. Зникнення Холмса',
    'Вибухові кошенята',
    'Манчкін',
    'Попелюшка',
    'Рукавичка',
    'Троє поросят',
    'Ріпка',
    'Коза-дереза',
    'А. Запросити на боулінг або на ковзанку.',
    'Г. У мене немає грошей.',
    'Б. Їдьте — приїдете.',
    'В. Фотографувала бабусю, щоб та вибрала хустку на похорон.',
    'Б. В навушниках я ще не срав.',
    'Гуси',
    'Хрещатик',
    'Старі фотографії',
    'Юний орел',
    'Сніг',
  ]
  async function checkClue(index: number, solo = false) {
    const playerAction = a.locator(solo ? '.buzz-log' : '.buzz')
    const hostAction = solo ? host.locator('.good') : btn(host, 'Дозволити відповідати')
    await expect(playerAction).toBeInViewport()
    if (index >= 30 && index < 60) {
      const hint = btn(host, 'Показати підказку')
      await expect(hint).toBeVisible()
      await expect(btn(a, 'Показати підказку')).toHaveCount(0)
      await expect(playerAction).toBeInViewport({ ratio: 1 })
      await expect(hostAction).toBeInViewport({ ratio: 1 })
      if (index === 30) {
        await expect(a.locator('.prompt h2')).toHaveText('ІУДА')
        await hint.click()
        await expect(host.locator('.key p')).toHaveText('На емблемі чотири кільця.')
        await expect(a.getByText(/чотири кільця|Ауді/)).toHaveCount(0)
        await btn(host, 'Сховати підказку').click()
      }
      if (index === 35) await expect(a.locator('.prompt h2')).toHaveText('Віддаю чоловіка')
      if (index < 40) return
      const image = a.locator('.photo-window img')
      await expect.poll(() => image.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0)
      await expect(a.locator('.photo-window')).toBeInViewport({ ratio: 1 })
      if (index >= 55)
        await expect(a.locator('.prompt h2')).toHaveText('Яка область славиться цим продуктом?')
      if (index === 46) await expect(image).toHaveAttribute('src', '/pictures/meme-b.jpg')
      if (index >= 50 && index < 55) {
        const covers = index === 51 ? 2 : 1
        await expect(a.locator('.title-cover')).toHaveCount(covers)
        await btn(host, 'Показати відповідь').click()
        await expect(host.locator('.key p')).toHaveText(secondAnswers[index - 30])
        await expect(host.locator('.title-cover')).toHaveCount(covers)
        await btn(a, 'Збільшити зображення').click()
        await expect(a.locator('dialog .title-cover')).toHaveCount(covers)
        await capture(a, 'label-large-' + index)
        await btn(a, 'Зменшити зображення').click()
        await expect(a.locator('.image-large')).toHaveCount(0)
      }
      if ([40, 44, 46, 48, 51, 56, 59].includes(index)) await capture(a, 'middle-mobile-' + index)
      return
    }
    if (index >= 60) {
      if (index < 65) {
        const rebus = a.locator('.prompt.rebus h2')
        await expect(rebus).toBeVisible()
        const emoji = await rebus.innerText()
        const parts = new Intl.Segmenter('uk', { granularity: 'grapheme' }).segment(emoji)
        expect([...parts].filter(({ segment }) => segment.trim())).toHaveLength(6)
        if (index === 60) await capture(a, 'holiday-emoji')
        if (index === 61) {
          expect(emoji).toBe('🎀 👱‍♀️ 💅🏻 🚗 🛼 🩷')
          await capture(a, 'barbie-mobile')
        }
        if (index === 64) {
          expect(emoji).toBe('🎩 🍫 🏭 🍬 🎫 🛗')
          await capture(a, 'wonka-mobile')
        }
      } else if (index < 70) {
        const speeches = [
          ['a', 'втратив нюх', /зняли маски.*😷$/],
          ['f', 'як батько і як дідусь', /вперше виступила.*Євробаченні.*🎤$/],
          ['e', 'Євро-2012', /Lasha Tumbai.*фінансова криза.*🎶$/],
          ['g', 'не маю права розповідати казку', /«йолкою».*🎄$/],
          ['h', 'На очах змінюється історія', /гривня.*купони.*💸$/],
        ] as const
        const [id, excerpt, clue] = speeches[index - 65]
        for (const p of [a, b, host]) {
          const img = p.locator('.prompt img')
          await expect(img).toBeVisible()
          await expect(img).toHaveAttribute('src', '/pictures/greeting-' + id + '.jpg')
          await expect(p.locator('.prompt h2')).toContainText(excerpt)
          await expect(p.locator('.year-hint')).toHaveText(clue)
          await expect
            .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
            .toBeGreaterThan(480)
          await expect(p.locator('.prompt')).not.toContainText(thirdAnswers[index - 60].slice(0, 4))
        }
        await expect(a.locator('.year-hint')).toBeInViewport({ ratio: 1 })
        await expect(playerAction).toBeInViewport({ ratio: 1 })
        await capture(a, 'holiday-speech-' + index)
        if (index === 65) await capture(host, 'holiday-speech-host')
      } else if (index < 75) {
        await expect(b.locator('.prompt.rating p')).toHaveText('★☆☆☆☆')
        const hints = [
          'Дякую за сімейні цінності',
          'дві цеглини',
          'Зникнення Холмса — це ще нічого',
          'боюся навіть власного кота',
          'твій напарник — зрадник',
        ]
        const review = a.locator('.prompt.rating h2')
        await expect(review).toContainText(hints[index - 70])
        await expect(review).not.toContainText(/Монополія|Catan|EXIT|Вибухові кошенята|Манчкін/i)
        await expect(review).toBeInViewport({ ratio: 1 })
        await expect(playerAction).toBeInViewport({ ratio: 1 })
        await expect(host.locator('.scores')).toBeInViewport({ ratio: 1 })
        if (index === 72) await capture(a, 'holiday-review')
        if (index === 74) {
          await capture(a, 'munchkin-mobile')
          await capture(host, 'munchkin-host')
        }
      } else if (index < 80) {
        const hints = [
          'відвідування корпоративного заходу',
          'Евакуацію через єдиний вихід провів службовий собака',
          'два проєкти було повністю ліквідовано',
          'переміщення сільськогосподарського',
          'застосуванням холодної зброї',
        ]
        const tale = a.locator('.prompt.quote h2')
        await expect(tale).toContainText(hints[index - 75])
        await expect(tale).not.toContainText(/попелюшк|рукавичк|поросят|ріпк|коза-дереза/i)
        await expect(tale).toBeInViewport({ ratio: 1 })
        await expect(playerAction).toBeInViewport({ ratio: 1 })
        await expect(host.locator('.scores')).toBeInViewport({ ratio: 1 })
        if (index === 76) {
          await expect(a.locator('.prompt.quote p')).toHaveText('Акт про нещасний випадок')
          await capture(a, 'mitten-mobile')
          await capture(host, 'mitten-host')
        }
        if (index === 77) await capture(a, 'piglets-mobile')
      } else if (index < 85) {
        const id = 'cbafe'[index - 80]
        for (const p of [host, a, b]) {
          const shot = p.locator('.thread-shot img')
          await expect(shot).toHaveCount(1)
          await expect(shot).toHaveAttribute('src', '/pictures/thread-' + id + '.png')
          await expect.poll(() => shot.evaluate((el) => el.naturalWidth)).toBeGreaterThan(400)
          await expect(p.locator('.prompt li')).toHaveCount(4)
          await expect(p.locator('.prompt ol')).toContainText(thirdAnswers[index - 60])
          await expect(p.locator('.correct-choice,.thread-reply,.answer')).toHaveCount(0)
          if (index === 82) {
            await expect(p.locator('.thread-mask')).toBeVisible()
            await expect(p.locator('.prompt h2')).toHaveText(
              'Що відповіла «Укрзалізниця» на допис Шевченка?',
            )
          }
          if (index === 83) {
            await expect(shot).toHaveAttribute('alt', /бабині 300/)
            await expect(p.locator('.thread-mask')).toBeVisible()
            await expect(p.locator('.thread-shot img[src$="-reply.png"]')).toHaveCount(0)
          }
        }
        await expect(playerAction).toBeInViewport({ ratio: 1 })
        await expect(a.locator('.prompt li').last()).toBeInViewport({ ratio: 1 })
        await capture(host, 'threads-host-' + id)
        await capture(a, 'threads-mobile-' + id)
        await btn(a, 'Збільшити допис').click()
        const enlarged = a.getByRole('dialog', { name: 'Допис у Threads' })
        await expect(enlarged).toBeVisible()
        await expect(enlarged.locator('img')).toHaveCount(1)
        if (index === 82 || index === 83) await expect(enlarged.locator('.thread-mask')).toBeVisible()
        if (index === 84) await capture(a, 'threads-zoom')
        await btn(a, 'Зменшити допис').click()
        await expect(a.locator('.image-large')).toHaveCount(0)
        if (index === 82 || index === 83) {
          await btn(host, 'Показати відповідь').click()
          await expect(host.locator('.key p')).toHaveText(thirdAnswers[index - 60])
          await expect(a.locator('.thread-mask')).toBeVisible()
          await expect(host.locator('.thread-mask')).toBeVisible()
          await btn(host, 'Сховати відповідь').click()
        }
      } else if (index >= 85) {
        for (const p of [a, b, host]) {
          const poster = p.locator('.prompt .lyrics-art')
          await expect(poster.locator('.title-cover')).toHaveCount(0)
          await expect(poster.locator('img')).toHaveAttribute(
            'src',
            '/pictures/lyrics-' + 'abedc'[index - 85] + '.jpg',
          )
          await expect
            .poll(() => poster.locator('img').evaluate((el) => el.naturalWidth))
            .toBeGreaterThanOrEqual(1200)
          await expect(p.locator('.prompt')).not.toContainText(thirdAnswers[index - 60])
        }
        await capture(a, 'poster-' + index)
        await capture(host, 'illustration-' + index)
        if (index === 85) {
          await btn(a, 'Збільшити постер').click()
          await expect(a.getByRole('dialog', { name: 'Постер пісні' }).locator('img')).toBeVisible()
          await btn(a, 'Зменшити постер').click()
          await expect(a.locator('.image-large')).toHaveCount(0)
          await btn(host, 'Показати відповідь').click()
          await expect(host.locator('.key p')).toContainText('Гуси')
          await expect(a.getByText(/Гуси|Wellboy/)).toHaveCount(0)
          await btn(host, 'Сховати відповідь').click()
          await capture(host, 'poster-host')
        }
      }
      return
    }
    if (index < firstThreeCategories.length) {
      await expect(a.locator('.prompt h2')).toContainText(firstThreeCategories[index][0])
      if (index === 7) await capture(a, 'hollywood-mobile')
      if (index === 13) await capture(a, 'holiday-trivia-mobile')
    }
    if (index >= 20 && index < 25) {
      const [hint, title] = films[index - 20]
      const prompt = a.locator('.prompt h2')
      await expect(prompt).toContainText(hint)
      await expect(prompt).not.toContainText(title)
      if (index === 21) await capture(a, 'film-mobile')
    }
    if (index >= 25) {
      const prompt = a.locator('.prompt h2')
      await expect(prompt).toContainText(food[index - 25][0])
      await expect(prompt).not.toContainText(/кутя|виноград|штол+ен|бекон|каштан|холодець/i)
      if (index === 29) await expect(prompt).toHaveText(/Яку страву просили подати на стіл\?$/)
      await capture(a, 'food-mobile-' + (index - 24) * 200)
    }
    if (index < 15 || index > 19) return
    const lines = a.locator('.prompt.verse h2')
    await expect(lines).toBeVisible()
    const text = await lines.innerText()
    expect(text.split('\n').length).toBeGreaterThanOrEqual(4)
    expect(text).not.toMatch(/Минулого Різдва|Дзеленчіть, дзвони|з новим роком|колядка дзвонів|щедрик/i)
    for (const name of songs) expect(text).not.toContain(name)
    await expect(host.locator('.prompt.verse h2')).toHaveText(text)
    if (index === 15) {
      expect(text).toContain('Одного разу вкушений')
      expect(text).toContain('ти б знову мене обдурив')
      await capture(host, 'song-host')
      await capture(a, 'song-mobile')
    }
    if (index === 18) await capture(a, 'abba-mobile')
    if (index === 17 || index === 19) {
      const rows = text.split('\n')
      if (index === 17) {
        expect(rows).toHaveLength(12)
        expect(rows[0]).toBe('Мені не треба багато на Різдво,')
        expect(rows.at(-1)).toBe('Все, чого я хочу на Різдво — це ти.')
      } else {
        expect(rows).toHaveLength(16)
        expect(rows[0]).toBe('Слухайте, як дзвони — ніжні срібні дзвони —')
        expect(rows.slice(-2)).toEqual(Array(2).fill('Веселого, веселого, веселого, веселого Різдва!'))
      }
      await expect(playerAction).toBeInViewport({ ratio: 1 })
      await expect(hostAction).toBeInViewport({ ratio: 1 })
      await expect(btn(host, 'Показати відповідь')).toBeInViewport({ ratio: 1 })
      await capture(host, 'extended-song-host-' + index)
      await capture(a, 'extended-song-mobile-' + index)
      await a.locator('.prompt.verse').evaluate((el) => {
        el.scrollTop = el.scrollHeight
      })
      await expect(playerAction).toBeInViewport({ ratio: 1 })
      await capture(a, 'extended-song-end-' + index)
    }
  }
  let surprises = 0
  for (let i = 0; i < 90; i++) {
    if (i === 30 || i === 60) {
      expect(surprises).toBe(i / 30)
      await btn(host, 'Наступний раунд').click()
      await expect(a.locator('.gamebar')).toContainText(i === 30 ? 'Раунд 2 з 3' : 'Раунд 3 з 3')
      for (let j = 1; j <= 6; j++) {
        await btn(host, 'Відкрити категорію').click()
        await expect(host.locator('.revealed')).toHaveCount(j)
        await expect(intro.locator('strong')).toHaveText(
          await host
            .locator('.board h3')
            .nth(j - 1)
            .innerText(),
        )
        await expect(intro.locator('p')).toHaveText(/.{50}/)
        if (i === 30) continue
        if (j === 1) await expect(intro).toContainText('шість емодзі')
        if (j === 2) await expect(intro).toContainText('який рік настав')
        if (j === 4) await expect(intro).toContainText('мовою службових записок')
      }
      await host.setViewportSize({ width: 390, height: 844 })
      await capture(host, 'read-intro-mobile-' + i)
      await host.setViewportSize({ width: 1366, height: 800 })
      await btn(host, 'До запитань').click()
      if (i === 30) {
        await expect(a.locator('.board h3')).toHaveText([
          'Автомобільні анаграми',
          'Телешоу навиворіт',
          'Мульти на мінімалках',
          'Озвуч мем',
          'Рідний розлив',
          'Продуктова прописка',
        ])
        await expect(a.locator('.board button:enabled')).toHaveText(
          Array(6).fill(['300', '600', '900', '1200', '1500']).flat(),
        )
        await expect(a.locator('.board button svg')).toHaveCount(20)
        await capture(host, 'middle-board')
        await capture(a, 'middle-mobile')
      } else {
        await expect(a.locator('.board h3')).toHaveText([
          'Кіногерої в емодзі',
          'З яким роком вітали?',
          'Настолки на 1 зірку',
          'Казки в робочому чаті',
          'Тредс, неси мене',
          'Пісня за постером',
        ])
        await expect(a.locator('.board button:enabled')).toHaveText([
          ...Array(6).fill(['400', '800', '1200', '1600', '2000']).flat(),
        ])
        await expect(a.locator('.board button svg')).toHaveCount(15)
        await capture(host, 'new-year-board')
        await capture(a, 'new-year-mobile')
      }
    }
    await host
      .locator('.board .tile')
      .nth(i % 30)
      .click()
    await host.locator('.prompt,.surprise-card').waitFor()
    if (await host.locator('.surprise-card').isVisible()) {
      surprises++
      await expect(a.locator('.surprise-card')).toBeVisible()
      await expect(b.locator('.surprise-card')).toBeVisible()
      for (const p of [a, b, host]) await expect(p.locator('.prompt')).toHaveCount(0)
      for (const p of [b, host]) await expect(p.locator('.surprise-card input')).toHaveCount(0)
      if (surprises === 1) {
        await a.reload()
        await expect(a.locator('.surprise-card input')).toHaveAttribute('max', '1000')
        await capture(a, 'surprise-phone')
        await capture(host, 'surprise-host')
      }
      await expect(a.locator('.surprise-card input')).toHaveAttribute(
        'max',
        i < 30 ? '1000' : i < 60 ? '1500' : '2000',
      )
      const value = surprises === 1 ? 721 : surprises === 2 ? 1 : 2000
      await a.getByPlaceholder('Ваша сума').fill(String(value))
      await btn(a, 'Відкрити запитання').tap()
      await expect(b.locator('.prompt')).toBeVisible()
      await checkClue(i, true)
      await expect(btn(host, 'Дозволити відповідати')).toHaveCount(0)
      await expect(btn(host, 'Скасувати натискання')).toHaveCount(0)
      await expect(a.locator('.buzz-log')).toHaveText('Відповідайте вголос')
      for (const p of [a, b]) await expect(p.locator('.buzz')).toHaveCount(0)
      if (surprises === 1) {
        await capture(b, 'spectator-phone')
        await btn(host, 'Скасувати вибір').click()
        await a.locator('.board .tile').nth(i).tap()
        await a.getByPlaceholder('Ваша сума').fill(String(value))
        await btn(a, 'Відкрити запитання').tap()
        await a.reload()
        await expect(a.locator('.buzz-log')).toHaveText('Відповідайте вголос')
      }
      await btn(
        host,
        (surprises === 1 ? 'Неправильно −$' : 'Правильно +$') + value.toLocaleString('uk-UA'),
      ).click()
      await expect(a.locator('.gamebar')).toContainText(
        ['', '−$721', '−$720', '$' + (1280).toLocaleString('uk-UA')][surprises],
      )
    } else {
      await checkClue(i)
      await btn(host, 'Пропустити').click()
    }
    await expect(host.locator('.answer')).toBeVisible()
    if (i >= 80 && i < 85) {
      for (const p of [host, a, b]) {
        await expect(p.locator('.correct-choice')).toHaveText(thirdAnswers[i - 60])
        if (i === 82 || i === 83) {
          await expect(p.locator('.thread-mask')).toHaveCount(0)
          await expect(p.locator('img[src$="-reply.png"]')).toHaveAttribute(
            'src',
            i === 82 ? '/pictures/thread-a-reply.png' : '/pictures/thread-f-reply.png',
          )
        } else {
          await expect(p.locator('.thread-reply')).toHaveText(thirdAnswers[i - 60].slice(3))
        }
      }
      await capture(host, 'threads-solution-' + 'cbafe'[i - 80])
      if (i === 83) {
        await btn(host, 'Збільшити допис').click()
        await expect(host.locator('dialog img')).toHaveCount(2)
        await capture(host, 'threads-reply-large')
        await btn(host, 'Зменшити допис').click()
      }
    }
    if (i >= 85) {
      for (const p of [host, a, b]) {
        await expect(p.locator('.answer')).toContainText(thirdAnswers[i - 60])
        await expect(p.locator('.clue-poster img')).toBeVisible()
        await expect(p.locator('.title-cover')).toHaveCount(0)
      }
      await capture(a, 'poster-solution-' + i)
    }
    if (i >= 60) {
      await expect(host.locator('.answer')).toContainText(thirdAnswers[i - 60])
    } else if (i >= 30) {
      await expect(a.locator('.answer')).toContainText(secondAnswers[i - 30])
      await expect(a.locator('.title-cover')).toHaveCount(0)
    } else if (i >= 27) {
      await expect(host.locator('.answer')).toHaveText(food[i - 25][1])
    } else if (i >= 25) {
      await expect(host.locator('.answer')).toContainText(food[i - 25][1])
    } else if (i >= 20) {
      await expect(host.locator('.answer')).toContainText(films[i - 20][1])
    } else if (i >= 15) {
      await expect(host.locator('.answer')).toContainText(songs[i - 15])
    } else {
      await expect(host.locator('.answer')).toHaveText(firstThreeCategories[i][1])
    }
    if (i % 30 !== 29) await btn(host, 'До поля').click()
  }
  expect(surprises).toBe(3)
  await btn(host, 'До фіналу').click()
  await expect(a.locator('.topic')).toContainText('Історія святкової реклами')
  for (const p of [a, b]) {
    await btn(p, 'Поставити максимум').click()
    await btn(p, 'Підтвердити ставку').click()
  }
  await expect(host.locator('.done')).toHaveCount(2)
  await btn(host, 'Показати запитання').click()
  await expect(a.locator('.prompt')).toContainText('червоно-білий костюм')
  await btn(host, 'Показати відповідь').click()
  await expect(host.locator('.key p')).toContainText('Coca-Cola. Її реклама зробила образ Санти')
  await expect(a.getByText(/Coca-Cola/)).toHaveCount(0)
  await capture(a, 'final-phone')
  await host.goto('/#create')
  await expect(btn(host, 'Раунд 2')).toBeVisible()
  expect(errors).toEqual([])
  await a.close()
  await b.close()
})

test('New descriptions replace only the default introductions in saved quizzes', async ({ page }) => {
  await page.goto('/#create')
  await page.locator('.categories').waitFor()
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.quizDraft)
    const categories = draft.quiz.rounds[0]
    categories[0].description =
      'Кого впізнаєте за довжиною шиї, а кого — за будівельними талантами? Згадайте, як живуть тварини та які рекорди їм належать.'
    categories[1].description = 'Власний опис про подорожі'
    categories[2].description = ''
    localStorage.quizDraft = JSON.stringify(draft)
  })
  await page.reload()
  await page.locator('.categories').waitFor()
  for (const [name, text] of [
    ['Тварини', /поведінку тварин/],
    ['Навколо світу', 'Власний опис про подорожі'],
    ['У космосі', ''],
  ] as const) {
    await page.getByText(name, { exact: true }).click()
    await expect(page.getByLabel('Опис для ведучого')).toHaveValue(text)
    await btn(page, 'Зберегти').click()
  }
})

test('Christmas revisions upgrade stock clues while preserving host edits in saved drafts', async ({
  page,
}) => {
  await page.goto('/#christmas')
  await page.locator('.categories').waitFor()
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.christmasDraft)
    draft.quiz.rounds.length = 1
    draft.count = 1
    const trivia = draft.quiz.rounds[0][0]
    trivia.description =
      'Почнемо зі святкової метушні. Порахуємо порції салату, розшукаємо втікача з новорічної вечірки й дізнаємося, як один помилковий дзвінок став різдвяною традицією.'
    trivia.questions[0] = {
      value: 200,
      text: 'Десятилітрове відро олів’є повне до країв. На скільки гостей вистачить салату, якщо кожному накласти по 250 мл і нікому не дати добавки?',
      answer: '40 гостей. У відрі 10 000 мл, тобто 40 порцій по 250 мл.',
    }
    trivia.questions[1].text = 'Моя версія запитання'
    const movie = draft.quiz.rounds[0][1]
    movie.name = 'Кіно, яке ми всі бачили'
    movie.description =
      'Знайома історія? Перемикаєш канали, натрапляєш на фільм, який бачив разів десять, і знову дивишся до кінця. Пригадайте імена героїв, назви місць і впізнайте кіно за окремими сценами.'
    movie.questions[0] = {
      value: 200,
      text: 'Як звали хлопчика, якого родина забула вдома у фільмі «Сам удома»?',
      answer: 'Кевін Маккалістер. Достатньо імені Кевін.',
    }
    movie.questions[1].text = 'Власне запитання про кіно'
    const facts = draft.quiz.rounds[0][2]
    facts.name = 'Абсурдна ерудиція'
    facts.description =
      'Зараз перевіримо, де закінчується здоровий глузд і починається наука. Спершу вирішіть, що правда, а що вигадка. Далі за дивними фактами впізнавайте планету, тварину чи споруду.'
    facts.questions[0] = {
      value: 200,
      text: 'Правда чи вигадка, що в одного восьминога аж три серця?',
      answer: 'Правда. Два перекачують кров через зябра, а третє — по тілу.',
    }
    facts.questions[1].answer = 'Мій варіант'
    const karaoke = draft.quiz.rounds[0][3]
    karaoke.name = 'Новорічні пісні (прямий переклад)'
    karaoke.description =
      'Уявіть, що на вечірці зламалося караоке, а за мікрофон узявся онлайн-перекладач. Я зачитаю уривок дослівно українською, а ви назвіть святкову пісню англійською.'
    const questions = karaoke.questions
    questions[0].text = '«Минулого Різдва я дав тобі своє серце». Назвіть пісню англійською.'
    questions[1].text = 'Моє власне запитання'
    questions[2].text =
      '«О, погода назовні є жахливою, але вогонь такий чудовий». Яка англійська назва пісні?'
    questions[2].answer = 'Моя відповідь'
    questions[4].text = [
      'Назвіть пісню англійською.',
      '',
      'О, як вони гупають,',
      'Підіймаючи звук',
      'Над пагорбом і долиною,',
      'Розповідаючи свою казку.',
      'Весело вони дзвонять,',
      'Поки люди співають',
      'Пісні доброго настрою.',
      'Різдво тут.',
    ].join('\n')
    const films = draft.quiz.rounds[0][4]
    films.description =
      'Сюжет різдвяного фільму подано як опис товару на AliExpress. Вгадайте назву фільму.'
    films.questions[0].text =
      'Вгадайте фільм за описом товару. «Дитина турист самостійний, версія 2.0. Доставка в Нью-Йорк замість Флориди. Картка тата в комплекті. Покупець отримав готель, батьки отримали рахунок».'
    films.questions[0].answer =
      '«Сам удома 2. Загублений у Нью-Йорку» (Home Alone 2). Потрібна саме друга частина.'
    films.questions[1].text = 'Мій власний опис товару'
    const meals = draft.quiz.rounds[0][5]
    meals.name = 'Свята на смак'
    meals.description =
      'Я розповім маловідомий факт про святкову страву або продукт. Вгадайте, про що йдеться.'
    const food = meals.questions
    food[0].text =
      'Пшениця, мак, мед і горіхи зустрілися в одній мисці на Святвечір. Як називається ця страва?'
    food[0].answer = 'Кутя.'
    food[1].text =
      'На Новий рік в Іспанії під кожен удар годинника з’їдають по виноградині. Скільки виноградин треба приготувати одній людині?'
    food[1].answer = 'Моя власна відповідь'
    food[2].text =
      'У грецький новорічний пиріг василопіту ховають маленький талісман на щастя. Що може трапитися вам у шматку?'
    food[2].answer = 'Монета.'
    food[3].text = 'Яка висока куполоподібна різдвяна випічка з родзинками й цукатами родом із Мілана?'
    food[3].answer = 'Панетоне. Зарахуйте також «панеттоне».'
    food[3].image = '/pictures/flag.svg'
    food[4].text =
      'У Лондоні 1871 року виготовили срібний ріжок із губкою, яку нюхали, коли ставало зле. У каталозі Метрополітен-музею цей аксесуар має ту саму назву, що й французька заправка. Назвіть однойменний салат і рідину, якою просочували губку.'
    food[4].answer =
      'Вінегрет і оцет. Губку просочували ароматизованим оцтом. Усередині ріжок золотили, щоб кислота не пошкодила срібло. Потрібні обидві відповіді.'
    draft.quiz.rounds[0].reverse()
    localStorage.christmasDraft = JSON.stringify(draft)
  })
  await page.reload()
  await btn(page, 'Раунд 3').click()
  await expect(page.locator('.categories button strong').first()).toHaveText('Кіногерої в емодзі')
  await page.locator('.categories button').first().click()
  await page.getByPlaceholder('Текст запитання').fill('Моя новорічна загадка')
  await btn(page, 'Зберегти').click()
  await page.reload()
  await btn(page, 'Раунд 3').click()
  await page.locator('.categories button').first().click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Моя новорічна загадка')
  await btn(page, 'Зберегти').click()
  await btn(page, 'Раунд 1').click()
  await page.getByText('Нащо мені ця інформація?', { exact: true }).click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/Санту та його оленів/)
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue(/разом із печивом/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Молоко.')
  await btn(page, '400').click()
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Мій варіант')
  await btn(page, 'Зберегти').click()
  await page.getByText('Хо-хо-холівуд', { exact: true }).click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/деталі різдвяних фільмів/)
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue(/хотів купити/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Зубну щітку.')
  await btn(page, '400').click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Власне запитання про кіно')
  await btn(page, 'Зберегти').click()
  await page.getByText('Новорічний треш', { exact: true }).click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/новорічні подарунки/)
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue(/вимкнули світло/)
  await btn(page, '400').click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Моя версія запитання')
  await btn(page, 'Зберегти').click()
  await page.getByText('Що в роті - те і свято', { exact: true }).click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/вгадайте страву або продукт/)
  const prompt = page.getByPlaceholder('Текст запитання')
  await expect(prompt).toHaveValue(/Волині/)
  await btn(page, '400').click()
  await expect(prompt).toHaveValue(/На Новий рік в Іспанії/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Моя власна відповідь')
  await btn(page, '600').click()
  await expect(prompt).toHaveValue(/свині в ковдрах/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('У бекон.')
  await btn(page, '800').click()
  await expect(prompt).toHaveValue(/куполо/)
  await btn(page, '1000').click()
  await expect(prompt).toHaveValue(/Вінниччини/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Холодець.')
  await btn(page, 'Зберегти').click()
  await page.getByText('Кіно з AliExpress', { exact: true }).click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/на AliExpress продають фільми/)
  await expect(prompt).toHaveValue(/дівчина Белла/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue(/Сутінки/)
  await btn(page, '400').click()
  await expect(prompt).toHaveValue('Мій власний опис товару')
  await btn(page, 'Зберегти').click()
  await page.getByText('Караоке для тих, хто не знає англійської', { exact: true }).click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/Google Перекладачі/)
  await expect(prompt).toHaveValue(/Одного разу вкушений/)
  await capture(page, 'song-editor')
  await btn(page, '400').click()
  await expect(prompt).toHaveValue('Моє власне запитання')
  await btn(page, '600').click()
  await expect(prompt).toHaveValue(/погода назовні/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Моя відповідь')
  await btn(page, '1000').click()
  await expect(prompt).toHaveValue(/Слухайте, як дзвони — ніжні срібні дзвони/)
})

async function loadTwoBoardDraft(page: Page) {
  await page.goto('/#christmas')
  await btn(page, 'Раунд 3').click()
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.christmasDraft)
    draft.version = 4
    draft.count = 2
    draft.quiz.rounds.splice(1, 1)
    for (const category of draft.quiz.rounds[1]) {
      for (const q of category.questions) q.value = (q.value / 400) * 300
    }
    localStorage.christmasDraft = JSON.stringify(draft)
  })
}

test('Two-board drafts gain the middle round once and keep edited questions and custom prices', async ({
  page,
}) => {
  await loadTwoBoardDraft(page)
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.christmasDraft)
    draft.quiz.rounds[1][0].questions[1].text = 'Власний ребус'
    draft.quiz.rounds[1][1].questions[0].value = 375
    localStorage.christmasDraft = JSON.stringify(draft)
  })
  for (let i = 0; i < 2; i++) {
    await page.reload()
    await expect(page.locator('.round-tabs button')).toHaveCount(3)
    await btn(page, 'Раунд 2').click()
    await expect(page.locator('.categories strong').first()).toHaveText('Автомобільні анаграми')
    await btn(page, 'Раунд 3').click()
    await expect(page.locator('.categories small').nth(1)).toHaveText('375 · 600 · 900 · 1200 · 1500')
    await page.locator('.categories button').first().click()
    await btn(page, '800').click()
    await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Власний ребус')
  }
})

test('Saved Threads and poster clues change prices once, including edited text', async ({ page }) => {
  await loadTwoBoardDraft(page)
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.christmasDraft)
    draft.version = 2
    const round = draft.quiz.rounds[1]
    for (const [category, a, b] of [
      [4, 0, 2],
      [5, 2, 4],
    ]) {
      const questions = round[category].questions
      const first = questions[a]
      const second = questions[b]
      questions[a] = { ...second, value: first.value }
      questions[b] = { ...first, value: second.value }
    }
    const old = round[4].questions[0]
    old.text = old.text.replace(/^.+/, 'Що відповіли Шевченку?')
    round[5].questions[4].text = 'Мій постер'
    localStorage.christmasDraft = JSON.stringify(draft)
  })
  for (let i = 0; i < 2; i++) {
    await page.reload()
    await btn(page, 'Раунд 3').click()
    await page.getByText('Тредс, неси мене').click()
    const image = page.locator('.media img')
    await expect(image).toHaveAttribute('src', '/pictures/thread-c.png')
    await btn(page, '1200').click()
    await expect(image).toHaveAttribute('src', '/pictures/thread-a.png')
    await expect(page.getByPlaceholder('Текст запитання')).toHaveValue(/^Що відповіла «Укрзалізниця»/)
    await btn(page, 'Закрити').click()
    await page.getByText('Пісня за постером').click()
    await btn(page, '1200').click()
    await expect(image).toHaveAttribute('src', '/pictures/lyrics-e.jpg')
    await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Мій постер')
    await btn(page, '2000').click()
    await expect(image).toHaveAttribute('src', '/pictures/lyrics-c.jpg')
    await btn(page, 'Закрити').click()
  }
})

test('Saved New Year boards get revised clues and pictures without losing edits', async ({ page }) => {
  await loadTwoBoardDraft(page)
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.christmasDraft)
    const round = draft.quiz.rounds[1]
    draft.version = 1
    round.push({
      name: 'Бренди у Threads',
      description:
        'Я прочитаю допис із Threads і чотири варіанти відповіді. Вгадайте, який коментар справді залишив бренд. Назвіть літеру або саму репліку.',
      questions: [
        {
          value: 300,
          text: 'У Threads з’явився допис «Борітеся — поборете».\n\nЩо саме відповіла компанія «Укрзалізниця»?\n\nА. Купуйте — доїдете.\nБ. Їдьте — приїдете.\nВ. Бронюйте — не запізнюйтесь.\nГ. Чекайте — дочекаєтесь.',
          answer: 'Б. Їдьте — приїдете.',
        },
      ],
    })
    round[4].name = 'Де так святкують?'
    round[4].questions[0] = {
      value: 300,
      text: 'У новорічному дрескоді — біле. Опівночі на пляжі Копакабана ми зайшли в океан і перестрибнули сім хвиль. У якій країні я зустрів Новий рік із мокрими штаньми?',
      answer: 'Бразилія. Копакабана — пляж у Ріо-де-Жанейро. На щастя перестрибують сім хвиль.',
    }
    round[4].questions[1].text = 'Власний допис'
    const heroes = round[0]
    heroes.description =
      'Кожна послідовність емодзі описує героя різдвяного фільму. Назвіть і героя, і фільм.'
    heroes.questions[1] = {
      value: 600,
      text: 'Назвіть персонажа й фільм.\n\n💚 🏔️ 🐕 🛷 🎄 🏘️',
      answer: 'Ґрінч із «Як Ґрінч украв Різдво». Зарахуйте й мультфільм «Ґрінч». Пес Макс тягне сани.',
    }
    heroes.questions[2].text = 'Мій власний ребус'
    heroes.questions[4] = {
      value: 1500,
      text: 'Назвіть персонажа й фільм.\n\n💰 🕯️ ⛓️ 🕰️ 👻👻👻',
      answer:
        'Ебенезер Скрудж із «Різдвяної історії» Дікенса. Спершу приходить Марлі в ланцюгах, за ним — три духи Різдва. Прийміть «Скрудж» і назву будь-якої екранізації цієї історії.',
    }
    const speeches = round[1]
    speeches.description =
      'Ви побачите кадр із новорічного звернення президента України. Я зачитаю уривок, а ви скажіть, який рік настав опівночі.'
    speeches.questions[1] = {
      value: 600,
      text: 'Який рік зустрічали опівночі?\n\n«Днями разом із благою вістю про народження Спасителя Україна отримає довгоочікуваний Томос – грамоту від Вселенського Патріархату.»',
      answer:
        '2019 рік. Петро Порошенко, 31 грудня 2018 року. Об’єднавчий собор відбувся в грудні, а вручення Томосу ще попереду.',
      image: '/pictures/flag.svg',
    }
    speeches.questions[4] = {
      value: 1500,
      text: 'Який рік зустрічали опівночі?\n\n«Україна була єдиною у радості, коли здобула перемогу у праві прийняти Євро-2012.»',
      answer:
        '2008 рік. Віктор Ющенко, 31 грудня 2007 року. У 2007 році Україна та Польща здобули право провести чемпіонат. У цитаті звучить рік турніру.',
      image: '/pictures/greeting-e.jpg',
    }
    round[2].name = 'Настілки на одну зірку'
    delete round[2].description
    round[3].name = 'Колядки в робочому чаті'
    round[3].description = 'Мій вступ для ведучого'
    round[3].questions[1] = {
      value: 600,
      text: 'Відділ закупівель просить уточнити заявку на банкет. Чому замість скатертин замовили килими? І чому в списку гостей три свята й жодного прізвища? Назвіть колядку.',
      answer:
        '«Добрий вечір тобі, пане господарю». У гості йдуть три свята — Різдво, Василя й Водохреще.',
    }
    round[3].questions[3] = {
      value: 1200,
      text: 'Сценарій корпоративу погоджено. Вокал доручили крилатим, інструменти — працівникам тваринництва, вітальне слово — монархам. Які два відділи спільно святкують у назві колядки?',
      answer:
        'Небо і земля. Зарахуйте «Небо і земля нині торжествують». Ангели співають, пастирі грають, царі вітають.',
    }
    round[3].questions[4].text = 'Моя власна казка'
    round[4].description = ''
    const reviews = round[2].questions
    reviews[0].text = 'Мій власний відгук'
    reviews[4] = {
      value: 1500,
      text: '★☆☆☆☆\n\n«Мене попросили описати картинку. Усі до одного зрозуміли, що я мав на увазі. Мені дали нуль. Тепер намагаюся говорити, як мій тато після третього тосту. Кролик нарешті зрушив.»',
      answer:
        '«Діксіт» (Dixit). Оповідач не отримує балів, якщо його картку знайшли всі або ніхто. Рахунок ведуть фігурками кроликів.',
    }
    reviews[1] = {
      value: 600,
      text: '★☆☆☆☆\n\n«За столом шестеро дорослих людей. Я вперше за вечір вчасно замовк. За це мені видали ще дві карти. А кажуть, мовчання — золото.»',
      answer:
        'UNO («Уно»). Коли залишається одна карта, треба вигукнути «Уно!». Якщо суперники вчасно помітили мовчання, доведеться взяти дві карти.',
    }
    reviews[2] = {
      value: 900,
      text: '★☆☆☆☆\n\n«Будували всією родиною. Кожен крав матеріали з нижніх поверхів і добудовував собі пентхаус. Коли приїхала експертиза, винним чомусь визнали останнього.»',
      answer:
        '«Дженга» (Jenga, «Вежа»). Брусок витягають знизу й кладуть нагору. Програє той, у чий хід вежа падає.',
    }
    round[5] = {
      name: 'Задачки Таємного Санти',
      questions: [
        {
          value: 300,
          text: 'Санта купив навушники й чохол за 1 100 грн. Навушники на 1 000 грн дорожчі за чохол. Скільки коштує чохол? Бухгалтер уже відхилив один дуже популярний варіант.',
          answer: '50 грн. Навушники коштують 1 050 грн. Разом 1 100 грн, різниця — 1 000 грн.',
        },
        { value: 600, text: 'Моє запитання', answer: 'Моя відповідь', image: '/pictures/flag.svg' },
      ],
    }
    round.reverse()
    localStorage.christmasDraft = JSON.stringify(draft)
  })
  await page.reload()
  await btn(page, 'Раунд 3').click()
  await expect(page.locator('.categories button strong').first()).toHaveText('Пісня за постером')
  await page.locator('.categories button').first().click()
  await expect(page.locator('.media .lyrics-art img')).toHaveAttribute('src', '/pictures/lyrics-a.jpg')
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/образи з тексту/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue(/Гуси/)
  await btn(page, '800').click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Моє запитання')
  await expect(page.locator('.media img')).toHaveAttribute('src', '/pictures/flag.svg')
  await expect(page.locator('.media .title-cover')).toHaveCount(0)
  await btn(page, 'Зберегти').click()
  await page.getByText('З яким роком вітали?').click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/та підказку/)
  await btn(page, '800').click()
  await expect(page.locator('.media img')).toHaveAttribute('src', '/pictures/flag.svg')
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue(/^2019 рік/)
  await btn(page, '2000').click()
  await expect(page.locator('.media img')).toHaveAttribute('src', '/pictures/greeting-h.jpg')
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue(/^1992 рік/)
  await btn(page, 'Зберегти').click()
  await page.getByText('Казки в робочому чаті').click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue('Мій вступ для ведучого')
  await btn(page, '800').click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue(/^Акт про нещасний випадок/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Рукавичка')
  await btn(page, '1600').click()
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Ріпка')
  await btn(page, '2000').click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Моя власна казка')
  await btn(page, 'Зберегти').click()
  await expect(page.locator('.categories small')).toHaveCount(6)
  await expect(page.getByText('Бренди у Threads')).toHaveCount(0)
  await page.getByText('Тредс, неси мене').click()
  await expect(page.locator('.media img')).toHaveAttribute('src', '/pictures/thread-c.png')
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue(
    'А. Запросити на боулінг або на ковзанку.',
  )
  await btn(page, '1200').click()
  await expect(page.locator('.media .thread-mask')).toBeVisible()
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Б. Їдьте — приїдете.')
  await btn(page, '800').click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Власний допис')
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue('')
  await btn(page, 'Зберегти').click()
  await page.getByText('Настолки на 1 зірку').click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/відгук на одну зірку/)
  const key = page.getByPlaceholder('Відповідь для ведучого')
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Мій власний відгук')
  await btn(page, '800').click()
  await expect(key).toHaveValue('Catan')
  await btn(page, '1200').click()
  await expect(key).toHaveValue('EXIT. Зникнення Холмса')
  await btn(page, '2000').click()
  await expect(key).toHaveValue('Манчкін')
  await btn(page, 'Зберегти').click()
  await page.getByText('Кіногерої в емодзі').click()
  await expect(page.getByLabel('Опис для ведучого')).toHaveValue(/шість емодзі/)
  await btn(page, '800').click()
  await expect(key).toHaveValue(/^Барбі/)
  await btn(page, '1200').click()
  await expect(page.getByPlaceholder('Текст запитання')).toHaveValue('Мій власний ребус')
  await btn(page, '2000').click()
  await expect(key).toHaveValue(/^Віллі Вонка/)
  await btn(page, 'Зберегти').click()
  await page.getByText('Тредс, неси мене').click()
  await expect(key).toHaveValue('А. Запросити на боулінг або на ковзанку.')
  page.once('dialog', (dialog) => dialog.accept())
  await btn(page, 'Видалити категорію').click()
  await page.reload()
  await btn(page, 'Раунд 3').click()
  await expect(page.locator('.categories small')).toHaveCount(5)
  await expect(page.getByText('Тредс, неси мене')).toHaveCount(0)
})

function tone(hz: number, seconds: number) {
  const n = 22050 * seconds
  const wav = Buffer.alloc(44 + 2 * n)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(22050, 24)
  wav.writeUInt32LE(44100, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++)
    wav.writeInt16LE(Math.round(6000 * Math.sin((2 * Math.PI * hz * i) / 22050)), 44 + i * 2)
  return { name: 'test-' + hz + '.wav', mimeType: 'audio/wav', buffer: wav }
}

test('Music uses two hints and a reveal, host-only playback, live scores, requests and freezes', async ({
  page: host,
  browser,
  baseURL,
}) => {
  test.setTimeout(70000)
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL }
  const a = await browser.newPage(phone),
    b = await browser.newPage(phone)
  const errors: string[] = [],
    audioRequests: string[] = []
  await trackBuzzes(host)
  for (const p of [host, a, b]) p.on('pageerror', (err) => errors.push(err.message))
  for (const p of [a, b])
    p.on('request', (r) => {
      if (r.url().includes('/api/audio') || r.url().includes('/buzz-')) audioRequests.push(r.url())
    })
  host.on('dialog', (d) => d.accept())
  await host.setViewportSize({ width: 1366, height: 800 })
  await host.goto('/')
  await capture(host, 'picker')
  await btn(host, 'Вгадай пісню за 1 секунду').click()
  await expect(host.getByRole('heading', { name: 'Плейлист', exact: true })).toBeVisible()
  await btn(host, 'Новий плейлист').click()
  await capture(host, 'music-editor')
  await host.getByPlaceholder('Назва, яку побачать після відповіді').fill('Музична відповідь')
  const files = host.locator('input[type=file]')
  await expect(files).toHaveCount(3)
  await expect(host.locator('.clip-row b')).toHaveText(['Складний', 'Легкий', 'Розкриття'])
  await files.nth(2).setInputFiles({ ...tone(900, 1), buffer: Buffer.from('broken') })
  await expect(host.getByRole('alert')).toContainText('Не вдалося відкрити аудіо')
  for (const [i, seconds] of [2.5, 0.5, 4].entries()) {
    const saved = host.waitForResponse(
      (r) => r.url().endsWith('/api/audio') && r.request().method() === 'POST',
    )
    await files.nth(i).setInputFiles(tone(300 + i * 100, seconds))
    const { hash } = await (await saved).json()
    const wav = await (await host.request.get('/api/audio/' + hash)).body()
    expect(wav.length).toBe(44 + 44100 * 4 * seconds)
    await expect(host.getByText('test-' + (300 + i * 100) + '.wav')).toBeVisible()
  }
  await host.reload()
  await expect(host.getByText('2,5 с', { exact: true })).toBeVisible()
  await expect(host.getByText('0,5 с', { exact: true })).toBeVisible()
  await expect(btn(host, 'Прослухати · Складний')).toBeVisible()
  await host.setViewportSize({ width: 360, height: 760 })
  await capture(host, 'song-editor-mobile')
  await host.setViewportSize({ width: 1366, height: 800 })
  await btn(host, 'Прослухати · Складний').click()
  await expect(btn(host, 'Зупинити · Складний')).toBeVisible()
  await btn(host, 'Додати 2 демопісні').click()
  await expect(host.getByText('Готово 3 з 3')).toBeVisible()
  await capture(host, 'music-songs')
  await btn(host, 'Створити кімнату').click()
  const code = await host.locator('.invite strong').innerText()
  await a.goto('/')
  await capture(a, 'picker-mobile')
  await btn(a, 'Приєднатися за кодом').tap()
  await a.getByPlaceholder('Введіть код гри').fill(code)
  await a.getByPlaceholder('Введіть своє ім’я').fill('Оля')
  await btn(a, 'Приєднатися').tap()
  await enter(b, code, 'Іван')
  await expect(host.getByText('Гравці (2)')).toBeVisible()
  await btn(host, 'Почати гру').click()
  await expect(btn(a, 'Чекайте уривок')).toBeDisabled()
  await expect(host.locator('.deck-buttons button')).toHaveCount(2)
  await expect(host.locator('.deck-buttons b')).toHaveText(['2 бали', '1 бал'])
  await expect(btn(host, 'Відкрити уривок 2')).toBeDisabled()
  await expect(btn(host, 'Відкрити уривок 1')).toBeEnabled()
  await host.setViewportSize({ width: 360, height: 760 })
  await capture(host, 'song-host-mobile')
  await host.setViewportSize({ width: 1366, height: 800 })
  await capture(host, 'music-ready')
  await btn(host, 'Відкрити уривок 1').click()
  await expect(btn(host, 'Зупинити звук')).toBeVisible()
  const playingSince = Date.now()
  await expect(btn(a, 'Відповісти')).toBeEnabled()
  await expect(a.getByText('Музична відповідь')).toHaveCount(0)
  await capture(a, 'music-buzz')
  await expect(btn(host, 'Зупинити звук')).toHaveCount(0)
  expect(Date.now() - playingSince).toBeGreaterThan(1900)
  await btn(a, 'Відповісти').tap()
  await btn(b, 'Перевірити час').tap()
  await expect(b.locator('.my-score small')).toHaveText(/^\+\d+,\d{3} с$/)
  await expect(btn(host, 'Правильно +2')).toBeVisible()
  await capture(host, 'music-judge')
  expect(await buzzes(host)).toHaveLength(1)
  await capture(b, 'music-late')
  await btn(host, 'Скасувати натискання').click()
  await expect(btn(b, 'Відповісти')).toBeEnabled()
  await btn(a, 'Відповісти').tap()
  await btn(host, 'Неправильно').click()
  await expect(btn(a, 'Спробу використано')).toBeDisabled()
  await expect(btn(b, 'Відповісти')).toBeEnabled()
  await a.reload()
  await expect(btn(a, 'Спробу використано')).toBeDisabled()
  await btn(host, 'Повторити уривок 1').click()
  await expect(btn(host, 'Зупинити звук')).toBeVisible()
  await expect(btn(a, 'Спробу використано')).toBeDisabled()
  await a.getByRole('button', { name: /Ще уривок/ }).tap()
  await b.getByRole('button', { name: /Ще уривок/ }).tap()
  await expect(host.locator('.requests')).toContainText('2 / 2')
  await capture(a, 'music-frozen')
  await btn(host, 'Відкрити уривок 2').click()
  await expect(btn(a, 'Відповісти')).toBeEnabled()
  await expect(a.getByRole('button', { name: /Ще уривок/ })).toHaveCount(0)
  await expect(a.locator('.now-playing')).toContainText('Уривок 2 · 1 бал')
  await btn(host, 'Повторити уривок 1').click()
  await expect(a.locator('.now-playing')).toContainText('Уривок 1 · 1 бал')
  await btn(a, 'Відповісти').tap()
  await btn(host, 'Правильно +1').click()
  await expect(a.getByText('Музична відповідь')).toBeVisible()
  await expect(a.locator('.my-score b')).toHaveText('1')
  await expect(btn(host, 'Зупинити звук')).toBeVisible()
  await capture(host, 'music-solved')
  await capture(a, 'music-answer')
  await btn(host, 'Зупинити звук').click()
  await btn(host, 'Повторити відповідь').click()
  await expect(btn(host, 'Зупинити звук')).toBeVisible()
  await btn(host, 'Наступна пісня').click()
  await expect(btn(a, 'Чекайте уривок')).toBeDisabled()
  await host.reload()
  await btn(host, 'Відкрити уривок 1').click()
  await btn(host, 'Розкрити без балів').click()
  await expect(b.getByText('Jingle Bells')).toBeVisible()
  await expect(b.getByText('Пісню розкрито без балів')).toBeVisible()
  await btn(host, 'Наступна пісня').click()
  await btn(host, 'Відкрити уривок 1').click()
  await expect(b.locator('.now-playing')).toContainText('Уривок 1 · 2 бали')
  await btn(b, 'Відповісти').tap()
  await btn(host, 'Правильно +2').click()
  await btn(host, 'Підсумки гри').click()
  await expect(host.locator('.music-scores b')).toHaveText(['2', '1'])
  await expect(b.locator('.my-score b')).toHaveText('2')
  await btn(host, 'Зіграти ще раз').click()
  await expect(btn(host, 'Почати гру')).toBeEnabled()
  expect(audioRequests).toEqual([])
  expect(errors).toEqual([])
  await a.close()
  await b.close()
})

test('Legacy music drafts keep the hard, easy and reveal clips', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.musicDraft = JSON.stringify([
      {
        title: 'Пісня',
        clips: ['hard', 'medium', 'easy', 'reveal'].map((name, i) => ({
          name,
          duration: i + 1,
          hash: 'a'.repeat(64),
        })),
      },
    ])
  })
  await btn(page, 'Вгадай пісню за 1 секунду').click()
  await expect(page.locator('.clip-row small')).toHaveText(['1 с · hard', '3 с · easy', '4 с · reveal'])
  await page.getByPlaceholder('Назва, яку побачать після відповіді').fill('Нова назва')
  await page.reload()
  await expect(page.getByPlaceholder('Назва, яку побачать після відповіді')).toHaveValue('Нова назва')
  await expect(page.locator('.clip-row small')).toHaveText(['1 с · hard', '3 с · easy', '4 с · reveal'])
  expect(await page.evaluate(() => JSON.parse(localStorage.musicDraft)[0].clips.length)).toBe(4)
})

test('Bundled music playlist supports playback, edits, restore and room creation', async ({ page }) => {
  await page.goto('/#music')
  await expect(page.getByText('Готово 21 з 21')).toBeVisible()
  await btn(page, 'Прослухати · Складний').click()
  await expect(btn(page, 'Зупинити · Складний')).toBeVisible()
  await page.getByRole('textbox').fill('Моя пісня')
  await page.reload()
  await expect(page.getByRole('textbox')).toHaveValue('Моя пісня')
  page.once('dialog', (d) => d.accept())
  await btn(page, 'Відновити стандартний плейлист').click()
  await expect(page.getByRole('textbox')).toHaveValue('Crazy Frog - Axel F')
  await btn(page, 'Створити кімнату').click()
  await expect(page.locator('.invite strong')).toBeVisible()
})

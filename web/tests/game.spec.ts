import { test, expect, type Page } from '@playwright/test'

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const capture = async (p: Page, name: string) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: test.info().outputPath(name + '.png'), fullPage: true })
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}
async function enter(p: Page, code: string, name: string) {
  await p.goto('/#join/' + code)
  await expect(p.getByPlaceholder('Введіть код гри')).toHaveValue(code)
  await p.getByPlaceholder('Введіть своє ім’я').fill(name)
  await btn(p, 'Приєднатися').click()
  await expect(p.getByText('Ви у грі!')).toBeVisible()
}

test('A host and two players play through the final', async ({ page: host, browser, baseURL }) => {
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL }
  const a = await browser.newPage(phone),
    b = await browser.newPage(phone)
  const errors: string[] = []
  for (const page of [host, a, b]) page.on('pageerror', (err) => errors.push(err.message))
  await host.setViewportSize({ width: 1366, height: 800 })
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
  await capture(host, 'lobby')
  await btn(host, 'Почати раунд').click()
  for (let i = 0; i < 6; i++) {
    await btn(host, 'Відкрити категорію').click()
    if (i < 5) await expect(host.locator('.revealed')).toHaveCount(i + 1)
  }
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
  await expect(btn(a, 'Чекайте старту')).toBeDisabled()
  await expect(b.getByText(answer)).toHaveCount(0)
  await btn(host, 'Запустити таймер').click()
  await capture(a, 'buzz-mobile')
  await btn(a, 'Відповісти').tap()
  await btn(b, 'Перевірити час').tap()
  await expect(b.locator('.mine')).toHaveText(/Ви \+\d+,\d{3} с/)
  await capture(host, 'judge')
  await btn(host, 'Неправильно −$600').click()
  await expect(a.getByText('Ви вже відповідали на це запитання')).toBeVisible()
  await expect(a.locator('.gamebar')).toContainText('−$600')
  await expect(b.locator('.clock')).toContainText('00:30')
  await btn(b, 'Відповісти').tap()
  await btn(host, 'Правильно +$600').click()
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
  await btn(page, 'Створити кімнату').click()
  await expect(page.locator('.invite strong')).toHaveText(/^\d{6}$/)
})

test('Server timeout, resume and multiple rounds', async ({ page: host, browser, baseURL }) => {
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
    }
    await expect(host.locator('.board section').first().locator('button')).toHaveText(
      [200, 400, 600, 800, 1000].map((n) => String(n + 1000 * (round - 1))),
    )
    if (round === 1) {
      await btn(host, 'Тварини 400').click()
      await host.locator('.prompt,.surprise-card').waitFor()
      if (await host.locator('.surprise-card').isVisible()) {
        await btn(host, 'Пропустити запитання').click()
        await btn(host, 'Тварини 800').click()
      }
      await btn(host, 'Запустити таймер').click()
      await expect(btn(player, 'Відповісти')).toBeEnabled()
      player.once('dialog', (d) => d.accept())
      await btn(player, 'Вийти').click()
      await btn(player, 'Повернутися до гри ' + code).click()
      await expect(btn(player, 'Відповісти')).toBeEnabled()
      await expect(player.getByText('Час вийшов')).toBeVisible({ timeout: 35000 })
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

test('Christmas board has 30 clues, three solo stakes and a private final', async ({
  page: host,
  browser,
  baseURL,
}) => {
  test.setTimeout(100000)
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
  await btn(host, 'Створити кімнату').click()
  const code = await host.locator('.invite strong').innerText()
  await enter(a, code, 'Катя')
  await enter(b, code, 'Денис')
  await btn(host, 'Катя').click()
  await btn(host, 'Почати раунд').click()
  for (let i = 1; i <= 6; i++) {
    await btn(host, 'Відкрити категорію').click()
    await expect(host.locator('.revealed')).toHaveCount(i)
  }
  await expect(a.locator('.board button:enabled')).toHaveCount(30)
  await expect(a.locator('.board h3')).toHaveText([
    'Новорічний треш',
    'Кіно, яке ми всі бачили',
    'Абсурдна ерудиція',
    'Новорічні пісні (прямий переклад)',
    'Кіно з AliExpress',
    'Свята на смак',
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
    ['Маріса Наранхо', '12 виноградин'],
    ['Ванкувера', 'Мандарин'],
    ['Вінниччини', 'Холодець зі свинячих ніжок'],
    ['Метрополітен-музею', 'Вінегрет і оцет'],
  ]
  const harderAnswers = [
    ['Корок', 'Санта-Клаус', 'Нью-Йорк і куля'],
    ['Титанік', 'Матриця', 'Назад у майбутнє'],
    ['Венера', 'Коалу', 'Ейфелева вежа'],
    songs.slice(2),
    ['Гаррі Поттер і філософський камінь', '«Ельф»', 'Міцний горішок'],
  ]
  async function checkClue(index: number) {
    await expect(a.locator('.buzz')).toBeInViewport()
    if (index === 23 || index >= 25) {
      const prompt = a.locator('.prompt h2')
      await expect(prompt).toContainText(index === 23 ? 'Детектор підробок' : food[index - 25][0])
      await expect(prompt).not.toContainText(/ельф|кутя|виноград|мандарин|холодець|вінегрет|оцет/i)
      await capture(a, index === 23 ? 'elf-mobile' : 'food-mobile-' + (index - 24) * 200)
    }
    if (index === 24) await capture(a, 'film-mobile')
    if (index < 15 || index > 19) return
    const lines = a.locator('.prompt.verse h2')
    await expect(lines).toBeVisible()
    const text = await lines.innerText()
    expect(text.split('\n').length).toBeGreaterThanOrEqual(4)
    expect(text).not.toMatch(
      /Минулого Різдва|Дзеленчіть, дзвони|хочу на Різдво|з новим роком|колядка дзвонів|щедрик/i,
    )
    for (const name of songs) expect(text).not.toContain(name)
    await expect(host.locator('.prompt.verse h2')).toHaveText(text)
    if (index === 15) {
      expect(text).toContain('Одного разу вкушений')
      expect(text).toContain('ти б знову мене обдурив')
      await capture(host, 'song-host')
      await capture(a, 'song-mobile')
    }
    if (index === 18) await capture(a, 'abba-mobile')
  }
  let surprises = 0
  for (let i = 0; i < 30; i++) {
    await host.locator('.board button').nth(i).click()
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
      const value = surprises === 1 ? 721 : surprises === 2 ? 1 : 1000
      await a.getByPlaceholder('Ваша сума').fill(String(value))
      await btn(a, 'Відкрити запитання').tap()
      await expect(b.locator('.prompt')).toBeVisible()
      await checkClue(i)
      await expect(btn(a, 'Чекайте старту')).toBeDisabled()
      await btn(host, 'Запустити таймер').click()
      await expect(btn(a, 'Відповісти')).toBeEnabled()
      await expect(b.locator('.buzz')).toHaveCount(0)
      if (surprises === 1) await capture(b, 'spectator-phone')
      await btn(a, 'Відповісти').tap()
      await btn(
        host,
        (surprises === 1 ? 'Неправильно −$' : 'Правильно +$') + value.toLocaleString('uk-UA'),
      ).click()
      await expect(a.locator('.gamebar')).toContainText(['', '−$721', '−$720', '$280'][surprises])
    } else {
      await checkClue(i)
      await btn(host, 'Пропустити').click()
    }
    await expect(host.locator('.answer')).toBeVisible()
    if (i >= 25) {
      await expect(host.locator('.answer')).toContainText(food[i - 25][1])
    } else if (i % 5 >= 2) {
      await expect(host.locator('.answer')).toContainText(harderAnswers[Math.floor(i / 5)][(i % 5) - 2])
    }
    if (i < 29) await btn(host, 'До поля').click()
  }
  expect(surprises).toBe(3)
  await btn(host, 'До фіналу').click()
  await expect(a.locator('.topic')).toContainText('Гаррі Поттера')
  for (const p of [a, b]) {
    await btn(p, 'Поставити максимум').click()
    await btn(p, 'Підтвердити ставку').click()
  }
  await expect(host.locator('.done')).toHaveCount(2)
  await btn(host, 'Показати запитання').click()
  await expect(a.locator('.prompt')).toContainText('анонімний пакунок')
  await expect(a.getByText(/Дамблдор/)).toHaveCount(0)
  await capture(a, 'final-phone')
  await host.goto('/#create')
  await expect(btn(host, 'Раунд 2')).toBeVisible()
  expect(errors).toEqual([])
  await a.close()
  await b.close()
})

test('Christmas revisions upgrade stock clues while preserving host edits in saved drafts', async ({
  page,
}) => {
  await page.goto('/#christmas')
  await page.locator('.categories').waitFor()
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.christmasDraft)
    const questions = draft.quiz.rounds[0][3].questions
    questions[0].text = '«Минулого Різдва я дав тобі своє серце». Назвіть пісню англійською.'
    questions[1].text = 'Моє власне запитання'
    questions[2].text =
      '«О, погода назовні є жахливою, але вогонь такий чудовий». Яка англійська назва пісні?'
    questions[2].answer = 'Моя відповідь'
    const food = draft.quiz.rounds[0][5].questions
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
    draft.quiz.rounds[0].reverse()
    localStorage.christmasDraft = JSON.stringify(draft)
  })
  await page.reload()
  await page.locator('.categories button').first().click()
  const prompt = page.getByPlaceholder('Текст запитання')
  await expect(prompt).toHaveValue(/Волині/)
  await btn(page, '400').click()
  await expect(prompt).toHaveValue(/На Новий рік в Іспанії/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Моя власна відповідь')
  await btn(page, '600').click()
  await expect(prompt).toHaveValue(/Ванкувера/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue(/^Мандарин/)
  await btn(page, '800').click()
  await expect(prompt).toHaveValue(/куполо/)
  await btn(page, 'Зберегти').click()
  await page.locator('.categories button').nth(2).click()
  await expect(prompt).toHaveValue(/Одного разу вкушений/)
  await capture(page, 'song-editor')
  await btn(page, '400').click()
  await expect(prompt).toHaveValue('Моє власне запитання')
  await btn(page, '600').click()
  await expect(prompt).toHaveValue(/погода назовні/)
  await expect(page.getByPlaceholder('Відповідь для ведучого')).toHaveValue('Моя відповідь')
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

test('Music uses four files, host-only playback, live scores, requests and freezes', async ({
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
  for (const p of [host, a, b]) p.on('pageerror', (err) => errors.push(err.message))
  for (const p of [a, b])
    p.on('request', (r) => {
      if (r.url().includes('/api/audio')) audioRequests.push(r.url())
    })
  host.on('dialog', (d) => d.accept())
  await host.setViewportSize({ width: 1366, height: 800 })
  await host.goto('/')
  await capture(host, 'picker')
  await btn(host, 'Вгадай пісню за 1 секунду').click()
  await expect(host.getByText('Плейлист')).toBeVisible()
  await capture(host, 'music-editor')
  await host.getByPlaceholder('Назва, яку побачать після відповіді').fill('Музична відповідь')
  const files = host.locator('input[type=file]')
  await files.nth(3).setInputFiles({ ...tone(900, 1), buffer: Buffer.from('broken') })
  await expect(host.getByRole('alert')).toContainText('Не вдалося відкрити аудіо')
  for (const [i, seconds] of [2.5, 0.5, 3, 4].entries()) {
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
  await expect(btn(host, 'Правильно +3')).toBeVisible()
  await capture(host, 'music-judge')
  await capture(b, 'music-late')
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
  await btn(host, 'Повторити уривок 1').click()
  await expect(a.locator('.now-playing')).toContainText('Уривок 1 · 2 бали')
  await btn(a, 'Відповісти').tap()
  await btn(host, 'Правильно +2').click()
  await expect(a.getByText('Музична відповідь')).toBeVisible()
  await expect(a.locator('.my-score b')).toHaveText('2')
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
  for (const n of [1, 2, 3]) await btn(host, 'Відкрити уривок ' + n).click()
  await expect(b.locator('.now-playing')).toContainText('Уривок 3 · 1 бал')
  await btn(b, 'Відповісти').tap()
  await btn(host, 'Правильно +1').click()
  await btn(host, 'Підсумки гри').click()
  await expect(host.locator('.music-scores b')).toHaveText(['2', '1'])
  await expect(b.locator('.my-score b')).toHaveText('1')
  await btn(host, 'Зіграти ще раз').click()
  await expect(btn(host, 'Почати гру')).toBeEnabled()
  expect(audioRequests).toEqual([])
  expect(errors).toEqual([])
  await a.close()
  await b.close()
})

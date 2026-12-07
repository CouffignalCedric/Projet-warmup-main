const { test, expect } = require('@playwright/test')

async function mockAudio(page) {
  await page.addInitScript(() => {
    window.audioCalls = []
    HTMLMediaElement.prototype.play = function () {
      if (!this.muted) window.audioCalls.push(this.currentSrc || this.src)
      if (this.src.includes('watch_the_gate.mp3')) {
        queueMicrotask(() => this.dispatchEvent(new Event('ended')))
      }
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {}
  })
}

async function advance(page, seconds) {
  for (let i = 0; i < seconds; i++) await page.clock.runFor(1000)
}

test('chargement, ressources visuelles et navigation dans les cinq routines', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /WARMUP 2.0 BMX RACING/ })).toBeVisible()
  for (const [tab, panel] of [
    ['CLASS.', 'classique'], ['ROUT. A', 'routineA'], ['ROUT. B', 'routineB'],
    ['ROUT. C', 'routineC'], ['ROUT. D', 'routineD']
  ]) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await expect(page.locator(`#${panel}`)).toBeVisible()
    await expect(page.locator(`#${panel} .card`)).toHaveCount(4)
  }
  for (const resource of ['/start.webp', '/ralenti.webp', '/end.webp', '/watch_the_gate.mp3', '/manifest.webmanifest']) {
    const response = await page.request.get(resource)
    expect(response.ok(), resource).toBeTruthy()
    expect((await response.body()).length, resource).toBeGreaterThan(100)
  }
  expect(errors).toEqual([])
})

for (const [tab, panel] of [
  ['CLASS.', 'classique'], ['ROUT. A', 'routineA'], ['ROUT. B', 'routineB'],
  ['ROUT. C', 'routineC'], ['ROUT. D', 'routineD']
]) {
  test(`les deux séries et les deux tâches démarrent dans ${tab}`, async ({ page }) => {
    await mockAudio(page)
    await page.clock.install()
    await page.goto('/')
    await page.getByRole('button', { name: tab, exact: true }).click()
    const cards = page.locator(`#${panel} .card`)
    for (const index of [0, 3]) {
      await cards.nth(index).locator('.btn-check-list').click()
      await expect(page.locator('#timerLabel')).toContainText('EN COURS')
      await expect(cards.nth(index).locator('.btn-check-list')).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('button', { name: /RESET/ }).click()
    }
    for (const index of [1, 2]) {
      await cards.nth(index).locator('.reps-grid button').first().click()
      await expect(page.locator('#timerLabel')).toContainText('À FOND')
      await advance(page, 15)
      await page.getByRole('button', { name: /RESET/ }).click()
      await expect(page.locator('#timerLabel')).toHaveText('Prêt')
    }
  })
}

test('tous les âges ajustent les durées et le nombre minimal de sprints', async ({ page }) => {
  await page.goto('/')
  for (const age of ['8', '9', '10', '11', '12', '13', '14', '15', '16', '17', 'elite']) {
    await page.locator('#ageSelect').selectOption(age)
    const gate = age === 'elite' ? 5 : Math.round(3 + ((Number(age) - 8) / 9) * 2)
    const sprint = age === 'elite' ? 15 : Math.round(6 + ((Number(age) - 8) / 9) * 5)
    const minSprints = age === 'elite' ? 6 : Number(age) >= 14 ? 5 : 4
    await expect(page.locator('#classique .card').nth(1).locator('.reps-grid button').first()).toHaveText(`G1 (${gate}s)`)
    await expect(page.locator('#classique .card').nth(2).locator('.reps-grid button')).toHaveCount(minSprints)
    await expect(page.locator('#classique .card').nth(2).locator('.reps-grid button').first()).toHaveText(`V1 (${sprint}s)`)
  }
})

test('réglages, nombre de répétitions et remise à zéro locale', async ({ page }) => {
  await page.goto('/')
  const card = page.locator('#classique .card').nth(1)
  await card.getByRole('button', { name: '5 min', exact: true }).click()
  await card.getByRole('button', { name: '4s', exact: true }).click()
  await expect(card.locator('.reps-grid button')).toHaveCount(5)
  await expect(card.locator('.grid-summary')).toContainText('5 min en tout • effort de 4s')
  await card.getByRole('button', { name: 'Remettre à zéro', exact: true }).click()
  await expect(card.locator('.reps-grid button')).toHaveCount(4)
  await expect(card.locator('.grid-summary')).toContainText('4 min en tout • effort de 3s')
})

test('les réglages de durée et accélération survivent au rechargement', async ({ page }) => {
  await page.goto('/')
  const card = page.locator('#classique .card').nth(1)
  await card.getByRole('button', { name: '5 min', exact: true }).click()
  await card.getByRole('button', { name: '4s', exact: true }).click()
  await page.reload()
  await expect(card.locator('.grid-summary')).toContainText('5 min en tout • effort de 4s')
})

test('remise à zéro globale restaure les réglages et tâches', async ({ page }) => {
  await mockAudio(page)
  await page.goto('/')
  const card = page.locator('#classique .card').nth(1)
  await card.getByRole('button', { name: '5 min', exact: true }).click()
  await page.getByRole('button', { name: /Pédalage facile et souple/ }).click()
  await expect(page.getByRole('button', { name: /Pédalage facile et souple/ })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Remettre tous les réglages à zéro' }).click()
  await expect(card.locator('.grid-summary')).toContainText('4 min en tout • effort de 3s')
  await expect(page.getByRole('button', { name: /Pédalage facile et souple/ })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#timerDisplay')).toHaveText('00:00')
})

test('chronomètre simple : départ, pause, reprise et reset', async ({ page }) => {
  await mockAudio(page)
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: /Pédalage facile et souple/ }).click()
  await expect(page.locator('#timerDisplay')).toHaveText('03:00')
  await advance(page, 2)
  await expect(page.locator('#timerDisplay')).toHaveText('02:58')
  await page.getByRole('button', { name: /PAUSE/ }).click()
  await advance(page, 3)
  await expect(page.locator('#timerDisplay')).toHaveText('02:58')
  await page.getByRole('button', { name: /C’EST PARTI/ }).click()
  await advance(page, 1)
  await expect(page.locator('#timerDisplay')).toHaveText('02:57')
  await page.getByRole('button', { name: /RESET/ }).click()
  await expect(page.locator('#timerDisplay')).toHaveText('00:00')
  await expect(page.locator('#timerLabel')).toHaveText('Prêt')
})

test('chronomètre simple : fin à zéro et signal de fin', async ({ page }) => {
  await mockAudio(page)
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: /C’EST PARTI/ }).click()
  await advance(page, 4)
  await expect(page.locator('#timerDisplay')).toHaveText('00:00')
  await expect(page.locator('#timerLabel')).toHaveText('Prêt')
  const calls = await page.evaluate(() => window.audioCalls)
  expect(calls.some(src => /en(?:-|\.mp3)/.test(src))).toBeTruthy()
})

test('pendant une série, le bouton reset reste utilisable dès le départ', async ({ page }) => {
  await mockAudio(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'G1 (3s)' }).click()
  await page.getByRole('button', { name: /RESET/ }).click({ timeout: 3000 })
  await expect(page.locator('#timerLabel')).toHaveText('Prêt')
})

test('reset pendant le son de départ annule un rejet tardif', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('watch_the_gate.mp3')) {
        return new Promise((resolve, reject) => { window.rejectGate = reject })
      }
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {}
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'G1 (3s)' }).click()
  await page.getByRole('button', { name: /RESET/ }).click()
  await page.evaluate(() => window.rejectGate(new Error('lecture annulée')))
  await expect(page.locator('#timerLabel')).toHaveText('Prêt')
  await expect(page.locator('#timerDisplay')).toHaveText('00:00')
})

test('série : départ, effort, repos, répétition suivante et signaux', async ({ page }) => {
  await mockAudio(page)
  await page.clock.install()
  await page.goto('/')
  const card = page.locator('#classique .card').nth(1)
  await card.getByRole('button', { name: 'G1 (3s)' }).click()
  await expect(page.locator('#timerLabel')).toContainText('À FOND')
  await expect(page.getByAltText('BMX Départ Explosif')).toBeVisible()
  await advance(page, 3)
  await expect(page.locator('#timerLabel')).toContainText('REPOS')
  await expect(page.locator('#timerDisplay')).toHaveText('00:30')
  await expect(page.getByAltText('BMX Récupération')).toBeVisible()
  await advance(page, 30)
  await expect(card.getByRole('button', { name: 'G2 (3s)' })).toHaveClass(/done/)
  await expect(page.locator('#timerLabel')).toContainText('À FOND')
  const calls = await page.evaluate(() => window.audioCalls)
  expect(calls.filter(src => src.includes('watch_the_gate.mp3')).length).toBe(2)
  expect(calls.some(src => src.includes('ralenti'))).toBeTruthy()
})

test('dernière répétition : fin de série et signal de fin', async ({ page }) => {
  await mockAudio(page)
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'G4 (3s)' }).click()
  await advance(page, 3)
  await advance(page, 30)
  await expect(page.locator('#timerLabel')).toHaveText('Prêt')
  await expect(page.getByAltText('Podium BMX Trophée')).toBeVisible()
  const calls = await page.evaluate(() => window.audioCalls)
  expect(calls.some(src => /en(?:-|\.mp3)/.test(src))).toBeTruthy()
})

test('jeu de réflexes : signal distinct du son de fin', async ({ page }) => {
  await mockAudio(page)
  await page.addInitScript(() => {
    Math.random = () => 0
    window.beepStarts = []
    const createOscillator = AudioContext.prototype.createOscillator
    AudioContext.prototype.createOscillator = function () {
      const oscillator = createOscillator.call(this)
      const start = oscillator.start.bind(oscillator)
      oscillator.start = when => {
        window.beepStarts.push({ when, at: Date.now() })
        start(when)
      }
      return oscillator
    }
  })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'ROUT. B' }).click()
  await page.getByRole('button', { name: /Lancer le jeu des bips surprises/ }).click()
  await page.evaluate(() => { window.audioCalls = [] })
  await advance(page, 9)
  expect(await page.evaluate(() => window.beepStarts.length)).toBe(0)
  await advance(page, 1)
  await expect.poll(() => page.evaluate(() => window.beepStarts.length)).toBe(2)
  await advance(page, 9)
  expect(await page.evaluate(() => window.beepStarts.length)).toBe(2)
  await advance(page, 1)
  await expect.poll(() => page.evaluate(() => window.beepStarts.length)).toBe(4)
  const starts = await page.evaluate(() => window.beepStarts)
  expect(starts[1].when - starts[0].when).toBeCloseTo(0.18)
  expect(starts[2].at - starts[0].at).toBeGreaterThanOrEqual(10000)
  const calls = await page.evaluate(() => window.audioCalls)
  expect(calls.some(src => /en(?:-|\.mp3)/.test(src))).toBeFalsy()
})

test('un échec de déverrouillage ne laisse pas les sons muets', async ({ page }) => {
  await page.addInitScript(() => {
    window.soundMuted = []
    HTMLMediaElement.prototype.play = function () {
      window.soundMuted.push(this.muted)
      if (this.muted) return Promise.reject(new Error('déverrouillage refusé'))
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {}
  })
  await page.goto('/')
  const muted = await page.evaluate(async () => {
    const audio = await import('/src/services/audioService.ts')
    await audio.unlockAudio()
    await audio.playExerciseFinished()
    return window.soundMuted
  })
  expect(muted.slice(0, 2)).toEqual([true, true])
  expect(muted.at(-1)).toBe(false)
})

test('un déverrouillage tardif ne coupe pas un signal déjà lancé', async ({ page }) => {
  await page.addInitScript(() => {
    window.unlockResolvers = []
    window.pausedSources = []
    HTMLMediaElement.prototype.play = function () {
      if (this.muted) return new Promise(resolve => window.unlockResolvers.push(resolve))
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {
      window.pausedSources.push(this.src)
    }
  })
  await page.goto('/')
  const paused = await page.evaluate(async () => {
    const audio = await import('/src/services/audioService.ts')
    window.pausedSources = []
    const unlocking = audio.unlockAudio()
    await audio.playSlowDown()
    window.unlockResolvers.forEach(resolve => resolve())
    await unlocking
    return window.pausedSources
  })
  expect(paused.some(src => /en(?:-|\.mp3)/.test(src))).toBeTruthy()
  expect(paused.some(src => src.includes('ralenti'))).toBeFalsy()
})

test('les fichiers audio utilisés sont décodables par Chromium', async ({ page }) => {
  await page.goto('/')
  const sources = await page.evaluate(async () => {
    const modules = await import('/src/services/audioService.ts')
    return { moduleLoaded: typeof modules.playSlowDown === 'function' }
  })
  expect(sources.moduleLoaded).toBeTruthy()
  for (const src of ['/watch_the_gate.mp3', '/assets/audio/en.mp3', '/assets/audio/ralenti.mp3']) {
    const result = await page.evaluate(src => new Promise(resolve => {
      const audio = new Audio(src)
      audio.onloadedmetadata = () => resolve({ duration: audio.duration })
      audio.onerror = () => resolve({ error: audio.error?.message })
      audio.load()
    }), src)
    expect(result.error, src).toBeUndefined()
    expect(result.duration, src).toBeGreaterThan(0)
  }
})

test('lecture réelle du signal de départ et passage à l’effort', async ({ page }) => {
  test.setTimeout(45000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    window.gatePlayback = []
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('watch_the_gate.mp3')) {
        this.addEventListener('ended', () => window.gatePlayback.push('ended'), { once: true })
        this.addEventListener('error', () => window.gatePlayback.push('error'), { once: true })
      }
      return play.call(this)
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'G1 (3s)' }).click()
  await expect(page.getByAltText('BMX Départ Explosif')).toBeVisible()
  await expect(page.locator('#timerLabel')).toContainText('À FOND', { timeout: 30000 })
  expect(await page.evaluate(() => window.gatePlayback)).toEqual(['ended'])
  expect(errors).toEqual([])
})

test('lecture réelle non muette des signaux de ralenti et de fin', async ({ page }) => {
  await page.addInitScript(() => {
    window.realAudioCalls = []
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('watch_the_gate.mp3')) {
        queueMicrotask(() => this.dispatchEvent(new Event('ended')))
        return Promise.resolve()
      }
      const call = { src: this.src, muted: this.muted, result: 'pending' }
      window.realAudioCalls.push(call)
      const promise = play.call(this)
      promise.then(() => { call.result = 'playing' }, () => { call.result = 'rejected' })
      return promise
    }
  })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'G4 (3s)' }).click()
  await expect(page.locator('#timerLabel')).toContainText('À FOND')
  await advance(page, 3)
  await expect.poll(async () => page.evaluate(() => window.realAudioCalls.some(call =>
    call.src.includes('ralenti') && !call.muted && call.result === 'playing'
  ))).toBeTruthy()
  await advance(page, 30)
  await expect.poll(async () => page.evaluate(() => window.realAudioCalls.some(call =>
    /en(?:-|\.mp3)/.test(call.src) && !call.muted && call.result === 'playing'
  ))).toBeTruthy()
})

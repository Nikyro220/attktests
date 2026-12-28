import { QuestionModule } from '/shared/js/questions.js'
import { recordAnswer } from '/shared/js/stats.js'
import {
    STORAGE, PATHS, INFINITE_COUNT, INFINITY_SYMBOL, DEFAULT_TEST_COUNT,
    DEFAULT_EXAM_MINUTES, DEFAULT_ANSWER_DELAY_S, MS, UI, SNOW
} from '/shared/js/shared.js'
import {
    shuffle, mulberry32, randomSeed, byId, readJSON, writeJSON, removeKey,
    isReload, animOn, formatClock
} from '/shared/js/utils.js'

const root = document.documentElement

// ---------- Параметры URL ----------

const params = new URLSearchParams(location.search)
const id = params.get('id')
const themes = params.getAll('themes')
const ids = params.getAll('ids')
const curParam = params.get('cur') || ''
const isSingle = curParam !== ''
const defaultCount = parseInt(params.get('count')) || DEFAULT_TEST_COUNT
let totalCount = isSingle ? 1 : defaultCount

const seedParam = params.get('seed')
let seed = parseInt(seedParam)
if (!Number.isFinite(seed)) seed = randomSeed()

function setSeedInUrl() {
    const p = new URLSearchParams(location.search)
    p.set('seed', seed)
    history.replaceState(null, '', `${location.pathname}?${p}`)
}

if (!seedParam && !isSingle) setSeedInUrl()

let rand = mulberry32(seed)
const STORAGE_KEY = `${STORAGE.QUIZ_STATE_PREFIX}${id}:${seed}`
const END_KEY = STORAGE_KEY + ':end'

// ---------- Состояние ----------

let group = null
let questionsPool = []
let allQuestions = []
let baseQuestions = []
let currentQuestion = null
let wrongQuestions = []
let mistakes = [] // для разбора в конце: {q, chosen, correct}
let correctCount = 0
let totalAnswered = 0
let usingWrongPool = false
let awaitingNext = false
let nextQuestionTimeout = null
let examTick = null
let expired = false
let lerpFrame = 0

// ---------- DOM (кэш) ----------

const qEl = byId('question')
const themeEl = byId('theme')
const answersEl = byId('answers')
const timerBar = byId('timerBar')
const progressBar = byId('progressBar')
const statsEl = byId('stats')
const seedBadge = byId('seedBadge')
const wrongBtn = byId('wrongBtn')
const resultEl = byId('result')

progressBar.max = 1

// ---------- Утилиты теста ----------

const isInfinite = () => totalCount >= INFINITE_COUNT

function getAnswerDelayMs() {
    const saved = parseFloat(readJSON(STORAGE.SETTINGS, {})?.delay)
    const seconds = Number.isFinite(saved) && saved > 0 ? saved : DEFAULT_ANSWER_DELAY_S
    return seconds * MS.SECOND
}

function buildPool(source, count) {
    if (isSingle) {
        const q = source.find(q => String(q.id) === curParam)
        return q ? [q] : []
    }
    if (!source.length) return []
    if (count >= INFINITE_COUNT) return shuffle(source, rand)

    const pool = []
    while (pool.length < count) pool.push(...shuffle(source, rand))
    return pool.slice(0, count)
}

function renderAnswers(q) {
    answersEl.replaceChildren(...q.shuffledAnswers(rand).map((a, index) => {
        const label = document.createElement('label')
        label.dataset.answer = a
        label.dataset.idx = index
        label.className = 'row clickable element-bg regular-border wrap'
        label.textContent = a
        label.addEventListener('click', () => pickAnswer(a))
        return label
    }))
}

function animateQuestion() {
    if (animOn('question')) {
        qEl.animate(
            [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
            { duration: 500, easing: 'ease-out' }
        )
    }
    if (animOn('flip')) {
        answersEl.querySelectorAll('label').forEach((label, i) => label.animate(
            [
                { transform: 'perspective(600px) rotateX(-90deg)', opacity: 0 },
                { transform: 'perspective(600px) rotateX(0)', opacity: 1 }
            ],
            { duration: 350, delay: i * 70, fill: 'backwards' }
        ))
    }
}

function throwConfetti() {
    const label = answersEl.querySelector('label.correct-bg')
    if (!animOn('confetti') || !label) return

    const box = label.getBoundingClientRect()
    for (let i = 0; i < UI.CONFETTI_COUNT; i++) {
        const bit = document.createElement('span')
        bit.className = 'confetti'
        bit.style.left = box.left + box.width / 2 + 'px'
        bit.style.top = box.top + box.height / 2 + 'px'
        bit.style.background = `hsl(${Math.random() * 360} 90% 60%)`
        document.body.append(bit)

        const x = (Math.random() - 0.5) * box.width
        const y = -40 - Math.random() * 120
        bit.animate([
            { translate: '0 0', rotate: '0deg', opacity: 1 },
            { translate: `${x}px ${y}px`, opacity: 1, offset: 0.4 },
            { translate: `${x * 1.3}px ${y + 220}px`, rotate: `${Math.random() * 720}deg`, opacity: 0 }
        ], { duration: 900 + Math.random() * 400, easing: 'ease-out' }).onfinish = () => bit.remove()
    }
}

function setState(label, state) {
    label.classList.remove('element-bg', 'regular-border', 'clickable')
    label.classList.add(`${state}-bg`, `${state}-border`, `${state}-color`)
}

function startTimerBar(ms) {
    timerBar.style.transition = 'none'
    timerBar.style.transform = 'scaleX(1)'
    timerBar.getBoundingClientRect()
    timerBar.style.transition = `transform ${ms}ms linear`
    timerBar.style.transform = 'scaleX(0)'
}

function resetTimerBar() {
    timerBar.style.transition = 'none'
    timerBar.style.transform = 'scaleX(0)'
}

function animateProgressBarLerp(target, alpha = 0.15) {
    cancelAnimationFrame(lerpFrame)
    if (root.classList.contains('no-anim-progress')) {
        progressBar.value = target
        return
    }
    let current = progressBar.value
    const step = () => {
        current += (target - current) * alpha
        progressBar.value = current
        lerpFrame = Math.abs(current - target) > 0.005
            ? requestAnimationFrame(step)
            : (progressBar.value = target, 0)
    }
    step()
}

function clearNextTimer() {
    if (nextQuestionTimeout) {
        clearTimeout(nextQuestionTimeout)
        nextQuestionTimeout = null
    }
}

function updateWrongBtn() {
    wrongBtn.textContent = `Повторить проблемные вопросы (${wrongQuestions.length})`
    wrongBtn.hidden = !(wrongQuestions.length && !isSingle)
}

function renderReview() {
    const box = byId('review')
    box.hidden = !mistakes.length
    box.replaceChildren()
    if (!mistakes.length) return

    const line = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text, className })
    box.append(line('h2', `Разбор ошибок (${mistakes.length})`, 'accent-color'))
    for (const m of mistakes) {
        const item = line('div', '', 'stack gap-sm element-bg regular-border review-item')
        item.append(
            line('p', m.q, 'wrap'),
            line('p', 'Ваш ответ: ' + m.chosen, 'wrong-color wrap'),
            line('p', 'Правильно: ' + m.correct, 'correct-color wrap')
        )
        box.append(item)
    }
}

// ---------- Пауза перед следующим вопросом (удержание) ----------

let nextAt = 0       // когда откроется следующий вопрос
let pausedLeft = 0   // сколько оставалось в момент паузы
let holdTimer = null

function scheduleNext(ms) {
    clearNextTimer()
    nextAt = Date.now() + ms
    nextQuestionTimeout = setTimeout(() => {
        awaitingNext = false
        loadNextFromPool()
    }, ms)
}

function pauseNext() {
    if (!awaitingNext || pausedLeft) return
    pausedLeft = Math.max(1, nextAt - Date.now())
    clearNextTimer()
    const now = `scaleX(${new DOMMatrix(getComputedStyle(timerBar).transform).a})`
    timerBar.style.transition = 'none'
    timerBar.style.transform = now
}

function resumeNext() {
    clearTimeout(holdTimer)
    if (!pausedLeft) return
    const ms = Math.max(600, pausedLeft)
    pausedLeft = 0
    if (!awaitingNext) return
    timerBar.getBoundingClientRect()
    timerBar.style.transition = `transform ${ms}ms linear`
    timerBar.style.transform = 'scaleX(0)'
    scheduleNext(ms)
}

const busy = target => !!document.querySelector('dialog[open]') || !!target.closest?.('button, a, input, select, textarea')

addEventListener('pointerdown', e => {
    if (!awaitingNext || e.button > 0 || busy(e.target)) return
    holdTimer = setTimeout(pauseNext, 150)
})
addEventListener('pointerup', resumeNext)
addEventListener('pointercancel', resumeNext) // палец начал прокручивать страницу
addEventListener('blur', resumeNext)
// долгое нажатие на телефоне не должно открывать меню
addEventListener('contextmenu', e => { if (awaitingNext) e.preventDefault() })

addEventListener('keydown', e => {
    if (busy(e.target) || e.ctrlKey || e.altKey || e.metaKey) return
    if (e.code === 'Space' && awaitingNext) {
        e.preventDefault()
        pauseNext()
        return
    }
    const label = answersEl.querySelectorAll('label')[Number(e.key) - 1]
    if (label && !e.repeat) pickAnswer(label.dataset.answer)
})
addEventListener('keyup', e => { if (e.code === 'Space') resumeNext() })

function updateStats() {
    const pct = totalAnswered ? Math.round(correctCount / totalAnswered * 100) : 0
    const wrong = totalAnswered - correctCount
    const summary = `Правильных ${correctCount}, Неправильных ${wrong}, Точность ${pct}%`

    if (isInfinite()) {
        animateProgressBarLerp(totalAnswered ? correctCount / totalAnswered : 0)
        statsEl.textContent = `${totalAnswered} - ${summary}`
    } else {
        animateProgressBarLerp(totalAnswered / totalCount)
        statsEl.textContent = `${totalAnswered} / ${totalCount} - ${summary}`
    }
}

function updateSeedBadge() {
    const qId = currentQuestion ? currentQuestion.id : '-'
    seedBadge.textContent = `Тест S${seed}Q${totalAnswered}I${qId}`
}

function resetCounters() {
    correctCount = 0
    totalAnswered = 0
    wrongQuestions = []
    mistakes = []
    renderReview()
    usingWrongPool = false
    awaitingNext = false
    updateWrongBtn()
}

// ---------- Ход теста ----------

function showFinished() {
    stopExam(true)
    qEl.textContent = UI.FINISHED
    themeEl.textContent = ''
    answersEl.innerHTML = ''
    currentQuestion = null
    byId('finishBtn').hidden = true
    renderReview()
    updateSeedBadge()
    saveState()
}

function loadNextFromPool(skipSave) {
    resetTimerBar()
    pausedLeft = 0

    if (!questionsPool.length && isInfinite() && !isSingle) {
        questionsPool = shuffle(usingWrongPool ? allQuestions : baseQuestions, rand)
    }
    if (!questionsPool.length) return showFinished()

    const q = questionsPool.pop()
    currentQuestion = q
    byId('finishBtn').hidden = isSingle
    themeEl.textContent = q.type || ''
    qEl.textContent = q.question
    renderAnswers(q)
    animateQuestion()
    updateSeedBadge()
    if (!skipSave) saveState()
}

function pickAnswer(chosen) {
    if (awaitingNext || expired) return

    const labels = answersEl.querySelectorAll('label')
    labels.forEach(l => l.classList.add('disabled'))

    const q = currentQuestion
    const hasDuplicates = q.hasDuplicateCorrect()

    labels.forEach(label => {
        const val = label.dataset.answer
        if (hasDuplicates && val === q.correct) {
            setState(label, 'unsure')
        } else {
            if (val === q.correct) setState(label, 'correct')
            if (val === chosen && val !== q.correct) setState(label, 'wrong')
        }
    })

    totalAnswered++
    recordAnswer(id, q, q.isCorrect(chosen))
    if (q.isCorrect(chosen)) {
        correctCount++
        throwConfetti()
    } else {
        if (!wrongQuestions.some(w => w.id === q.id)) wrongQuestions.push(q)
        mistakes.push({ q: q.question, chosen, correct: q.correct })
        updateWrongBtn()
    }
    updateStats()
    awaitingNext = true
    saveState()

    const delay = getAnswerDelayMs()
    startTimerBar(delay)

    pausedLeft = 0
    scheduleNext(delay)
}

function restartTest() {
    clearNextTimer()
    resetCounters()

    if (!isSingle) {
        seed = randomSeed()
        rand = mulberry32(seed)
        setSeedInUrl()
    }

    totalCount = isSingle ? 1 : defaultCount
    questionsPool = buildPool(baseQuestions, totalCount)
    updateStats()
    loadNextFromPool()
    startExam(false)
}

function restartWrong() {
    clearNextTimer()
    if (!wrongQuestions.length || isSingle) return

    correctCount = 0
    totalAnswered = 0
    totalCount = wrongQuestions.length
    allQuestions = [...wrongQuestions]
    usingWrongPool = true
    awaitingNext = false
    wrongQuestions = []
    mistakes = []
    renderReview()
    updateWrongBtn()

    questionsPool = buildPool(allQuestions, totalCount)
    updateStats()
    loadNextFromPool()
    startExam(false)
}

// ---------- Сохранение состояния ----------

function saveState() {
    writeJSON(STORAGE_KEY, {
        seed,
        totalCount,
        correctCount,
        totalAnswered,
        usingWrongPool,
        awaitingNext,
        mistakes,
        questionsPoolIds: questionsPool.map(q => q.id),
        wrongQuestionIds: wrongQuestions.map(q => q.id),
        currentQuestionId: currentQuestion ? currentQuestion.id : null,
        allQuestionIdsSnapshot: usingWrongPool ? allQuestions.map(q => q.id) : null
    }, sessionStorage)
}

const resolveIds = ids => (ids || []).map(i => group.getById(i)).filter(Boolean)

function restoreState() {
    if (isSingle) return false

    const state = readJSON(STORAGE_KEY, null, sessionStorage)
    if (!state) return false

    totalCount = state.totalCount
    correctCount = state.correctCount
    totalAnswered = state.totalAnswered
    usingWrongPool = !!state.usingWrongPool
    awaitingNext = !!state.awaitingNext
    mistakes = state.mistakes || []

    questionsPool = resolveIds(state.questionsPoolIds)
    wrongQuestions = resolveIds(state.wrongQuestionIds)
    currentQuestion = state.currentQuestionId != null ? group.getById(state.currentQuestionId) : null

    if (usingWrongPool && state.allQuestionIdsSnapshot) {
        allQuestions = resolveIds(state.allQuestionIdsSnapshot)
    }

    updateWrongBtn()
    updateStats()

    if (currentQuestion) {
        if (awaitingNext) {
            awaitingNext = false
            loadNextFromPool(true)
            return true
        }
        themeEl.textContent = currentQuestion.type || ''
        qEl.textContent = currentQuestion.question
        renderAnswers(currentQuestion)
        byId('finishBtn').hidden = false
    } else {
        qEl.textContent = UI.FINISHED
        renderReview()
    }

    updateSeedBadge()
    return true
}

// ---------- Экзаменационный таймер ----------

function stopExam(clear) {
    clearInterval(examTick)
    if (clear) removeKey(END_KEY, sessionStorage)
}

function startExam(reload) {
    stopExam()
    expired = false
    resultEl.textContent = ''
    if (isSingle) return

    let timerEl = byId('examTimer')
    if (!timerEl) {
        timerEl = document.createElement('span')
        timerEl.id = 'examTimer'
        document.querySelector('header').prepend(timerEl)
    }
    timerEl.classList.remove('low')

    if (reload && !currentQuestion) {
        timerEl.hidden = true
        return
    }
    timerEl.hidden = false

    let end = reload ? readJSON(END_KEY, null, sessionStorage) : null
    if (!end) {
        const timeParam = params.get('time')
        end = timeParam === INFINITY_SYMBOL
            ? 'inf'
            : Date.now() + (parseInt(timeParam) || DEFAULT_EXAM_MINUTES) * MS.MINUTE
        writeJSON(END_KEY, end, sessionStorage)
    }
    if (end === 'inf') {
        timerEl.hidden = true
        return
    }

    const tick = () => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / MS.SECOND))
        timerEl.textContent = formatClock(left)
        timerEl.classList.toggle('low', left <= 60)
        if (!left) endExam()
    }

    examTick = setInterval(tick, 250)
    tick()
}

function finishTest(title) {
    expired = true
    clearNextTimer()
    awaitingNext = false
    resetTimerBar()
    questionsPool = []

    const total = isInfinite() ? totalAnswered : totalCount
    showFinished()
    qEl.textContent = title
    resultEl.textContent = `Итог: ${correctCount} из ${total}, без ответа: ${total - totalAnswered}`
}

const endExam = () => finishTest(UI.TIME_UP)

// ---------- Подсказка перед тестом ----------

function showHint() {
    if (localStorage.getItem('testHint') === 'off') return Promise.resolve()

    const dialog = document.createElement('dialog')
    dialog.className = 'test-hint container-bg regular-color regular-border'
    dialog.innerHTML = `
        <p>Удерживайте палец, мышь или пробел, чтобы остановить переход к следующему вопросу.</p>
        <p class="muted-color">Клавиши 1–5 выбирают ответ. Длительность паузы: Настройки > Прочее.</p>
        <button type="button">Понятно</button>
        <button type="button" class="secondary" data-never>Больше не показывать</button>`
    dialog.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
        if ('never' in btn.dataset) localStorage.setItem('testHint', 'off')
        dialog.close()
    }))
    document.body.append(dialog)
    dialog.showModal()
    return new Promise(done => dialog.addEventListener('close', () => { dialog.remove(); done() }))
}

// ---------- Инициализация ----------

byId('finishBtn').addEventListener('click', () => {
    if (confirm('Завершить тест и перейти к разбору ошибок?')) finishTest(UI.FINISHED)
})
byId('restartBtn').addEventListener('click', restartTest)
byId('wrongBtn').addEventListener('click', restartWrong)
byId('quitBtn').addEventListener('click', () => {
    if (totalAnswered && currentQuestion && !confirm('Выйти из теста? Прогресс не сохранится.')) return
    location.href = '../subject/?id=' + id
})

new QuestionModule(id, { basePath: PATHS.JSON_REL }).load()
    .then(loaded => {
        group = loaded
        const filtered = group.filterByTypes(themes).questions
        const scoped = ids.length ? filtered.filter(q => ids.includes(String(q.id))) : filtered
        allQuestions = scoped
        baseQuestions = scoped

        if (isSingle) totalCount = 1

        if (isReload() && restoreState()) return startExam(true)

        removeKey(STORAGE_KEY, sessionStorage)
        questionsPool = buildPool(baseQuestions, totalCount)
        updateStats()
        loadNextFromPool()
        // время экзамена пойдёт после того, как закроют подсказку
        showHint().then(() => startExam(false))
    })
    .catch(err => console.error('Ошибка:', err))
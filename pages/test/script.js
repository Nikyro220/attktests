import { KeyBinds } from '/shared/js/keybinds.js'
import { QuestionModule } from '/shared/js/questions.js'
import { recordAnswer } from '/shared/js/stats.js'
import { modal } from '/shared/js/modal.js'
import { Locale } from '/shared/js/locales.js'
import { QuestionView, ProgressBar, TimerBar, Hint } from '/shared/js/ui.js'
import {
    STORAGE, PATHS, INFINITE_COUNT, INFINITY_SYMBOL, DEFAULT_TEST_COUNT,
    DEFAULT_EXAM_MINUTES, DEFAULT_ANSWER_DELAY_S, MS, UI, SNOW
} from '/shared/js/shared.js'
import {
    shuffle, mulberry32, randomSeed, byId, readJSON, writeJSON, removeKey, localStore,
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
let view = null

// ---------- DOM (кэш) ----------

const qEl = byId('question')
const themeEl = byId('theme')
const answersEl = byId('answers')
const timer = new TimerBar(byId('timerBar'))
const progress = new ProgressBar(byId('progressBar'))
const statsEl = byId('stats')
const seedBadge = byId('seedBadge')
const wrongBtn = byId('wrongBtn')
const resultEl = byId('result')
const confirmBtn = byId('confirmBtn')


// ---------- Утилиты теста ----------

const isInfinite = () => totalCount >= INFINITE_COUNT

// 0 - следующий вопрос сразу, без паузы; отрицательное не имеет смысла и приравнивается к 0
function getAnswerDelayMs() {
    const saved = parseFloat(readJSON(STORAGE.SETTINGS, {})?.delay)
    const seconds = Number.isFinite(saved) ? Math.max(0, saved) : DEFAULT_ANSWER_DELAY_S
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

const confirmMode = () => localStore.get('confirmAnswer') === 'on'

function updateConfirmBtn() {
    confirmBtn.hidden = !(view?.pending && view.answerable)
}

// Клик по варианту: сразу ответ, либо только выбор, если включено подтверждение
function handlePick(text) {
    if (!confirmMode()) return pickAnswer(text)
    if (view?.choose(text)) updateConfirmBtn()
}

function renderAnswers(q) {
    view = new QuestionView({
        answers: q.shuffledAnswers(rand),
        correct: q.correct,
        duplicate: q.hasDuplicateCorrect(),
        onPick: handlePick
    }).mount(answersEl)
    updateConfirmBtn()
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

function clearNextTimer() {
    if (nextQuestionTimeout) {
        clearTimeout(nextQuestionTimeout)
        nextQuestionTimeout = null
    }
}

function updateWrongBtn() {
    wrongBtn.textContent = Locale.get('test.retryWrong', {count: wrongQuestions.length})
    wrongBtn.hidden = !!currentQuestion || !wrongQuestions.length || isSingle
}

function renderReview() {
    const box = byId('review')
    box.hidden = !mistakes.length
    box.replaceChildren()
    if (!mistakes.length) return

    const line = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text, className })
    box.append(line('h2', Locale.get('test.review', {count: mistakes.length}), 'accent-color'))
    for (const m of mistakes) {
        const item = line('div', '', 'stack gap-sm element-bg regular-border review-item')
        item.append(
            line('p', m.q, 'wrap'),
            line('p', Locale.get('test.yourAnswer') + m.chosen, 'wrong-bg wrong-border wrong-color review-answer wrap'),
            line('p', Locale.get('test.correctAnswer') + m.correct, 'correct-bg correct-border correct-color review-answer wrap')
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
    timer.freeze()
}

function resumeNext() {
    clearTimeout(holdTimer)
    if (!pausedLeft) return
    const ms = Math.max(600, pausedLeft)
    pausedLeft = 0
    if (!awaitingNext) return
    timer.resume(ms)
    scheduleNext(ms)
}

const busy = target => !!document.querySelector('dialog[open]') || !!target.closest?.('button, a, input, select, textarea')

addEventListener('pointerdown', e => {
    if (!awaitingNext || e.button > 0 || busy(e.target)) return
    holdTimer = setTimeout(pauseNext, 150)
})
addEventListener('pointerup', resumeNext)
addEventListener('pointercancel', resumeNext) 
addEventListener('blur', resumeNext)
addEventListener('contextmenu', e => { if (awaitingNext) e.preventDefault() })

// Enter - общее действие теста и никогда не нажимает кнопки:
// подтверждает выбранный ответ, а во время паузы пропускает её.
function skipWait() {
    if (!awaitingNext) return
    clearNextTimer()
    awaitingNext = false
    pausedLeft = 0
    loadNextFromPool()
}

// Клавиши настраиваются в окне настроек (см. shared/js/keybinds.js); ввод в полях и открытый диалог игнорируются
// «Подтвердить ответ» и «Пропустить паузу» — отдельные привязки. По умолчанию обе на Enter,
// поэтому одно нажатие должно сработать только для одной: отмечаем событие, которое уже использовано
const answered = new WeakSet()

KeyBinds.bindNamed('confirm', e => {
    e.preventDefault()
    if (!view?.pending || !view.answerable) return
    answered.add(e)
    pickAnswer(view.pending)
})

KeyBinds.bindNamed('skipPause', e => {
    e.preventDefault()
    if (answered.has(e)) return
    skipWait()
})

KeyBinds.bindNamed('restart', () => restartTest())

KeyBinds.bindNamed('pause', e => {
    if (busy(e.target)) return
    if (awaitingNext) {
        e.preventDefault()
        pauseNext()
    }
})
KeyBinds.bindNamedUp('pause', () => resumeNext())

for (let i = 1; i <= 5; i++) {
    KeyBinds.bindNamed(`choose.${i}`, e => {
        if (busy(e.target)) return
        const option = view?.options[i - 1]
        if (option) handlePick(option.text)
    })
}

function updateStats() {
    const pct = totalAnswered ? Math.round(correctCount / totalAnswered * 100) : 0
    const wrong = totalAnswered - correctCount
    const summary = Locale.get('test.summary', {correct: correctCount, wrong, pct})

    if (isInfinite()) {
        progress.set(totalAnswered ? correctCount / totalAnswered : 0)
        statsEl.textContent = `${totalAnswered} - ${summary}`
    } else {
        progress.set(totalAnswered / totalCount)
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
    qEl.textContent = Locale.get(UI.FINISHED)
    themeEl.textContent = ''
    answersEl.innerHTML = ''
    view = null
    confirmBtn.hidden = true
    currentQuestion = null
    byId('finishBtn').hidden = true
    updateWrongBtn()
    renderReview()
    updateSeedBadge()
    saveState()
}

function loadNextFromPool(skipSave) {
    timer.reset()
    pausedLeft = 0

    if (!questionsPool.length && isInfinite() && !isSingle) {
        questionsPool = shuffle(usingWrongPool ? allQuestions : baseQuestions, rand)
    }
    if (!questionsPool.length) return showFinished()

    const q = questionsPool.pop()
    currentQuestion = q
    byId('finishBtn').hidden = isSingle
    updateWrongBtn()
    themeEl.textContent = q.type || ''
    qEl.textContent = q.question
    renderAnswers(q)
    animateQuestion()
    updateSeedBadge()
    if (!skipSave) saveState()
}

function pickAnswer(chosen) {
    if (awaitingNext || expired || !view?.answerable) return

    const q = currentQuestion
    view.pick(chosen)
    updateConfirmBtn()
    const correct = q.isCorrect(chosen)

    totalAnswered++
    recordAnswer(id, q, correct)
    if (correct) {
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
    timer.start(delay)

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
        qEl.textContent = Locale.get(UI.FINISHED)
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

// timeSec - точное время в секундах (генератор), time - минуты (старые ссылки)
const timeSecParam = parseInt(params.get('timeSec'))
function examDurationMs() {
    if (Number.isFinite(timeSecParam) && timeSecParam > 0) return timeSecParam * MS.SECOND
    return (parseInt(params.get('time')) || DEFAULT_EXAM_MINUTES) * MS.MINUTE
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
            : Date.now() + examDurationMs()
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
    timer.reset()
    questionsPool = []

    const total = isInfinite() ? totalAnswered : totalCount
    showFinished()
    qEl.textContent = title
    resultEl.textContent = Locale.get('test.result', {correct: correctCount, total, skipped: total - totalAnswered})
}

const endExam = () => finishTest(Locale.get(UI.TIME_UP))


// Текст подсказки собирается при показе, чтобы брать строку из текущего языка
function hintText() {
    return Locale.get('test.hintHold') + Locale.get('test.hintKeys') + Locale.get('test.hintSettings')
}
function showHint() {
    new Hint(hintText()).show()
}

// ---------- Инициализация ----------

byId('finishBtn').addEventListener('click', async () => {
    if (await modal.confirm({message: Locale.get('confirm.finish'), okText: Locale.get('ui.finish')})) finishTest(Locale.get(UI.FINISHED))
})
byId('restartBtn').addEventListener('click', restartTest)
confirmBtn.addEventListener('click', () => { if (view?.pending) pickAnswer(view.pending) })
byId('wrongBtn').addEventListener('click', restartWrong)
byId('quitBtn').addEventListener('click', async () => {
    if (totalAnswered && currentQuestion && !await modal.confirm({message: Locale.get('confirm.quit'), okText: Locale.get('ui.exit'), danger: true})) return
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
        showHint()
        startExam(false)
    })
    .catch(err => console.error(Locale.get('ui.error'), err))
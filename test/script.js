const params = new URLSearchParams(location.search)
const id_ = params.get('id')
const themes = params.getAll('themes')
let totalCount = parseInt(params.get('count')) || 10
const curParam = params.get('cur')

// --- seed ---
const seedParam = params.get('seed')
let seed = seedParam !== null && seedParam !== '' ? parseInt(seedParam) : Math.floor(Math.random()*1000000)
if (!Number.isFinite(seed)) seed = Math.floor(Math.random()*1000000)

if ((seedParam === null || seedParam === '') && !curParam) {
    params.set('seed', seed)
    history.replaceState(null, '', `${location.pathname}?${params.toString()}`)
}

let questionsPool = []
let allQuestions = []
let baseQuestions = []
let dataById = new Map()
let correctAnswer = ''
let currentQuestion = null
let wrongQuestions = []
let correctCount = 0
let totalAnswered = 0
let usingWrongPool = false
let awaitingNext = false
let nextQuestionTimeout = null

const STORAGE_KEY = `quizState:${id_}:${seed}`
const fastMode = $('fastMode')

function $(id) {
    return document.getElementById(id)
}

// --- seeded RNG (mulberry32) ---
function mulberry32(a) {
    return function () {
        a |= 0
        a = (a+0x6D2B79F5) | 0
        let t = Math.imul(a^(a>>>15), 1|a)
        t = (t+Math.imul(t^(t>>>7), 61|t))^t
        return ((t^(t>>>14))>>>0)/4294967296
    }
}
let rand = mulberry32(seed)

function shuffle(arr) {
    const a = [...arr]
    for (let i = a.length-1; i > 0; i--) {
        const j = Math.floor(rand()*(i+1))
        ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
}

function buildPool(source, count) {
    if (curParam !== null && curParam !== '') {
        const q = source.find(q => String(q.id) === String(curParam))
        return q ? [q] : []
    }
    if (count >= 999999) return shuffle(source)

    const shuffled = shuffle(source)
    if (count <= source.length) return shuffled.slice(0, count)

    const pool = []
    while (pool.length < count) pool.push(...shuffle(source))
    return pool.slice(0, count)
}

function getCorrectAnswer(q) {
    return q.correct || q.answer || q.answers[0]
}

function renderAnswers(q) {
    const box = $('answers')
    box.innerHTML = ''
    shuffle(q.answers).forEach((a, index) => {
        const label = document.createElement('label')
        label.dataset.answer = a
        label.dataset.idx = index
        label.className = 'row clickable element-bg regular-border wrap'
        label.textContent = a
        label.addEventListener('click', () => pickAnswer(a))
        box.appendChild(label)
    })
}

const animOn = key => document.documentElement.classList.contains('anim-' + key)

function animateQuestion() {
    if (animOn('question')) {
        $('question').animate([{clipPath: 'inset(0 100% 0 0)'}, {clipPath: 'inset(0 0 0 0)'}], {duration: 500, easing: 'ease-out'})
    }
    if (animOn('flip')) {
        document.querySelectorAll('#answers label').forEach((label, i) => label.animate(
            [{transform: 'perspective(600px) rotateX(-90deg)', opacity: 0}, {transform: 'perspective(600px) rotateX(0)', opacity: 1}],
            {duration: 350, delay: i * 70, fill: 'backwards'}
        ))
    }
}

function throwConfetti() {
    const label = document.querySelector('#answers label.correct-bg')
    if (!animOn('confetti') || !label) return
    const box = label.getBoundingClientRect()
    for (let i = 0; i < 40; i++) {
        const bit = document.createElement('span')
        bit.className = 'confetti'
        bit.style.left = box.left + box.width / 2 + 'px'
        bit.style.top = box.top + box.height / 2 + 'px'
        bit.style.background = `hsl(${Math.random() * 360} 90% 60%)`
        document.body.appendChild(bit)
        const x = (Math.random() - 0.5) * box.width
        const y = -40 - Math.random() * 120
        bit.animate([
            {translate: '0 0', rotate: '0deg', opacity: 1},
            {translate: `${x}px ${y}px`, opacity: 1, offset: 0.4},
            {translate: `${x * 1.3}px ${y + 220}px`, rotate: `${Math.random() * 720}deg`, opacity: 0}
        ], {duration: 900 + Math.random() * 400, easing: 'ease-out'}).onfinish = () => bit.remove()
    }
}

function setState(label, state) {
    label.classList.remove('element-bg', 'regular-border', 'clickable')
    label.classList.add(`${state}-bg`, `${state}-border`, `${state}-color`)
}

function startTimerBar(ms) {
    const bar = $('timerBar')
    bar.style.transition = 'none'
    bar.style.transform = 'scaleX(1)'
    bar.getBoundingClientRect()
    bar.style.transition = `transform ${ms}ms linear`
    bar.style.transform = 'scaleX(0)'
}

function resetTimerBar() {
    const bar = $('timerBar')
    bar.style.transition = 'none'
    bar.style.transform = 'scaleX(0)'
}

function showFinished() {
    stopExam(true) // CHANGED: таймер
    $('question').textContent = 'Тест завершён'
    $('theme').textContent = ''
    $('answers').innerHTML = ''
    currentQuestion = null
    updateSeedBadge()
    saveState()
}

function loadNextFromPool(skipSave) {
    resetTimerBar()
    if (questionsPool.length === 0) {
        if (totalCount >= 999999 && !curParam) {
            questionsPool = shuffle(usingWrongPool ? allQuestions : baseQuestions)
        } else {
            showFinished()
            return
        }
    }

    const q = questionsPool.pop()
    currentQuestion = q
    correctAnswer = getCorrectAnswer(q)
    $('theme').textContent = q.type || ''
    $('question').textContent = q.question
    renderAnswers(q)
    animateQuestion()

    updateSeedBadge()
    if (!skipSave) saveState()
}

function pickAnswer(chosen) {
    if (awaitingNext || expired) return

    const labels = document.querySelectorAll('#answers label')
    labels.forEach(l => l.classList.add('disabled'))

    const answersArr = currentQuestion ? currentQuestion.answers : []
    const hasDuplicates = answersArr.filter(item => item === correctAnswer).length > 1
    const isCorrectChoice = chosen === correctAnswer

    labels.forEach(label => {
        const val = label.dataset.answer
        if (hasDuplicates && val === correctAnswer) {
            setState(label, 'unsure')
        } else {
            if (val === correctAnswer) setState(label, 'correct')
            if (val === chosen && val !== correctAnswer) setState(label, 'wrong')
        }
    })

    totalAnswered++
    if (isCorrectChoice) {
        correctCount++
        throwConfetti()
    } else {
        if (!wrongQuestions.find(q => q.id === currentQuestion.id)) wrongQuestions.push(currentQuestion)
        updateWrongBtn()
    }
    updateStats()
    awaitingNext = true
    saveState()

    let seconds = 3
    try { seconds = JSON.parse(localStorage.getItem('settings'))?.delay || 3 } catch (e) {}
    const delay = localStorage.getItem('fastMode') === 'true' ? 700 : seconds*1000
    startTimerBar(delay)

    if (nextQuestionTimeout) clearTimeout(nextQuestionTimeout)
    nextQuestionTimeout = setTimeout(() => {
        awaitingNext = false
        loadNextFromPool()
    }, delay)
}

function animateProgressBarLerp(bar, target, alpha = 0.15) {
    if (document.documentElement.classList.contains('no-anim-progress')) {
        bar.value = target*bar.max
        return
    }
    let current = (bar.value || 0)/bar.max
    function animate() {
        current += (target-current)*alpha
        bar.value = current*bar.max
        if (Math.abs(current-target) > 0.005) requestAnimationFrame(animate)
        else bar.value = target*bar.max
    }
    animate()
}

function updateWrongBtn() {
    const btn = $('wrongBtn')
    if (wrongQuestions.length > 0 && !curParam) {
        btn.textContent = `Повторить проблемные вопросы (${wrongQuestions.length})`
        btn.hidden = false
    } else {
        btn.hidden = true
    }
}

function updateStats() {
    const bar = $('progressBar')
    const pct = totalAnswered === 0 ? 0 : Math.round(correctCount/totalAnswered*100)
    const wrongCount = totalAnswered-correctCount
    bar.max = 1

    if (totalCount >= 999999) {
        animateProgressBarLerp(bar, totalAnswered === 0 ? 0 : correctCount/totalAnswered)
        $('stats').textContent = `${totalAnswered} - Правильных ${correctCount}, Неправильных ${wrongCount}, Точность ${pct}%`
    } else {
        animateProgressBarLerp(bar, totalAnswered/totalCount)
        $('stats').textContent = `${totalAnswered} / ${totalCount} - Правильных ${correctCount}, Неправильных ${wrongCount}, Точность ${pct}%`
    }
}

function updateSeedBadge() {
    const qId = currentQuestion ? currentQuestion.id : '-'
    $('seedBadge').textContent = `Тест S${seed}Q${totalAnswered}I${qId}`
}

function clearNextTimer() {
    if (nextQuestionTimeout) {
        clearTimeout(nextQuestionTimeout)
        nextQuestionTimeout = null
    }
}

function restartTest() {
    clearNextTimer()

    correctCount = 0
    totalAnswered = 0
    wrongQuestions = []
    usingWrongPool = false
    awaitingNext = false
    updateWrongBtn()

    const currentParams = new URLSearchParams(location.search)

    if (curParam === null || curParam === '') {
        seed = Math.floor(Math.random()*1000000)
        rand = mulberry32(seed)
        currentParams.set('seed', seed)
        history.replaceState(null, '', `${location.pathname}?${currentParams.toString()}`)
    }

    totalCount = curParam ? 1 : (parseInt(currentParams.get('count')) || 10)

    questionsPool = buildPool(baseQuestions, totalCount)
    updateStats()
    loadNextFromPool()
    startExam(false)
}

function restartWrong() {
    clearNextTimer()
    if (wrongQuestions.length === 0 || curParam) return

    correctCount = 0
    totalAnswered = 0
    totalCount = wrongQuestions.length
    allQuestions = [...wrongQuestions]
    usingWrongPool = true
    awaitingNext = false
    wrongQuestions = []
    updateWrongBtn()
    questionsPool = buildPool(allQuestions, totalCount)
    updateStats()
    loadNextFromPool()
    startExam(false)
}

// --- state persistence ---
function saveState() {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
            seed,
            totalCount,
            correctCount,
            totalAnswered,
            usingWrongPool,
            awaitingNext,
            questionsPoolIds: questionsPool.map(q => q.id),
            wrongQuestionIds: wrongQuestions.map(q => q.id),
            currentQuestionId: currentQuestion ? currentQuestion.id : null,
            allQuestionIdsSnapshot: usingWrongPool ? allQuestions.map(q => q.id) : null
        }))
    } catch (e) {}
}

function resolveIds(ids) {
    return (ids || []).map(id => dataById.get(id)).filter(Boolean)
}

function restoreState() {
    if (curParam) return false
    let state
    try {
        const raw = sessionStorage.getItem(STORAGE_KEY)
        if (!raw) return false
        state = JSON.parse(raw)
    } catch (e) {
        return false
    }
    if (!state) return false

    totalCount = state.totalCount
    correctCount = state.correctCount
    totalAnswered = state.totalAnswered
    usingWrongPool = !!state.usingWrongPool
    awaitingNext = !!state.awaitingNext

    questionsPool = resolveIds(state.questionsPoolIds)
    wrongQuestions = resolveIds(state.wrongQuestionIds)
    currentQuestion = state.currentQuestionId != null ? (dataById.get(state.currentQuestionId) || null) : null
    correctAnswer = currentQuestion ? getCorrectAnswer(currentQuestion) : ''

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
        $('theme').textContent = currentQuestion.type || ''
        $('question').textContent = currentQuestion.question
        renderAnswers(currentQuestion)
    } else {
        $('question').textContent = 'Тест завершён'
    }
    updateSeedBadge()
    return true
}

function isReload() {
    try {
        const entries = performance.getEntriesByType('navigation')
        if (entries && entries.length > 0) return entries[0].type === 'reload'
    } catch (e) {}
    return !!(performance.navigation && performance.navigation.type === 1)
}

// --- init ---
fastMode.checked = localStorage.getItem('fastMode') === 'true'
fastMode.addEventListener('change', () => localStorage.setItem('fastMode', fastMode.checked))

$('restartBtn').addEventListener('click', restartTest)
$('wrongBtn').addEventListener('click', restartWrong)
$('quitBtn').addEventListener('click', () => {
    location.href = '../subject/?id='+id_
})

fetch('../src/json/'+id_+'.json')
    .then(res => res.json())
    .then(data => {
        data.forEach((q, idx) => {
            if (q.id === undefined || q.id === null) q.id = idx
        })
        dataById = new Map(data.map(q => [q.id, q]))

        let filtered = data
        if (themes.length && !themes.includes('all')) {
            const selected = new Set(themes)
            filtered = data.filter(q => selected.has(q.type))
        }
        allQuestions = filtered
        baseQuestions = filtered

        if (curParam !== null && curParam !== '') totalCount = 1

        if (isReload() && restoreState()) return startExam(true) // CHANGED: таймер

        try { sessionStorage.removeItem(STORAGE_KEY) } catch (e) {}
        questionsPool = buildPool(baseQuestions, totalCount)
        updateStats()
        loadNextFromPool()
        startExam(false)
    })
    .catch(err => console.error('Ошибка:', err))

var examTick = null
var expired = false

function stopExam(clear) {
    clearInterval(examTick)
    if (clear) try { sessionStorage.removeItem(STORAGE_KEY+':end') } catch (e) {}
}

function startExam(reload) {
    stopExam()
    expired = false
    $('result').textContent = ''
    if (curParam) return
    let el = $('examTimer')
    if (!el) {
        el = document.createElement('span')
        el.id = 'examTimer'
        document.querySelector('header').prepend(el)
    }
    el.classList.remove('low')
    let end = null
    try { if (reload) end = sessionStorage.getItem(STORAGE_KEY+':end') } catch (e) {}
    if (reload && !currentQuestion) { el.hidden = true; return }
    el.hidden = false
    if (!end) {
        // Время берётся из URL (?time=минуты или ∞), по умолчанию 45 минут.
        const timeParam = params.get('time')
        end = timeParam === '∞' ? 'inf' : Date.now() + (parseInt(timeParam) || 45)*60000
        try { sessionStorage.setItem(STORAGE_KEY+':end', end) } catch (e) {}
    }
    if (end === 'inf') { el.hidden = true; return }
    const tick = () => {
        const left = Math.max(0, Math.ceil((end-Date.now())/1000))
        el.textContent = [left/3600, left%3600/60, left%60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':')
        el.classList.toggle('low', left <= 60)
        if (!left) endExam()
    }
    examTick = setInterval(tick, 250)
    tick()
}

function endExam() {
    expired = true
    clearNextTimer()
    awaitingNext = false
    resetTimerBar()
    questionsPool = []
    const total = totalCount >= 999999 ? totalAnswered : totalCount
    showFinished()
    $('question').textContent = 'Время вышло — экзамен закончен'
    $('result').textContent = `Итог: ${correctCount} из ${total}, без ответа: ${total-totalAnswered}`
}
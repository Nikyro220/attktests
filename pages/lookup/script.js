import { QuestionModule } from '/shared/js/questions.js'
import { STORAGE, PATHS, DEFAULT_SEARCH_PRECISION, SEARCH_DEBOUNCE_MS, MIN_MATCH_CHARS, UI } from '/shared/js/shared.js'
import { byId, escapeHtml, highlight, readJSON, writeJSON, removeKey, debounce } from '/shared/js/utils.js'
import { Locale } from '/shared/js/locales.js'

const id = new URLSearchParams(location.search).get('id')
const SETTINGS_KEY = STORAGE.LOOKUP_PREFIX + id

const input = byId('searchInput')
const list = byId('cardList')
const stats = byId('statsLine')

const opts = {
    question: byId('optQuestion'),
    correct: byId('optCorrect'),
    wrong: byId('optWrong'),
    number: byId('optNumber'),
    precision: byId('optPrecision'),
    type: byId('optType'),
    sort: byId('optSort'),
    onlyCorrect: byId('optOnlyCorrect'),
    caseSensitive: byId('optCase')
}

const DEFAULTS = {
    question: true,
    correct: true,
    wrong: true,
    number: false,
    onlyCorrect: false,
    caseSensitive: false,
    precision: DEFAULT_SEARCH_PRECISION,
    type: '',
    sort: 'relevance'
}

let allQuestions = []
let fuse = null

function saveSettings() {
    const data = {}
    for (const [k, el] of Object.entries(opts)) {
        data[k] = el.type === 'checkbox' ? el.checked : el.value
    }
    writeJSON(SETTINGS_KEY, data)
}

function loadSettings() {
    const data = readJSON(SETTINGS_KEY)
    if (!data) return
    for (const [k, el] of Object.entries(opts)) {
        if (!(k in data) || k === 'type') continue
        if (el.type === 'checkbox') el.checked = !!data[k]
        else el.value = data[k]
    }
}

function resetSettings() {
    for (const [k, el] of Object.entries(opts)) {
        if (el.type === 'checkbox') el.checked = DEFAULTS[k]
        else el.value = DEFAULTS[k]
    }
    removeKey(SETTINGS_KEY)
    buildFuse()
    render()
}

function collectRanges(q, matches) {
    const result = { question: [], answers: q.answers.map(() => []) }
    const correctIdx = q.answers.indexOf(q.correct)

    for (const m of matches || []) {
        if (m.key === 'question') {
            result.question.push(...m.indices)
        } else if (m.key === 'correct' && correctIdx !== -1) {
            result.answers[correctIdx].push(...m.indices)
        } else if (m.key === 'wrongAnswers') {
            const idx = q.answers.indexOf(q.wrongAnswers[m.refIndex])
            if (idx !== -1) result.answers[idx].push(...m.indices)
        }
    }
    return result
}

function cardHtml(q, matches, onlyCorrect) {
    const ranges = collectRanges(q, matches)

    const answers = q.answers
        .map((a, i) => ({ a, i }))
        .filter(({ a }) => !onlyCorrect || a === q.correct)
        .map(({ a, i }) => {
            const cls = a === q.correct
                ? 'correct-bg correct-border correct-color'
                : 'element-bg regular-border'
            return `<div class="answer wrap ${cls}">${highlight(a, ranges.answers[i])}</div>`
        })
        .join('')

    const prefix = q.type ? escapeHtml(q.type) + ' · ' : ''

    return `
        <article class="container-bg regular-border stack gap-md result wrap">
            <p class="muted-color upper">${prefix}№${escapeHtml(q.id)}</p>
            <h3 class="accent-color">${highlight(q.question, ranges.question)}</h3>
            <div class="stack gap-sm">${answers}</div>
        </article>`
}

function buildFuse() {
    const keys = []
    if (opts.question.checked) keys.push({ name: 'question', weight: 3 })
    if (opts.correct.checked) keys.push({ name: 'correct', weight: 2 })
    if (opts.wrong.checked) keys.push({ name: 'wrongAnswers', weight: 1 })

    fuse = new Fuse(allQuestions, {
        keys,
        includeMatches: true,
        ignoreLocation: true,
        isCaseSensitive: opts.caseSensitive.checked,
        threshold: parseFloat(opts.precision.value),
        minMatchCharLength: MIN_MATCH_CHARS
    })
}

function search(q) {
    const typeFilter = opts.type.value
    const byType = item => !typeFilter || item.type === typeFilter

    if (!q) return allQuestions.filter(byType).map(item => ({ item, matches: [] }))

    const found = new Map()

    if (opts.number.checked && /^\d+$/.test(q)) {
        for (const item of allQuestions) {
            if (String(item.id).includes(q) && byType(item)) {
                found.set(item.id, { item, matches: [] })
            }
        }
    }

    if (opts.question.checked || opts.correct.checked || opts.wrong.checked) {
        for (const r of fuse.search(q)) {
            if (byType(r.item) && !found.has(r.item.id)) found.set(r.item.id, r)
        }
    }

    return [...found.values()]
}

function render() {
    const query = input.value.trim()
    const items = search(query)

    if (opts.sort.value === 'id') {
        items.sort((a, b) => Number(a.item.id) - Number(b.item.id))
    }

    const onlyCorrect = opts.onlyCorrect.checked
    stats.textContent = `${query ? items.length : 0} / ${allQuestions.length}`

    list.innerHTML = items.length
        ? items.map(r => cardHtml(r.item, r.matches, onlyCorrect)).join('')
        : `<p class="muted-color h-align-center-inner">${Locale.get(UI.NOT_FOUND)}</p>`

    list.scrollTop = 0
}

const scheduleRender = debounce(render, SEARCH_DEBOUNCE_MS)

const onSettingsChange = () => {
    saveSettings()
    buildFuse()
    render()
}

input.addEventListener('input', scheduleRender)
Object.values(opts).forEach(el => el.addEventListener('change', onSettingsChange))

byId('resetBtn').addEventListener('click', e => {
    e.preventDefault()
    e.stopPropagation()
    resetSettings()
})

byId('quitBtn').addEventListener('click', () => {
    location.href = '../'
})

new QuestionModule(id, { basePath: PATHS.JSON_REL, idBase: 1 }).load()
    .then(group => {
        allQuestions = group.questions

        opts.type.insertAdjacentHTML('beforeend', group.types()
            .map(({ type }) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`)
            .join(''))

        loadSettings()
        buildFuse()
        render()
    })
    .catch(err => console.error(Locale.get('ui.error'), err))

input.focus()
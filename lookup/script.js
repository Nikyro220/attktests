const params = new URLSearchParams(location.search)
const id = params.get('id')
const SETTINGS_KEY = 'lookup_settings_' + id

const $ = i => document.getElementById(i)
const input = $('searchInput')
const list = $('cardList')
const stats = $('statsLine')

const opts = {
    question: $('optQuestion'),
    correct: $('optCorrect'),
    wrong: $('optWrong'),
    number: $('optNumber'),
    precision: $('optPrecision'),
    type: $('optType'),
    sort: $('optSort'),
    onlyCorrect: $('optOnlyCorrect'),
    caseSensitive: $('optCase')
}

let allQuestions = []
let fuse = null

const getCorrect = q => q.correct || q.answer || q.answers[0]
const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// --- settings ---
function saveSettings() {
    const data = {}
    for (const [k, el] of Object.entries(opts)) {
        data[k] = el.type === 'checkbox' ? el.checked : el.value
    }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(data)) } catch (e) {}
}

function loadSettings() {
    let data
    try { data = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null') } catch (e) {}
    if (!data) return
    for (const [k, el] of Object.entries(opts)) {
        if (!(k in data) || k === 'type') continue
        if (el.type === 'checkbox') el.checked = !!data[k]
        else el.value = data[k]
    }
}

function resetSettings() {
    opts.question.checked = true
    opts.correct.checked = true
    opts.wrong.checked = true
    opts.number.checked = false
    opts.onlyCorrect.checked = false
    opts.caseSensitive.checked = false
    opts.precision.value = '0.35'
    opts.type.value = ''
    opts.sort.value = 'relevance'

    try { localStorage.removeItem(SETTINGS_KEY) } catch (e) {}
    buildFuse()
    render()
}

// --- highlight ---
function mergeRanges(ranges) {
    const sorted = [...ranges].sort((a, b) => a[0] - b[0])
    const merged = []
    for (const [s, e] of sorted) {
        const last = merged[merged.length - 1]
        if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e)
        else merged.push([s, e])
    }
    return merged
}

function highlight(text, ranges) {
    if (!ranges || !ranges.length) return escapeHtml(text)
    let out = '', pos = 0
    for (const [s, e] of mergeRanges(ranges)) {
        out += escapeHtml(text.slice(pos, s))
        out += `<mark>${escapeHtml(text.slice(s, e + 1))}</mark>`
        pos = e + 1
    }
    return out + escapeHtml(text.slice(pos))
}

function collectRanges(q, matches) {
    const result = { question: [], answers: q.answers.map(() => []) }
    const correctIdx = q.answers.indexOf(q._correct)

    for (const m of matches || []) {
        if (m.key === 'question') result.question.push(...m.indices)
        else if (m.key === '_correct' && correctIdx !== -1) result.answers[correctIdx].push(...m.indices)
        else if (m.key === '_wrong') {
            const text = q._wrong[m.refIndex]
            const idx = q.answers.findIndex(a => a === text && a !== q._correct)
            if (idx !== -1) result.answers[idx].push(...m.indices)
        }
    }
    return result
}

// --- cards ---
function cardHtml(q, matches) {
    const ranges = collectRanges(q, matches)
    const onlyCorrect = opts.onlyCorrect.checked

    const answers = q.answers
        .map((a, i) => ({ a, i }))
        .filter(({ a }) => !onlyCorrect || a === q._correct)
        .map(({ a, i }) => {
            const cls = a === q._correct
                ? 'correct-bg correct-border correct-color'
                : 'element-bg regular-border'
            return `<div class="answer wrap ${cls}">${highlight(a, ranges.answers[i])}</div>`
        }).join('')

    return `
        <article class="container-bg regular-border stack gap-md result wrap">
            <p class="muted-color upper">${q.type ? escapeHtml(q.type) + ' · ' : ''}№${escapeHtml(String(q.id))}</p>
            <h3 class="accent-color">${highlight(q.question, ranges.question)}</h3>
            <div class="stack gap-sm">${answers}</div>
        </article>`
}

// --- search ---
function buildFuse() {
    const keys = []
    if (opts.question.checked) keys.push({ name: 'question', weight: 3 })
    if (opts.correct.checked) keys.push({ name: '_correct', weight: 2 })
    if (opts.wrong.checked) keys.push({ name: '_wrong', weight: 1 })

    fuse = new Fuse(allQuestions, {
        keys,
        includeMatches: true,
        ignoreLocation: true,
        isCaseSensitive: opts.caseSensitive.checked,
        threshold: parseFloat(opts.precision.value),
        minMatchCharLength: 2
    })
}

function search(query) {
    const q = query.trim()
    const typeFilter = opts.type.value
    const byType = item => !typeFilter || item.type === typeFilter

    if (!q) {
        return allQuestions.filter(byType).map(item => ({ item, matches: [] }))
    }

    const found = new Map()

    if (opts.number.checked && /^\d+$/.test(q)) {
        allQuestions.filter(item => String(item.id).includes(q)).forEach(item => {
            found.set(item.id, { item, matches: [] })
        })
    }

    if (opts.question.checked || opts.correct.checked || opts.wrong.checked) {
        fuse.search(q).forEach(r => {
            if (!found.has(r.item.id)) found.set(r.item.id, r)
        })
    }

    return [...found.values()].filter(r => byType(r.item))
}

function render() {
    const query = input.value
    let items = search(query)

    if (opts.sort.value === 'id') {
        items = [...items].sort((a, b) => Number(a.item.id) - Number(b.item.id))
    }

    const hasQuery = query.trim().length > 0
    stats.textContent = `${hasQuery ? items.length : 0} / ${allQuestions.length}`

    if (!items.length) {
        list.innerHTML = '<p class="muted-color h-align-center-inner">Ничего не найдено</p>'
        return
    }

    list.innerHTML = items.map(r => cardHtml(r.item, r.matches)).join('')
    list.scrollTop = 0
}

function onSettingsChange() {
    saveSettings()
    buildFuse()
    render()
}

// --- events ---
let timer
input.addEventListener('input', () => {
    clearTimeout(timer)
    timer = setTimeout(render, 150)
})

Object.values(opts).forEach(el => el.addEventListener('change', onSettingsChange))

$('resetBtn').addEventListener('click', e => {
    e.preventDefault()
    e.stopPropagation()
    resetSettings()
})

$('quitBtn').addEventListener('click', () => {
    location.href = '../'
})

// --- init ---
fetch('../src/json/' + id + '.json')
    .then(r => r.json())
    .then(data => {
        data.forEach((q, idx) => {
            if (q.id === undefined || q.id === null) q.id = idx
            q._correct = getCorrect(q)
            q._wrong = q.answers.filter(a => a !== q._correct)
        })
        allQuestions = data

        const types = [...new Set(data.map(q => q.type).filter(Boolean))]
        opts.type.insertAdjacentHTML('beforeend',
            types.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join(''))

        loadSettings()
        buildFuse()
        render()
    })
    .catch(err => console.error('Ошибка:', err))

input.focus()
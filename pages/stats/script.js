import { loadStats, resetStats } from '/shared/js/stats.js'
import { byId, escapeHtml } from '/shared/js/utils.js'
import { PctBar } from '/shared/js/ui.js'
import { Locale } from '/shared/js/locales.js'
import { modal } from '/shared/js/modal.js'

const $subject = byId('subjectSelect')
const $topic = byId('topicSelect')
const $sort = byId('sortSelect')
const $rule = byId('ruleSelect')
const $thresholdRow = byId('thresholdRow')
const $thresholdLabel = byId('thresholdLabel')
const $threshold = byId('thresholdInput')
const $overall = byId('overall')
const $topics = byId('topics')
const $questions = byId('questions')
const $empty = byId('empty')
const $reset = byId('resetBtn')
const $repeatVisible = byId('repeatVisibleBtn')

let visible = []

const RULE_KEY = 'stats_problem_rule'
const THRESHOLD_KEY = 'stats_problem_threshold'
const DEFAULT_THRESHOLD = { wrongAtLeast: 3, accuracyBelow: 50 }

let all = []

const rate = (w, l) => (w + l ? Math.round(w / (w + l) * 100) : null)
const rateText = r => (r === null ? '—' : r + '%')
const bar = (w, l) => new PctBar(rate(w, l), 'accent-bg').toHTML()

const threshold = () => Number($threshold.value) || 0

const RULES = {
    more: r => r.l > r.w,
    any: r => r.l > 0,
    last: r => r.last === false,
    wrongAtLeast: r => r.l >= threshold(),
    accuracyBelow: r => rate(r.w, r.l) !== null && rate(r.w, r.l) < threshold()
}

const isProblem = r => RULES[$rule.value](r)
const totals = list => list.reduce((a, r) => ({ w: a.w + r.w, l: a.l + r.l }), { w: 0, l: 0 })

const SORTERS = {
    losses: (a, b) => b.l - a.l || a.w - b.w,
    accuracy: (a, b) => rate(a.w, a.l) - rate(b.w, b.l),
    attempts: (a, b) => (b.w + b.l) - (a.w + a.l),
    number: (a, b) => a.id - b.id
}

function fillSelects() {
    const fill = (sel, values, allLabel) => {
        const prev = sel.value
        const options = allLabel ? [`<option value="all">${allLabel}</option>`] : []
        sel.innerHTML = options.concat(values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`)).join('')
        if ([...sel.options].some(o => o.value === prev)) sel.value = prev
    }

    fill($subject, [...new Set(all.map(r => r.s))])

    const subj = $subject.value
    const topics = all.filter(r => r.s === subj).map(r => r.t)
    fill($topic, [...new Set(topics)].sort((a, b) => a.localeCompare(b, 'ru')), Locale.get('stats.allTopics'))
}

function renderOverall(scoped) {
    const tot = totals(scoped)

    $overall.innerHTML = `
        <div class="row between"><span>${Locale.get('stats.total')}</span><strong>${tot.w + tot.l}</strong></div>
        <div class="row between"><span>${Locale.get('common.correct')}</span><strong class="correct-color">${tot.w}</strong></div>
        <div class="row between"><span>${Locale.get('common.wrong')}</span><strong class="wrong-color">${tot.l}</strong></div>
        <div class="row between"><span>${Locale.get('common.accuracy')}</span><strong>${rateText(rate(tot.w, tot.l))}</strong></div>
        ${bar(tot.w, tot.l)}`
}

function renderTopics(scoped) {
    const groups = new Map()
    for (const r of scoped) {
        const key = r.s + '|' + r.t
        const g = groups.get(key) ?? { s: r.s, t: r.t, w: 0, l: 0, p: 0 }
        g.w += r.w
        g.l += r.l
        if (isProblem(r)) g.p++
        groups.set(key, g)
    }

    const list = [...groups.values()].sort((a, b) => a.t.localeCompare(b.t, 'ru'))
    $topics.innerHTML = list.map(g => `
        <div class="stack gap-sm stat-item element-bg regular-border">
            <strong>${escapeHtml(g.t)}</strong>
            <span class="muted-color small">${Locale.get('stats.line', {w: g.w, l: g.l, acc: rateText(rate(g.w, g.l))})}</span>
            ${bar(g.w, g.l)}
            ${g.p ? `<button type="button" data-repeat-wrong data-s="${escapeHtml(g.s)}" data-t="${escapeHtml(g.t)}">${Locale.get('stats.repeatTopicWrong', {n: g.p})}</button>` : ''}
        </div>`).join('') || `<p class="muted-color">${Locale.get('common.noData')}</p>`
}

function renderQuestions(scoped) {
    const topic = $topic.value
    const shown = scoped
        .filter(r => topic === 'all' || r.t === topic)
        .sort(SORTERS[$sort.value])

    visible = shown
    $repeatVisible.hidden = !shown.length
    $repeatVisible.textContent = Locale.get('stats.repeatVisible', {n: shown.length})

    $questions.innerHTML = shown.map(r => `
        <div class="stack gap-sm stat-item element-bg regular-border">
            <span class="muted-color small">#${escapeHtml(String(r.id))} · ${escapeHtml(r.t)}</span>
            <span class="wrap">${escapeHtml(r.text)}</span>
            <span class="small">${Locale.get('stats.line', {w: r.w, l: r.l, acc: rateText(rate(r.w, r.l))})}</span>
            ${bar(r.w, r.l)}
        </div>`).join('')
}

function render() {
    const scoped = all.filter(r => r.s === $subject.value)

    $empty.hidden = scoped.length > 0
    renderOverall(scoped)
    renderTopics(scoped)
    renderQuestions(scoped)
}

function updateThresholdUi() {
    const rule = $rule.value
    const isThreshold = rule in DEFAULT_THRESHOLD
    $thresholdRow.style.display = isThreshold ? '' : 'none'
    $thresholdLabel.textContent = rule === 'accuracyBelow' ? Locale.get('stats.thresholdAccuracy') : Locale.get('stats.thresholdWrong')
    $threshold.max = rule === 'accuracyBelow' ? 100 : 999
}

function reload() {
    $rule.value = localStorage.getItem(RULE_KEY) || 'more'
    $threshold.value = localStorage.getItem(THRESHOLD_KEY) || DEFAULT_THRESHOLD[$rule.value] || ''
    updateThresholdUi()
    all = Object.values(loadStats().questions || {})
    fillSelects()
    render()
}

$subject.addEventListener('change', () => {
    $topic.value = 'all'
    fillSelects()
    render()
})
$topic.addEventListener('change', render)
$sort.addEventListener('change', render)
$rule.addEventListener('change', () => {
    localStorage.setItem(RULE_KEY, $rule.value)
    $threshold.value = DEFAULT_THRESHOLD[$rule.value] ?? ''
    localStorage.setItem(THRESHOLD_KEY, $threshold.value)
    updateThresholdUi()
    render()
})
$threshold.addEventListener('input', () => {
    localStorage.setItem(THRESHOLD_KEY, $threshold.value)
    render()
})

document.addEventListener('click', e => {
    const btn = e.target.closest('[data-repeat-wrong]')
    if (!btn) return

    const s = btn.dataset.s
    const topic = btn.dataset.t
    const wrong = all.filter(r => r.s === s && (!topic || r.t === topic) && isProblem(r))
    if (!wrong.length) return

    const query = new URLSearchParams({ id: s, count: wrong.length, time: 45 })
    wrong.forEach(r => query.append('ids', r.id))
    location.href = '/test/?' + query
})

$repeatVisible.addEventListener('click', () => {
    if (!visible.length) return

    const query = new URLSearchParams({ id: $subject.value, count: visible.length, time: 45 })
    visible.forEach(r => query.append('ids', r.id))
    location.href = '/test/?' + query
})

$reset.addEventListener('click', async () => {
    if (!await modal.confirm({message: Locale.get('stats.resetConfirm'), okText: Locale.get('ui.reset'), danger: true})) return
    resetStats()
    reload()
})

Locale.apply()
reload()

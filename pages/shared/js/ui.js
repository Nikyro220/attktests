// Элементы интерфейса для вопросов, полосок, подсказок, полей форм и выбора шрифта.
// QuestionView отвечает за варианты ответа и умеет mount, pick, choose и update.
// ProgressBar заполняет полоску плавно через set.
// TimerBar управляет полоской таймера через start, freeze, resume и reset.
// Hint показывает подсказку, которая гаснет сама и запоминает, что её не нужно показывать.
// wireApply применяет значение ползунка сразу или по отпусканию.
// PctBar рисует процентную полоску для статистики.
// parseDuration и formatDuration переводят текст вида 10 мин в секунды и обратно.
// DurationInput добавляет поле времени с проверкой.
// FontPicker применяется через apply и перечисляет шрифты через all.
// Функция h создаёт элемент DOM.
// Поля формы включают textField, textareaField, selectField, checkboxField, radioField, rangeField и durationField. У каждого есть wrap, input, read, set, setError и focus.
// buildFields собирает набор полей и возвращает root, fields, values, get и clearErrors.

import { FONT_LIST } from '/shared/js/font-list.js'
import { pad2 } from '/shared/js/shared.js'
import { USER_PREFIX, userFamily, userFontNames } from '/shared/js/fonts.js'
import parse from '/shared/js/vendor/parse-duration/index.js'
import ru from '/shared/js/vendor/parse-duration/locale/ru.js'
import { Locale } from '/shared/js/locales.js'

// Классы UI-элементов, общие для теста, генератора и статистики.
// При импорте модуль ничего не трогает в DOM: элементы создаются только при вызове mount / render / show.

// ---------- Вариант ответа ----------

export class AnswerOption {
    constructor(text, index, correct) {
        this.text = text
        this.index = index
        this.correct = correct
        this.selected = false // выбрал ли пользователь именно этот вариант
        this.el = null
    }

    render(onPick) {
        const label = document.createElement('label')
        label.dataset.answer = this.text
        label.dataset.idx = this.index
        label.textContent = this.text
        label.addEventListener('click', () => onPick(this.text))
        this.el = label
        return label
    }

    // state: 'correct' | 'wrong' | 'unsure' | 'rest' | 'pending' | null
    paint(state, answerable) {
        const el = this.el
        el.className = 'row wrap'

        if (state === 'rest') el.classList.add('element-bg', 'regular-border', 'rest-dim')
        else if (state === 'pending') el.classList.add('element-bg', 'regular-border', 'pending')
        else if (state) el.classList.add(`${state}-bg`, `${state}-border`, `${state}-color`)
        else el.classList.add('element-bg', 'regular-border')

        el.classList.add(answerable ? 'clickable' : 'disabled')
        el.dataset.state = state || ''
    }
}

// ---------- Вопрос с вариантами ----------
// Флаги, которыми управляет вопрос:
//   answerable    - можно ли выбрать вариант
//   show_selected - подсветить выбранный вариант (верно или неверно)
//   show_right    - подсветить правильный вариант
//   show_rest     - приглушить варианты, которые не выбраны и не правильные

export class QuestionView {
    constructor({ answers, correct, duplicate = false, onPick = () => {} }) {
        this.correct = correct
        this.duplicate = duplicate // несколько одинаковых правильных ответов
        this.onPick = onPick
        this.options = answers.map((text, i) => new AnswerOption(text, i, text === correct))
        this.selected = null
        this.pending = null // выбран, но ещё не подтверждён (режим подтверждения)
        this.answerable = true
        this.show_selected = false
        this.show_right = false
        this.show_rest = false
    }

    mount(container) {
        container.replaceChildren(...this.options.map(o => o.render(text => this.onPick(text))))
        this.update()
        return this
    }

    // Режим подтверждения: только отметить вариант
    choose(text) {
        if (!this.answerable || !this.options.some(o => o.text === text)) return false

        this.pending = text
        this.update()
        return true
    }

    pick(text) {
        if (!this.answerable || !this.options.some(o => o.text === text)) return false

        this.pending = null
        this.selected = text
        this.options.forEach(o => { o.selected = o.text === text })
        this.answerable = false
        this.show_selected = true
        this.show_right = true
        this.show_rest = true
        this.update()
        return true
    }

    isCorrect(text) {
        return text === this.correct
    }

    update() {
        for (const o of this.options) {
            const revealed = o.correct && (this.show_right || (this.show_selected && o.selected))
            let state = null

            if (revealed) state = this.duplicate ? 'unsure' : 'correct'
            else if (this.show_selected && o.selected) state = 'wrong'
            else if (this.show_rest) state = 'rest'
            else if (o.text === this.pending) state = 'pending'

            o.paint(state, this.answerable)
        }
    }
}

// ---------- Прогрессбар с плавным заполнением ----------

export class ProgressBar {
    constructor(el) {
        this.el = el
        this.el.max = 1
        this.frame = 0
    }

    set(target, alpha = 0.15) {
        cancelAnimationFrame(this.frame)
        if (document.documentElement.classList.contains('no-anim-progress')) {
            this.el.value = target
            return
        }
        const step = () => {
            const next = this.el.value + (target - this.el.value) * alpha
            this.el.value = next
            this.frame = Math.abs(next - target) > 0.005
                ? requestAnimationFrame(step)
                : (this.el.value = target, 0)
        }
        step()
    }
}

// ---------- Полоска таймера до следующего вопроса ----------

export class TimerBar {
    constructor(el) {
        this.el = el
    }

    start(ms) {
        this.el.style.transition = 'none'
        this.el.style.transform = 'scaleX(1)'
        this.el.getBoundingClientRect()
        this.el.style.transition = `transform ${ms}ms linear`
        this.el.style.transform = 'scaleX(0)'
    }

    reset() {
        this.el.style.transition = 'none'
        this.el.style.transform = 'scaleX(0)'
    }

    // Замораживает полоску на текущей позиции (пауза удержанием)
    freeze() {
        const scale = new DOMMatrix(getComputedStyle(this.el).transform).a
        this.el.style.transition = 'none'
        this.el.style.transform = `scaleX(${scale})`
    }

    resume(ms) {
        this.el.getBoundingClientRect()
        this.el.style.transition = `transform ${ms}ms linear`
        this.el.style.transform = 'scaleX(0)'
    }
}

// ---------- Подсказка, которая гаснет сама ----------

export class Hint {
    static KEY = 'testHint'

    constructor(text, { ms = 7000 } = {}) {
        this.text = text
        this.ms = ms
    }

    show() {
        if (localStorage.getItem(Hint.KEY) === 'off') return

        const box = document.createElement('div')
        box.className = 'test-hint muted-color small'
        box.setAttribute('role', 'status')

        const span = document.createElement('span')
        span.textContent = this.text

        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'secondary'
        btn.textContent = Locale.get('ui.hideHint')
        btn.addEventListener('click', () => {
            localStorage.setItem(Hint.KEY, 'off')
            box.remove()
        })

        box.append(span, btn)
        document.body.append(box)
        setTimeout(() => box.remove(), this.ms)
    }
}

// ---------- Применение значения настройки ----------
// autoApply (булеан): true — значение применяется сразу, пока контрол двигается (цвета, переключатели, прозрачность).
// false — значение меняет расположение слайдеров (размеры), поэтому применяется по отпусканию,
// пока deferred() возвращает true. preview() показывает значение без применения.
export function wireApply(input, { autoApply, deferred = () => false, preview = () => {}, apply }) {
    input.addEventListener('input', () => {
        if (!autoApply && deferred()) return preview()
        apply()
    })
    input.addEventListener('change', () => {
        if (!autoApply && deferred()) apply()
    })
}

// ---------- Процентная полоска (статистика) ----------

export class PctBar {
    constructor(percent, colorClass = 'accent-bg') {
        this.percent = percent ?? 0
        this.colorClass = colorClass
    }

    toHTML() {
        return `<div class="pct-bar"><i class="${this.colorClass}" style="width:${this.percent}%"></i></div>`
    }
}

// ---------- Ввод длительности: "10 сек", "20 мин", "2 ч", "HH:MM:SS" ----------

const MAX_DURATION_SEC = 99 * 3600

// Русские единицы: минуты, минуты, секунды, часы и т.д.
parse.unit = ru

const TOKEN_RE = /(\d+(?:[.,]\d+)?)\s*(\p{L}*)/gu

const toSeconds = sec => {
    const s = Math.round(sec)
    return s >= 1 && s <= MAX_DURATION_SEC ? s : null
}

// Возвращает секунды или null, если строка не распознана
export function parseDuration(text) {
    const t = String(text).trim().toLowerCase()

    // HH:MM:SS, минуты и секунды строго до 59
    const clock = t.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/)
    if (clock) {
        const [, h, m, s] = clock.map(Number)
        return m > 59 || s > 59 ? null : toSeconds(h * 3600 + m * 60 + s)
    }

    // Голое число - минуты, как и раньше
    if (/^\d+(?:[.,]\d+)?$/.test(t)) return toSeconds(Number(t.replace(',', '.')) * 60)

    // "10 000" - пробел внутри числа, а не разделитель
    if (/\d\s+\d/.test(t)) return null

    // Библиотека молча пропускает неизвестные единицы, поэтому проверяем каждый токен сами
    const tokens = [...t.matchAll(TOKEN_RE)]
    if (!tokens.length || t.replace(/\s+/g, '') !== tokens.map(m => m[1] + m[2]).join('')) return null
    for (const [, , unit] of tokens) {
        if (unit && typeof parse.unit[unit] !== 'number') return null
    }

    const ms = parse(t)
    return ms ? toSeconds(ms / 1000) : null
}

export function formatDuration(sec) {
    return [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map(pad2).join(':')
}

export class DurationInput {
    constructor(input, hintEl) {
        this.input = input
        this.hint = hintEl
        this.defaultHint = hintEl.textContent
    }

    get seconds() {
        return parseDuration(this.input.value)
    }

    set seconds(sec) {
        this.input.value = formatDuration(sec)
    }

    // Проверяет поле: при ошибке показывает её, при успехе - посчитанное итоговое время.
    // force - показать ошибку даже для пустого поля (при отправке формы)
    check(force = false) {
        const raw = this.input.value.trim()
        const sec = this.seconds
        const ok = sec !== null
        const bad = !ok && (raw !== '' || force)

        this.input.classList.toggle('invalid', bad)
        this.hint.classList.toggle('error', bad)
        if (bad) this.hint.textContent = Locale.get('duration.error')
        else if (ok) this.hint.textContent = Locale.get('duration.total', {time: formatDuration(sec)})
        else this.hint.textContent = this.defaultHint
        return ok
    }

    setVisible(on) {
        this.input.hidden = !on
        this.hint.hidden = !on
    }

    focus() {
        this.input.focus()
    }

    onInput(fn) {
        this.input.addEventListener('input', fn)
    }
}

// ---------- Выбор шрифта текста ----------
// Объявляем шрифты из списка. Браузер скачает файл только у того шрифта, который выбран
if (FONT_LIST.length) {
    document.head.appendChild(document.createElement('style')).textContent = FONT_LIST.map(f =>
        `@font-face { font-family: '${f.name}'; src: url('/shared/fonts/custom/${encodeURIComponent(f.file).replace(/'/g, '%27')}'); font-display: swap; }`
    ).join('\n')
}

// Шрифты объявлены в fonts.css. Класс меняет переменную --font-main на <html>
// и добавляет класс font-custom, по которому body применяет этот шрифт.
// Без выбора (id '') шрифт остаётся таким, каким его выбирает браузер.

export class FontPicker {
    static OPTIONS = [
        { id: '', get label() { return Locale.get('ui.default') }, family: null },
        { id: 'onest', label: 'Onest', family: "'Onest', sans-serif" },
        { id: 'unbounded', label: 'Unbounded', family: "'Unbounded', sans-serif" },
        // остальные берутся из папки shared/fonts/custom, список собирает scripts/fonts.mjs
        ...FONT_LIST.map(f => ({ id: 'custom:' + f.name, label: f.name, family: `'${f.name}', sans-serif` })),
    ]

    // встроенные и загруженные пользователем
    static all() {
        return [...FontPicker.OPTIONS, ...userFontNames().map(name => ({ id: USER_PREFIX + name, label: name, family: userFamily(name) }))]
    }

    // Применяет шрифт по id и возвращает id, который реально применён.
    static apply(id, root = document.documentElement) {
        // свой шрифт может ещё читаться из базы, поэтому он принимается по одному id
        const option = id?.startsWith(USER_PREFIX)
            ? { id, family: userFamily(id.slice(USER_PREFIX.length)) }
            : FontPicker.OPTIONS.find(o => o.id === id)
        if (!option || !option.family) {
            root.classList.remove('font-custom')
            root.style.removeProperty('--font-main')
            return ''
        }
        root.style.setProperty('--font-main', option.family)
        root.classList.add('font-custom')
        return option.id
    }
}

// ---------- Генераторы элементов ----------
// Создают DOM без вёрстки страницы. Используются в модальных окнах (modal.js), но подходят и для любой страницы.

export function h(tag, attrs = {}, ...children) {
    const n = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue
        if (k === 'text') n.textContent = v
        else if (k === 'class') n.className = v
        else n.setAttribute(k, v === true ? '' : String(v))
    }
    n.append(...children.filter(c => c !== null && c !== undefined && c !== false))
    return n
}

let uidSeq = 0
const uid = () => 'ui-' + (++uidSeq)

let fieldStyled = false
function injectFieldStyle() {
    if (fieldStyled) return
    fieldStyled = true
    const s = document.createElement('style')
    s.textContent = `
.ui-form { display: flex; flex-direction: column; gap: 0.9em; }
.ui-field { display: flex; flex-direction: column; gap: 0.35em; min-width: 0; }
.ui-field > label.ui-label { font-weight: 600; font-size: 0.95em; }
.ui-field input[type=text], .ui-field input[type=number], .ui-field input[type=password],
.ui-field input[type=email], .ui-field input[type=url], .ui-field textarea, .ui-field select {
    width: 100%; box-sizing: border-box; padding: 0.5em 0.7em; border-radius: var(--radius);
    border: 1px solid var(--border-color); background: var(--element-color); color: var(--text-color); font: inherit;
}
.ui-field textarea { min-height: 5em; resize: vertical; }
.ui-field .invalid { border-color: var(--wrong-color) !important; }
.ui-check, .ui-radio { display: flex; align-items: center; gap: 0.5em; cursor: pointer; }
.ui-check input, .ui-radio input { accent-color: var(--accent-color); width: 1.1em; height: 1.1em; margin: 0; flex: none; }
.ui-range { display: flex; align-items: center; gap: 0.6em; }
.ui-range input { flex: 1; accent-color: var(--accent-color); }
.ui-range output { min-width: 3.5em; text-align: right; color: var(--text-muted-color); font-size: 0.9em; }
.ui-group { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.45em; min-width: 0; }
.ui-group legend { font-weight: 600; padding: 0; margin-bottom: 0.3em; }
.ui-hint { margin: 0; font-size: 0.85em; color: var(--text-muted-color); }
.ui-hint.error { color: var(--wrong-color); }
.ui-hint[hidden] { display: none; }
`
    document.head.append(s)
}

// Общая обёртка поля: подпись, элемент, подсказка, строка ошибки.
// Возвращает объект поля: {name, type, wrap, input, hintEl, read(), set(v), setError(msg), focus()}
function makeField(spec, type, control, input) {
    injectFieldStyle()
    const hintEl = h('p', { class: 'ui-hint', text: spec.hint ?? '', hidden: !spec.hint })
    const errEl = h('p', { class: 'ui-hint error', hidden: true })
    const wrap = h('div', { class: 'ui-field' }, control, hintEl, errEl)
    if (spec.label && type !== 'checkbox' && type !== 'radio' && type !== 'range') {
        wrap.prepend(h('label', { class: 'ui-label', for: input.id, text: spec.label }))
    }
    const field = {
        name: spec.name ?? input.name ?? input.id,
        type,
        wrap,
        input,
        hintEl,
        read: () => input.value,
        set: v => { input.value = v ?? '' },
        focus: () => input.focus(),
        setError(msg) {
            errEl.textContent = msg ?? ''
            errEl.hidden = !msg
            input.classList.toggle('invalid', !!msg)
            input.setAttribute('aria-invalid', msg ? 'true' : 'false')
        }
    }
    return field
}

// Текст, пароль, e-mail, URL, число
export function textField(spec = {}) {
    const input = h('input', {
        type: spec.inputType ?? 'text',
        id: uid(),
        name: spec.name,
        placeholder: spec.placeholder,
        maxlength: spec.maxLength,
        autocomplete: spec.autocomplete ?? 'off',
        required: spec.required
    })
    input.value = spec.value ?? ''
    if (spec.autofocus) input.dataset.autofocus = ''
    const f = makeField(spec, 'text', input, input)
    f.read = () => input.value.trim()
    return f
}

export function textareaField(spec = {}) {
    const ta = h('textarea', { id: uid(), name: spec.name, placeholder: spec.placeholder, maxlength: spec.maxLength, rows: spec.rows ?? 4 })
    ta.value = spec.value ?? ''
    if (spec.autofocus) ta.dataset.autofocus = ''
    const f = makeField(spec, 'textarea', ta, ta)
    f.read = () => ta.value.trim()
    return f
}

// options: ['a', 'b'] или [{value, label}]
export function selectField(spec = {}) {
    const sel = h('select', { id: uid(), name: spec.name })
    for (const o of spec.options ?? []) {
        const opt = typeof o === 'string' ? { value: o, label: o } : o
        sel.append(h('option', { value: opt.value, text: opt.label ?? opt.value }))
    }
    sel.value = spec.value ?? sel.options[0]?.value ?? ''
    const f = makeField(spec, 'select', sel, sel)
    f.read = () => sel.value
    return f
}

export function checkboxField(spec = {}) {
    const input = h('input', { type: 'checkbox', id: uid(), name: spec.name })
    input.checked = !!spec.checked
    const label = h('label', { class: 'ui-check', for: input.id }, input, h('span', { text: spec.label ?? '' }))
    const f = makeField({ ...spec, label: null }, 'checkbox', label, input)
    f.read = () => input.checked
    f.set = v => { input.checked = !!v }
    return f
}

// options: [{value, label}] или строки, значение - выбранный
export function radioField(spec = {}) {
    const name = spec.name ?? uid()
    const fieldset = h('fieldset', { class: 'ui-group' })
    if (spec.label) fieldset.append(h('legend', { text: spec.label }))
    const inputs = (spec.options ?? []).map(o => {
        const opt = typeof o === 'string' ? { value: o, label: o } : o
        const input = h('input', { type: 'radio', name, value: opt.value })
        input.checked = opt.value === spec.value
        fieldset.append(h('label', { class: 'ui-radio' }, input, h('span', { text: opt.label ?? opt.value })))
        return input
    })
    const f = makeField({ ...spec, label: null }, 'radio', fieldset, inputs[0] ?? fieldset)
    f.input = inputs[0]
    f.read = () => inputs.find(i => i.checked)?.value ?? null
    f.set = v => inputs.forEach(i => { i.checked = i.value === v })
    f.focus = () => (inputs.find(i => i.checked) ?? inputs[0])?.focus()
    return f
}

export function rangeField(spec = {}) {
    const min = spec.min ?? 0
    const max = spec.max ?? 100
    const step = spec.step ?? 1
    const unit = spec.unit ?? ''
    const input = h('input', { type: 'range', id: uid(), name: spec.name, min, max, step })
    input.value = spec.value ?? min
    const out = h('output', { text: input.value + unit })
    input.addEventListener('input', () => { out.textContent = input.value + unit })
    const control = h('div', { class: 'ui-range' }, input, out)
    const f = makeField({ ...spec, label: null }, 'range', control, input)
    if (spec.label) f.wrap.prepend(h('label', { class: 'ui-label', for: input.id, text: spec.label }))
    f.read = () => Number(input.value)
    f.set = v => { input.value = v; out.textContent = input.value + unit }
    return f
}

// Ввод длительности: значение в секундах или null. Проверку берёт на себя DurationInput из этого же файла.
export function durationField(spec = {}) {
    const input = h('input', { type: 'text', id: uid(), name: spec.name, placeholder: spec.placeholder ?? Locale.get('duration.placeholder') })
    input.value = spec.value ?? ''
    if (spec.autofocus) input.dataset.autofocus = ''
    const f = makeField({ ...spec, hint: spec.hint ?? Locale.get('duration.hint') }, 'duration', input, input)
    const dur = new DurationInput(input, f.hintEl)
    f.duration = dur
    f.read = () => dur.seconds
    f.validate = (force = false) => dur.check(force)
    return f
}

const FIELD_BUILDERS = {
    text: textField,
    textarea: textareaField,
    select: selectField,
    checkbox: checkboxField,
    radio: radioField,
    range: rangeField,
    duration: durationField
}

// Собирает набор полей из описаний: [{type, name, label, ...}]
// Возвращает {root, fields (Map name -> поле), values(), get(name), clearErrors(), focusFirst()}
export function buildFields(specs = []) {
    injectFieldStyle()
    const root = h('div', { class: 'ui-form' })
    const fields = new Map()
    for (const spec of specs) {
        const build = FIELD_BUILDERS[spec.type ?? 'text']
        if (!build) throw new Error(Locale.get('error.unknownField', {type: spec.type}))
        const f = build(spec)
        fields.set(f.name, f)
        root.append(f.wrap)
    }
    return {
        root,
        fields,
        get: name => fields.get(name) ?? null,
        values: () => Object.fromEntries([...fields].map(([k, f]) => [k, f.read()])),
        clearErrors: () => fields.forEach(f => f.setError(null)),
        focusFirst() {
            const first = [...fields.values()].find(f => f.focus)
            first?.focus()
        }
    }
}

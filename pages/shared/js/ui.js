import { FONT_LIST } from '/shared/js/font-list.js'
import { pad2 } from '/shared/js/shared.js'
import { USER_PREFIX, userFamily, userFontNames } from '/shared/js/fonts.js'
import parse from '/shared/js/vendor/parse-duration/index.js'
import ru from '/shared/js/vendor/parse-duration/locale/ru.js'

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
        btn.textContent = 'Не показывать'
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
        if (bad) this.hint.textContent = 'Не понял время. Примеры: 10 сек, 20 мин, 10000 сек, 2 ч, 01:30:00'
        else if (ok) this.hint.textContent = `Итого: ${formatDuration(sec)}`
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
        { id: '', label: 'По умолчанию', family: null },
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

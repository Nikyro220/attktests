// Общий модуль окон: диалоги с кнопками, подтверждение, alert, ввод, формы и уведомления.
//
//   modal.confirm({message, okText, cancelText, danger})        -> Promise<boolean>
//   modal.alert({message, okText})                              -> Promise<void>
//   modal.prompt({message, value, placeholder, validate})       -> Promise<string|null>
//   modal.form({fields, validate, message})                     -> Promise<values|null>
//   modal.open({title, content, buttons, onAction, onReady})    -> Promise<value|null>
//   modal.toast(text, {type, duration})                         -> {close()}
//   modal.closeAll()
//
// Поля берутся из ui.js (textField, checkboxField, selectField, radioField, rangeField, durationField, textareaField).
//
// form: fields - описания полей ({type, name, label, ...}); у каждого поля можно задать
//   required: true и validate(value, values) -> текст ошибки. Общая validate(values) возвращает
//   строку (ошибка всего окна) или объект {имяПоля: текст}.
//
// open: buttons - [{label, value, variant: 'primary'|'danger'|'ghost', autofocus}].
//   onAction(value, ctl): если задан, окно не закрывается само. ctl: close(result), setBusy(bool),
//   setError(text), button(value), dialog.
// Esc и клик по фону закрывают окно, если не задано dismissable: false.

import { Locale } from '/shared/js/locales.js'
import { buildFields, textField, textareaField, h } from '/shared/js/ui.js'

const STYLE = `
.md-dialog {
    width: var(--modal-width);
    min-width: min(480px, 100%);
    max-width: 100%;
    max-height: 90vh;
    overflow-y: auto;
    padding: 1.5em;
    box-sizing: border-box;
    border-radius: var(--radius);
    background-color: var(--modal-color);
    color: var(--text-color);
    border: 1px solid var(--border-color);
    box-shadow: 0 10px 40px var(--shadow-color);
    font-family: inherit;
}
.md-dialog[data-size="sm"] { width: min(320px, 100%); min-width: 0; }
.md-dialog[data-size="lg"] { width: min(680px, 100%); }
.md-dialog:not([open]) { display: none; }
.md-dialog::backdrop { background: rgb(0 0 0 / var(--dim)); }
.md-title { margin: 0 0 0.6em; color: var(--accent-color); font-weight: 600; }
.md-message { margin: 0 0 1em; line-height: 1.4; white-space: pre-line; }
.md-content > * + * { margin-top: 0.8em; }
.md-error { margin: 0.6em 0 0; color: var(--wrong-color); font-size: 0.9em; }
.md-error[hidden] { display: none; }
.md-foot { display: flex; flex-direction: row; flex-wrap: wrap; gap: 0.6em; margin-top: 1.2em; }
.md-btn {
    flex: 1 1 8em;
    width: auto;
    padding: 0.65em 1.2em;
    border-radius: var(--radius);
    border: 1px solid var(--border-color);
    background: var(--element-color);
    color: var(--text-color);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
}
.md-btn:hover:not(:disabled) { background: var(--element-hover-color); }
.md-btn:disabled { opacity: 0.4; cursor: default; }
.md-btn.primary { background: var(--button-accent-color); color: var(--button-text-color, #fff); border-color: transparent; }
.md-btn.primary:hover:not(:disabled) { background: var(--button-accent-hover-color); }
.md-btn.danger { background: var(--wrong-color); color: #fff; border-color: var(--wrong-color); }
.md-btn.danger:hover:not(:disabled) { background: var(--wrong-color); filter: brightness(1.1); }
.md-btn.ghost { background: transparent; }
.md-btn:focus-visible { outline: 2px solid var(--accent-color); outline-offset: 2px; }
.md-dialog.md-busy { cursor: progress; }
.md-dialog.md-busy .md-foot button { pointer-events: none; }
.md-toasts {
    position: fixed;
    left: 50%;
    bottom: calc(1em + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    gap: 0.5em;
    z-index: 2000;
    width: min(420px, 92vw);
    pointer-events: none;
}
.md-toast {
    padding: 0.7em 1em;
    border-radius: var(--radius);
    background: var(--modal-color);
    color: var(--text-color);
    border: 1px solid var(--border-color);
    box-shadow: 0 6px 20px var(--shadow-color);
    pointer-events: auto;
    cursor: pointer;
    animation: md-in 0.2s ease-out;
}
.md-toast.ok { border-left: 4px solid var(--correct-color); }
.md-toast.error { border-left: 4px solid var(--wrong-color); }
.md-toast.warn { border-left: 4px solid var(--unsure-color); }
.md-toast.out { opacity: 0; transition: opacity 0.25s; }
@keyframes md-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .md-toast { animation: none; } }
`

let styled = false
function injectStyle() {
    if (styled) return
    styled = true
    const el = document.createElement('style')
    el.textContent = STYLE
    document.head.appendChild(el)
}

// Счётчик нужен, потому что окна могут открываться друг в друге
let scrollLocks = 0
function lockScroll() {
    if (scrollLocks++ === 0) document.documentElement.style.overflow = 'hidden'
}
function unlockScroll() {
    if (--scrollLocks <= 0) {
        scrollLocks = 0
        document.documentElement.style.overflow = ''
    }
}

function fillContent(host, content) {
    const items = Array.isArray(content) ? content : [content]
    for (const item of items) {
        if (item === null || item === undefined || item === false) continue
        if (item instanceof Node) host.append(item)
        else host.append(h('p', { class: 'md-message', text: String(item) }))
    }
}

function open({
    title = '',
    content = null,
    buttons = null,
    onAction = null,
    onReady = null,
    defaultValue = null,
    size = 'md',
    dismissable = true,
    backdropClose = true,
    className = ''
} = {}) {
    injectStyle()
    return new Promise(resolve => {
        const previous = document.activeElement
        const d = h('dialog', { class: ('md-dialog ' + className).trim(), 'data-size': size })
        if (title) {
            d.setAttribute('aria-label', title)
            d.append(h('h2', { class: 'md-title', text: title }))
        }
        const body = h('div', { class: 'md-content' })
        fillContent(body, content)
        d.append(body)

        const error = h('p', { class: 'md-error', hidden: true })
        d.append(error)

        const foot = h('div', { class: 'md-foot' })
        const list = buttons ?? [{ label: Locale.get('ui.ok'), value: true, variant: 'primary', autofocus: true }]
        const buttonEls = new Map()
        for (const b of list) {
            const btn = h('button', { type: 'button', class: ('md-btn ' + (b.variant ?? '')).trim(), text: b.label, 'data-autofocus': b.autofocus ? '' : null })
            btn.addEventListener('click', () => {
                if (onAction) onAction(b.value, ctl)
                else ctl.close(b.value)
            })
            buttonEls.set(b.value, btn)
            foot.append(btn)
        }
        d.append(foot)

        let result = defaultValue
        const ctl = {
            dialog: d,
            close(value) {
                result = value
                d.close()
            },
            setBusy(on) {
                d.classList.toggle('md-busy', !!on)
                foot.querySelectorAll('button').forEach(b => { b.disabled = !!on })
            },
            setError(text) {
                error.textContent = text ?? ''
                error.hidden = !text
            },
            button(value) {
                return buttonEls.get(value) ?? null
            }
        }

        if (!dismissable) d.addEventListener('cancel', e => e.preventDefault())
        if (backdropClose && dismissable) {
            // клик по фону попадает в сам <dialog>; клик с клавиатуры идёт по кнопке, поэтому его не считаем
            d.addEventListener('click', e => {
                if (e.target !== d) return
                const r = d.getBoundingClientRect()
                const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
                if (outside) d.close()
            })
        }

        d.addEventListener('close', () => {
            d.remove()
            unlockScroll()
            if (previous && previous.focus && document.contains(previous)) previous.focus()
            resolve(result)
        })

        document.body.append(d)
        lockScroll()
        if (onReady) onReady(ctl)
        d.showModal()
        const focusTarget = d.querySelector('[data-autofocus]')
        if (focusTarget) focusTarget.focus()
    })
}

function confirm({ title = '', message, okText, cancelText, danger = false } = {}) {
    return open({
        title,
        content: message,
        defaultValue: false,
        buttons: [
            { label: cancelText ?? Locale.get('ui.cancel'), value: false, variant: 'secondary', autofocus: true },
            { label: okText ?? Locale.get('ui.confirm'), value: true, variant: danger ? 'danger' : 'primary' }
        ]
    }).then(v => v === true)
}

function alert({ title = '', message, okText } = {}) {
    return open({
        title,
        content: message,
        buttons: [{ label: okText ?? Locale.get('ui.ok'), value: true, variant: 'primary', autofocus: true }]
    }).then(() => undefined)
}

// Пара кнопок «Отмена» и «Сохранить» для окон с вводом
function saveCancelButtons(cancelText, okText) {
    return [
        { label: cancelText ?? Locale.get('ui.cancel'), value: null, variant: 'secondary' },
        { label: okText ?? Locale.get('ui.save'), value: 'ok', variant: 'primary' }
    ]
}

// Ввод одной строки (или нескольких, если multiline). Возвращает текст или null при отмене.
function prompt({
    title = '',
    message = '',
    value = '',
    placeholder = '',
    okText,
    cancelText,
    validate = null,
    multiline = false,
    inputType = 'text',
    maxLength = null
} = {}) {
    const spec = { value, placeholder, maxLength, autofocus: true }
    const field = multiline ? textareaField(spec) : textField({ ...spec, inputType })

    return open({
        title,
        content: [message || null, field.wrap],
        defaultValue: null,
        buttons: saveCancelButtons(cancelText, okText),
        onAction(v, ctl) {
            if (v === null) return ctl.close(null)
            const text = field.read()
            const err = validate ? validate(text) : null
            if (err) {
                field.setError(err)
                return
            }
            ctl.close(text)
        },
        onReady(ctl) {
            field.input.addEventListener('input', () => field.setError(null))
            if (!multiline) {
                field.input.addEventListener('keydown', e => {
                    if (e.key === 'Enter') {
                        e.preventDefault()
                        ctl.button('ok')?.click()
                    }
                })
            }
        }
    })
}

const isEmpty = v => v === null || v === undefined || v === '' || v === false

// Окно с набором полей. Возвращает объект {имя: значение} или null при отмене.
function form({
    title = '',
    message = '',
    fields = [],
    validate = null,
    okText,
    cancelText,
    size = 'md'
} = {}) {
    const built = buildFields(fields)

    return open({
        title,
        size,
        content: [message || null, built.root],
        defaultValue: null,
        buttons: saveCancelButtons(cancelText, okText),
        onAction(v, ctl) {
            if (v === null) return ctl.close(null)
            built.clearErrors()
            ctl.setError(null)

            const values = built.values()
            let firstBad = null
            const mark = (name, msg) => {
                built.get(name)?.setError(msg)
                if (!firstBad) firstBad = built.get(name)
            }

            for (const spec of fields) {
                const v2 = values[spec.name]
                const fld = built.get(spec.name)
                if (spec.type === 'duration' && fld?.input.value.trim() !== '' && v2 === null) {
                    mark(spec.name, Locale.get('ui.badDuration'))
                    continue
                }
                if (spec.required && isEmpty(v2)) {
                    mark(spec.name, Locale.get('ui.required'))
                    continue
                }
                if (spec.validate) {
                    const msg = spec.validate(v2, values)
                    if (msg) mark(spec.name, msg)
                }
            }

            if (validate) {
                const res = validate(values)
                if (typeof res === 'string') ctl.setError(res)
                else if (res && typeof res === 'object') {
                    for (const [name, msg] of Object.entries(res)) mark(name, msg)
                }
            }

            if (firstBad || ctl.dialog.querySelector('.md-error:not([hidden])')) {
                firstBad?.focus()
                return
            }
            ctl.close(values)
        },
        onReady(ctl) {
            // Enter в однострочных полях отправляет окно
            built.root.addEventListener('keydown', e => {
                const t = e.target
                const textual = t.tagName === 'INPUT' && !['checkbox', 'radio', 'range'].includes(t.type)
                if (e.key === 'Enter' && textual) {
                    e.preventDefault()
                    ctl.button('ok')?.click()
                }
            })
            built.fields.forEach(f => f.input?.addEventListener('input', () => f.setError(null)))
        }
    })
}

// Неблокирующее уведомление внизу экрана
function toast(text, { type = 'info', duration = 3000 } = {}) {
    injectStyle()
    let box = document.querySelector('.md-toasts')
    if (!box) {
        box = h('div', { class: 'md-toasts', role: 'status', 'aria-live': 'polite' })
        document.body.append(box)
    }
    const t = h('div', { class: 'md-toast ' + type, text })
    box.append(t)
    let timer = null
    const close = () => {
        clearTimeout(timer)
        if (!t.isConnected) return
        t.classList.add('out')
        setTimeout(() => t.remove(), 250)
    }
    if (duration > 0) timer = setTimeout(close, duration)
    t.addEventListener('click', close)
    return { close }
}

function closeAll() {
    document.querySelectorAll('dialog.md-dialog').forEach(d => d.close())
}

export const modal = { open, confirm, alert, prompt, form, toast, closeAll }
export { open, confirm, alert, prompt, form, toast, closeAll }

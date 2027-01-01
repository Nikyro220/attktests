// Всплывающая подсказка с точным временем для элементов, где оно показано.
// Подключается при загрузке страницы и работает при наведении мыши.

import { LOCALE, UI, MS } from '/shared/js/shared.js'
import { formatDHMS } from '/shared/js/utils.js'
import { Locale } from '/shared/js/locales.js'

const tip = document.createElement('div')
tip.style.cssText = `
    position:fixed;
    left:0;
    top:0;
    display:none;
    background:var(--modal-color);
    color:var(--text-color);
    border:1px solid var(--border-color);
    padding:4px 8px;
    border-radius:var(--radius);
    font-size:13px;
    pointer-events:none;
`
document.body.append(tip)

let current = null
let timer = null

function getText(el, target) {
    const diff = target - Date.now()

    if (diff <= 0) {
        const date = target.toLocaleString(LOCALE)
        const past = el.dataset.labelPast
        return past ? `${past} ${date}` : date
    }

    return `${el.dataset.label || Locale.get(UI.LABEL_LEFT)} ${formatDHMS(diff)}`
}

function refresh() {
    if (current) tip.textContent = getText(current.el, current.target)
}

function showTip(el, target) {
    current = { el, target }
    tip.style.display = 'block'
    refresh()
    // Таймер работает только пока открыта подсказка
    timer ??= setInterval(refresh, MS.SECOND)
}

function moveTip(e) {
    tip.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 16}px)`
}

function hideTip() {
    current = null
    tip.style.display = 'none'
    clearInterval(timer)
    timer = null
}

for (const el of document.querySelectorAll('time[datetime]')) {
    const target = new Date(el.getAttribute('datetime'))
    if (isNaN(target)) continue

    el.addEventListener('mouseenter', () => showTip(el, target))
    el.addEventListener('mousemove', moveTip)
    el.addEventListener('mouseleave', hideTip)
}
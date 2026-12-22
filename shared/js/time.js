const tip = document.createElement('div')
tip.style.cssText = `
    position:fixed;
    display:none;
    background:var(--modal-color);
    color:var(--text-color);
    border:1px solid var(--border-color);
    padding:4px 8px;
    border-radius:6px;
    font-size:13px;
    pointer-events:none;
`
document.body.append(tip)

let current = null

function getText(el, target) {
    const diff = target-new Date()

    if (diff <= 0) {
        const past = el.dataset.labelPast
        return past ? `${past} ${target.toLocaleString('ru-RU')}` : target.toLocaleString('ru-RU')
    }

    const label = el.dataset.label || 'Осталось:'
    const d = Math.floor(diff/86400000)
    const h = Math.floor(diff%86400000/3600000)
    const m = Math.floor(diff%3600000/60000)
    const s = Math.floor(diff%60000/1000)
    return `${label} ${d}д ${h}ч ${m}м ${s}с`
}

function showTip(el, target) {
    current = { el, target }
    tip.style.display = 'block'
    tip.textContent = getText(el, target)
}

function moveTip(e) {
    tip.style.left = e.clientX+12+'px'
    tip.style.top = e.clientY+16+'px'
}

function hideTip() {
    current = null
    tip.style.display = 'none'
}

document.querySelectorAll('time[datetime]').forEach(el => {
    const target = new Date(el.getAttribute('datetime'))
    if (isNaN(target)) return

    el.onmouseenter = () => showTip(el, target)
    el.onmousemove = moveTip
    el.onmouseleave = hideTip
})

setInterval(() => {
    if (current) tip.textContent = getText(current.el, current.target)
}, 1000)
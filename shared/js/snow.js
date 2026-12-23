import { SNOW, STORAGE } from '/shared/js/shared.js'
import { readJSON, writeJSON } from '/shared/js/utils.js'

const root = document.documentElement
const piles = new Map() // el -> { h: number[], max: number, }
const savedRaw = readJSON(STORAGE.SNOW, [])
const savedPiles = new Map(Array.isArray(savedRaw) ? savedRaw : [])

let falling = []
let canvas = null
let ctx = null
let frame = 0
let lastSave = 0

const maxFor = el => (el.matches('.card') ? SNOW.MAX_CARD : SNOW.MAX_OTHER)

function saveSnow() {
    writeJSON(STORAGE.SNOW, [...piles].map(([el, p]) => [
        el.dataset.snowId,
        p.h.map(v => Math.round(v * 100) / 100)
    ]))
    lastSave = performance.now()
}

function resize() {
    const k = devicePixelRatio || 1
    canvas.width = innerWidth * k
    canvas.height = innerHeight * k
    ctx.setTransform(k, 0, 0, k, 0, 0)
}

function getPile(el, width) {
    const n = Math.ceil(width / SNOW.STEP)
    let pile = piles.get(el)

    if (!pile) {
        const saved = savedPiles.get(el.dataset.snowId) || []
        pile = { h: Array.from({ length: n }, (_, i) => saved[i] || 0), max: maxFor(el) }
        piles.set(el, pile)
    } else if (pile.h.length !== n) {
        pile.h = Array.from({ length: n }, (_, i) => pile.h[i] || 0)
    }
    return pile
}

function accumulate({ h, max }) {
    const n = h.length
    for (let j = 0; j < n / SNOW.DENSITY; j++) {
        const i = Math.random() * n | 0
        const edge = Math.min(1, (Math.min(i, n - 1 - i) + 1) / 4)
        if (Math.random() < 0.5) {
            h[i] = Math.min(max * edge, h[i] + SNOW.AMOUNT)
        }
    }
}

function drawPile({ h }, r) {
    ctx.beginPath()
    ctx.moveTo(r.left, r.top + 1)
    for (let i = 0; i < h.length; i++) {
        const smooth = ((h[i - 1] || 0) + h[i] * 2 + (h[i + 1] || 0)) / 4
        ctx.lineTo(r.left + Math.min(r.width, i * SNOW.STEP + SNOW.STEP / 2), r.top + 1 - smooth)
    }
    ctx.lineTo(r.right, r.top + 1)
    ctx.fill()
}

function draw() {
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    ctx.fillStyle = root.dataset.snowColor || '#dcefff'

    for (const el of piles.keys()) {
        if (!el.isConnected) piles.delete(el)
    }

    for (const el of document.querySelectorAll('.card, button')) {
        if (el.closest('dialog')) continue
        if (!el.dataset.snowId) el.dataset.snowId = crypto.randomUUID()

        const r = el.getBoundingClientRect()
        if (!r.width) continue

        const pile = getPile(el, r.width)
        accumulate(pile)
        drawPile(pile, r)
    }

    falling = falling.filter(f => f.y < innerHeight)
    ctx.beginPath()
    for (const f of falling) {
        f.vy += 0.25
        f.x += f.vx
        f.y += f.vy
        ctx.moveTo(f.x + f.r, f.y)
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
    }
    ctx.fill()

    if (performance.now() - lastSave > SNOW.SAVE_INTERVAL) saveSnow()

    frame = requestAnimationFrame(draw)
}

function shake(x, y) {
    if (!canvas) return

    for (const [el, pile] of piles) {
        const r = el.getBoundingClientRect()
        if (
            x < r.left - 20 ||
            x > r.right + 20 ||
            y < r.top - 30 ||
            y > r.top + Math.min(r.height, 50)
        ) continue

        const { h } = pile
        for (let i = 0; i < h.length; i++) {
            const v = h[i]
            const px = r.left + i * SNOW.STEP
            if (v < 0.5 || Math.abs(px - x) > 30) continue

            h[i] = 0
            if (falling.length < SNOW.MAX_PARTICLES) {
                falling.push({
                    x: px,
                    y: r.top - v / 2,
                    vx: (Math.random() - 0.5) * 3,
                    vy: -Math.random() * 2,
                    r: 1 + v / 5
                })
            }
        }
    }
}

function toggle() {
    const on = root.classList.contains('anim-snow')

    if (on && !canvas) {
        canvas = document.createElement('canvas')
        canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99'
        document.body.append(canvas)
        ctx = canvas.getContext('2d')
        resize()
        draw()
    } else if (!on && canvas) {
        saveSnow()
        cancelAnimationFrame(frame)
        canvas.remove()
        canvas = null
        ctx = null
        piles.clear()
        falling = []
    }
}

addEventListener('resize', () => canvas && resize())
addEventListener('pagehide', () => canvas && saveSnow())

addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') shake(e.clientX, e.clientY)
})

const touch = e => {
    for (const t of e.touches) shake(t.clientX, t.clientY)
}
addEventListener('touchstart', touch, { passive: true })
addEventListener('touchmove', touch, { passive: true })

new MutationObserver(toggle).observe(root, { attributes: true, attributeFilter: ['class'] })

toggle()
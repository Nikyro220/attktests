
// Снег на карточках и кнопках. Работает, пока включена анимация «Снегопад».

const root = document.documentElement
const STEP = 4
const SNOW_DENSITY = 80
const SNOW_AMOUNT = 0.4
const STORAGE_KEY = 'snow-piles'

const piles = new Map()
let falling = []
let canvas, ctx, frame

const max = el => el.matches('.card') ? 14 : 7

function saveSnow() {
    const data = [...piles].map(([el, h]) => [
        el.dataset.snowId,
        h
    ])

    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

function loadSnow() {
    try {
        return new Map(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'))
    } catch {
        return new Map()
    }
}

const savedPiles = loadSnow()

function resize() {
    const k = devicePixelRatio || 1
    canvas.width = innerWidth * k
    canvas.height = innerHeight * k
    ctx.setTransform(k, 0, 0, k, 0, 0)
}

function draw() {
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    ctx.fillStyle = root.dataset.snowColor || '#dcefff'

    for (const el of piles.keys()) {
        if (!el.isConnected) piles.delete(el)
    }

    document.querySelectorAll('.card, button').forEach(el => {
        if (el.closest('dialog')) return

        if (!el.dataset.snowId) {
            el.dataset.snowId = crypto.randomUUID()
        }

        const r = el.getBoundingClientRect()
        if (!r.width) return

        const n = Math.ceil(r.width / STEP)
        let h = piles.get(el)

        if (!h) {
            const saved = savedPiles.get(el.dataset.snowId)
            h = saved ? [...saved] : []
            h.length = n

            for (let i = 0; i < n; i++) h[i] ??= 0

            piles.set(el, h)
        }

        // Подсыпаем снег
        for (let j = 0; j < n / SNOW_DENSITY; j++) {
            const i = Math.random() * n | 0
            const edge = Math.min(1, (Math.min(i, n - 1 - i) + 1) / 4)

            if (Math.random() < 0.5) {
                h[i] = Math.min(max(el) * edge, h[i] + SNOW_AMOUNT)
            }
        }

        ctx.beginPath()
        ctx.moveTo(r.left, r.top + 1)

        h.forEach((v, i) => {
            const smooth = ((h[i - 1] || 0) + v * 2 + (h[i + 1] || 0)) / 4
            ctx.lineTo(r.left + Math.min(r.width, i * STEP + STEP / 2), r.top + 1 - smooth)
        })

        ctx.lineTo(r.right, r.top + 1)
        ctx.fill()
    })

    falling = falling.filter(f => f.y < innerHeight)

    for (const f of falling) {
        f.vy += 0.25
        f.x += f.vx
        f.y += f.vy

        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
    }

    if (frame % 120 === 0) saveSnow()

    frame = requestAnimationFrame(draw)
}

function shake(x, y) {
    if (!canvas) return

    let changed = false

    for (const [el, h] of piles) {
        const r = el.getBoundingClientRect()

        if (
            x < r.left - 20 ||
            x > r.right + 20 ||
            y < r.top - 30 ||
            y > r.top + Math.min(r.height, 50)
        ) continue

        h.forEach((v, i) => {
            const px = r.left + i * STEP

            if (v < 0.5 || Math.abs(px - x) > 30) return

            h[i] = 0
            changed = true

            if (falling.length < 300) {
                falling.push({
                    x: px,
                    y: r.top - v / 2,
                    vx: (Math.random() - 0.5) * 3,
                    vy: -Math.random() * 2,
                    r: 1 + v / 5
                })
            }
        })
    }

    if (changed) saveSnow()
}

function toggle() {
    const on = root.classList.contains('anim-snow')

    if (on && !canvas) {
        canvas = document.createElement('canvas')
        canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99'

        document.body.appendChild(canvas)
        ctx = canvas.getContext('2d')

        resize()
        draw()
    } else if (!on && canvas) {
        saveSnow()
        cancelAnimationFrame(frame)
        canvas.remove()
        canvas = null
        piles.clear()
        falling = []
    }
}

addEventListener('resize', () => canvas && resize())

addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') shake(e.clientX, e.clientY)
})

// Touch-события не обрываются, когда палец начинает скроллить страницу
const touch = e => {
    [...e.touches].forEach(t => shake(t.clientX, t.clientY))
}

addEventListener('touchstart', touch, { passive: true })
addEventListener('touchmove', touch, { passive: true })

new MutationObserver(toggle).observe(root, {
    attributes: true,
    attributeFilter: ['class']
})

toggle()

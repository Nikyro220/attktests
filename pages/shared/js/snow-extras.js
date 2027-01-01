// Морозный узор на краях страницы и фигурка снеговика.
// updateFrost пересчитывает узор после бездействия, removeFrost убирает его.
// thaw растапливает узор вокруг точки, drawOutfit рисует наряд снеговика на canvas.

// Морозный узор: после бездействия нарастает от краёв к центру и останавливается, когда мышь двигается
import { snowCfg as cfg } from '/shared/js/snow-config.js'

const GROW_PX_PER_S = 50   // скорость нарастания к центру, px в секунду
const JITTER_PX = 70       // неровность фронта: пятна у края появляются не все разом

let frost = null          // холст с инеем: пятна появляются по одному от края
let patches = []          // все пятна, отсортированы по порогу появления
let nextPatch = 0         // первое пятно, которое ещё не нарисовано
let made = ''
let regrowAt = 0
let grownTo = 0           // на сколько пикселей от края иней уже нарос
let lastGrow = 0
let lastMove = performance.now()

// движение мыши (и пальца) останавливает нарастание
addEventListener('pointermove', () => { lastMove = performance.now() })

const rand = (a, b) => a + Math.random() * (b - a)

// кривое перо инея: ломаная с иголками под случайными углами
function feather(g, x, y, angle, len) {
    g.lineWidth = rand(0.5, 1.4)
    g.beginPath()
    g.moveTo(x, y)
    for (let done = 0; done < len; done += 5) {
        angle += rand(-0.45, 0.45)
        x += Math.cos(angle) * 5
        y += Math.sin(angle) * 5
        g.lineTo(x, y)
        if (Math.random() < 0.7) {
            const side = angle + (Math.random() < 0.5 ? -1 : 1) * rand(0.5, 1.4)
            const needle = rand(3, 11) * (1 - done / len)
            g.lineTo(x + Math.cos(side) * needle, y + Math.sin(side) * needle)
            g.moveTo(x, y)
        }
    }
    g.stroke()
}

// одно пятно: перья от края внутрь и мелкая изморозь вокруг, как в прежнем узоре
function drawPatch(g, p, alpha) {
    g.save()
    g.strokeStyle = g.fillStyle = p.color
    g.lineCap = 'round'
    const size = p.size
    for (let k = rand(2, 7) | 0; k > 0; k--) {
        feather(g, p.x + rand(-size, size) / 2, p.y + rand(-size, size) / 2, p.angle + rand(-1.4, 1.4), size * rand(0.5, 1.3))
    }
    for (let k = size * 3 | 0; k > 0; k--) {
        const a = rand(0, Math.PI * 2), d = Math.random() ** 2 * size * 1.5
        g.globalAlpha = alpha * rand(0.3, 0.9)
        g.fillRect(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1.3, 1.3)
    }
    g.restore()
}

// направление от ближайшего края к центру
function edgeDir(x, y, w, h) {
    const m = Math.min(x, w - x, y, h - y)
    return m === x ? 0 : m === w - x ? Math.PI : m === y ? Math.PI / 2 : -Math.PI / 2
}

// пятна по всей площади; порог появления - расстояние до ближайшего края плюс случайная добавка
function makePatches(color) {
    const w = innerWidth, h = innerHeight
    const n = Math.round(w * h / 9000 * cfg.frostAmount * rand(0.8, 1.2))
    patches = Array.from({ length: n }, () => {
        const x = Math.random() * w, y = Math.random() * h
        return {
            x, y,
            size: rand(10, Math.random() < 0.15 ? 60 : 32) * cfg.frostSize,
            // ветви растут от ближайшего края внутрь
            angle: edgeDir(x, y, w, h) + rand(-0.5, 0.5),
            color,
            t: Math.min(x, w - x, y, h - y) + rand(0, JITTER_PX)
        }
    }).sort((a, b) => a.t - b.t)
    nextPatch = 0
}

function build(color) {
    makePatches(color)
    frost?.remove()
    frost = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight })
    // позади содержимого страницы, но поверх фона
    frost.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none'
    // без этого фон body закрыл бы слой с z-index: -1
    document.body.style.isolation = 'isolate'
    document.body.appendChild(frost)
    revealUpTo(grownTo)
}

// рисует все пятна, чей порог не выше r
function revealUpTo(r) {
    if (!frost) return
    const g = frost.getContext('2d')
    while (nextPatch < patches.length && patches[nextPatch].t <= r) {
        drawPatch(g, patches[nextPatch++], 1)
    }
}

export function removeFrost() {
    frost?.remove()
    frost = null
    made = ''
}

export function updateFrost(color, time) {
    const key = `${innerWidth}:${color}:${cfg.frostAmount}:${cfg.frostSize}`
    if (key !== made) {
        made = key
        build(color)
    }
    frost.style.opacity = cfg.frostOpacity

    // бездействие дольше порога - иней нарастает к центру; движение мыши останавливает
    const idle = cfg.freezeAfter > 0 && performance.now() - lastMove > cfg.freezeAfter * 1000
    const max = Math.max(innerWidth, innerHeight)
    if (idle && grownTo < max) {
        const dt = Math.min(0.1, (time - lastGrow) / 1000 || 0)
        grownTo = Math.min(max, grownTo + GROW_PX_PER_S * dt)
        revealUpTo(grownTo)
    }
    lastGrow = time

    // регенерация подновляет уже нарощенные пятна
    if (cfg.frostRegrow && time > regrowAt && nextPatch > 0) {
        regrowAt = time + 600
        const g = frost.getContext('2d')
        for (let k = 0; k < 3; k++) drawPatch(g, patches[Math.random() * nextPatch | 0], Math.min(1, 0.1 * cfg.frostRegrow))
    }
}

export function thaw(x, y) {
    const radius = cfg.frostThaw
    if (!frost || !radius) return
    const g = frost.getContext('2d')
    const spot = g.createRadialGradient(x, y, radius / 9, x, y, radius)
    spot.addColorStop(0, 'rgba(0,0,0,0.9)')
    spot.addColorStop(1, 'rgba(0,0,0,0)')
    g.globalCompositeOperation = 'destination-out'
    g.fillStyle = spot
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    g.globalCompositeOperation = 'source-over'
}

// шапка зависит от верхнего шара, шарф от среднего; три одинаковых дают корону
const SCARF = { loose: '#d9444f', dense: '#3f78c9', sticky: '#4f9d62' }

function poly(ctx, color, points) {
    ctx.fillStyle = color
    ctx.beginPath()
    for (const p of points) ctx.lineTo(...p)
    ctx.fill()
}

export function drawOutfit(ctx, head, r) {
    const mid = head.on, base = mid.on
    ctx.save()
    ctx.translate(head.x, head.y)

    ctx.fillStyle = '#222'
    ctx.beginPath()
    for (const side of [-1, 1]) {
        ctx.moveTo(side * r * 0.32 + r * 0.11, -r * 0.2)
        ctx.arc(side * r * 0.32, -r * 0.2, r * 0.11, 0, Math.PI * 2)
    }
    ctx.fill()
    poly(ctx, '#f08a24', [[0, 0], [r * 0.95, r * 0.18], [0, r * 0.3]])

    const scarf = SCARF[mid.type] || SCARF.dense
    poly(ctx, scarf, [[-r * 0.85, r * 0.6], [r * 0.85, r * 0.6], [r * 0.7, r * 1.02], [-r * 0.7, r * 1.02]])
    poly(ctx, scarf, [[r * 0.25, r * 0.95], [r * 0.65, r * 0.95], [r * 0.8, r * 1.8], [r * 0.4, r * 1.8]])

    if (head.type === mid.type && mid.type === base.type) {
        poly(ctx, '#f2c14e', [[-r * 0.65, -r * 0.7], [-r * 0.75, -r * 1.55], [-r * 0.3, -r * 1.15], [0, -r * 1.7],
            [r * 0.3, -r * 1.15], [r * 0.75, -r * 1.55], [r * 0.65, -r * 0.7]])
    } else if (head.type === 'dense') { // ведро
        poly(ctx, '#8d99a8', [[-r * 0.75, -r * 0.65], [-r * 0.5, -r * 1.6], [r * 0.5, -r * 1.6], [r * 0.75, -r * 0.65]])
        poly(ctx, '#6c7786', [[-r * 0.8, -r * 0.75], [r * 0.8, -r * 0.75], [r * 0.8, -r * 0.6], [-r * 0.8, -r * 0.6]])
    } else if (head.type === 'loose') { // вязаная шапка
        ctx.fillStyle = '#d9444f'
        ctx.beginPath()
        ctx.arc(0, -r * 0.62, r * 0.75, Math.PI, 0)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.fillRect(-r * 0.8, -r * 0.72, r * 1.6, r * 0.2)
        ctx.beginPath()
        ctx.arc(0, -r * 1.45, r * 0.25, 0, Math.PI * 2)
        ctx.fill()
    } else { // цилиндр
        poly(ctx, '#2b2b33', [[-r * 0.5, -r * 0.75], [-r * 0.5, -r * 1.75], [r * 0.5, -r * 1.75], [r * 0.5, -r * 0.75]])
        poly(ctx, '#2b2b33', [[-r * 0.9, -r * 0.9], [r * 0.9, -r * 0.9], [r * 0.9, -r * 0.7], [-r * 0.9, -r * 0.7]])
        poly(ctx, '#8b7ad6', [[-r * 0.5, -r * 1.12], [r * 0.5, -r * 1.12], [r * 0.5, -r * 0.92], [-r * 0.5, -r * 0.92]])
    }
    ctx.restore()
}

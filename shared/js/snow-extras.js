// Морозный узор по краям экрана и наряды снеговика
import { snowCfg as cfg } from '/shared/js/snow-config.js'

let frost = null      // холст с узором, который оттаивает
let pristine = null   // нетронутый узор, из него мороз нарастает обратно
let made = ''
let regrowAt = 0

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

// пятна инея разного размера в случайных местах краёв
function build(color) {
    const w = innerWidth, h = innerHeight
    pristine = Object.assign(document.createElement('canvas'), { width: w, height: h })
    const g = pristine.getContext('2d')
    g.strokeStyle = g.fillStyle = color
    g.lineCap = 'round'
    const patches = Math.round((w + h) / 130 * rand(0.7, 1.3) * cfg.frostAmount)
    for (let i = 0; i < patches; i++) {
        const t = Math.random(), side = Math.random() * 4 | 0
        const [x, y, inward] = [[t * w, 0, 1], [w, t * h, 2], [t * w, h, 3], [0, t * h, 0]][side]
        const size = rand(10, Math.random() < 0.15 ? 60 : 32) * cfg.frostSize
        for (let k = rand(2, 7) | 0; k > 0; k--) {
            feather(g, x + rand(-size, size) / 2, y + rand(-size, size) / 2, inward * Math.PI / 2 + rand(-1.4, 1.4), size * rand(0.5, 1.3))
        }
        // мелкая изморозь вокруг
        for (let k = size * 3; k > 0; k--) {
            const a = rand(0, Math.PI * 2), d = Math.random() ** 2 * size * 1.5
            g.globalAlpha = rand(0.3, 0.9)
            g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.3, 1.3)
        }
        g.globalAlpha = 1
    }
    frost?.remove()
    frost = Object.assign(document.createElement('canvas'), { width: w, height: h })
    // позади содержимого страницы, но поверх фона
    frost.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none'
    frost.getContext('2d').drawImage(pristine, 0, 0)
    // без этого фон body закрыл бы слой с z-index: -1
    document.body.style.isolation = 'isolate'
    document.body.appendChild(frost)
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
    if (cfg.frostRegrow && time > regrowAt) {
        regrowAt = time + 600
        const g = frost.getContext('2d')
        g.globalAlpha = Math.min(1, 0.05 * cfg.frostRegrow)
        g.drawImage(pristine, 0, 0)
        g.globalAlpha = 1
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

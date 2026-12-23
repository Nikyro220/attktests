import { SNOW, STORAGE } from '/shared/js/shared.js'
import { readJSON, writeJSON } from '/shared/js/utils.js'
import { snowCfg as cfg } from '/shared/js/snow-config.js'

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

const pixelRatio = () => Math.min(devicePixelRatio || 1, 1.5)

function resize() {
    const k = pixelRatio()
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
        if (Math.random() < 0.5 && h[i] < max * cfg.pileHeight * edge) {
            h[i] = Math.min(max * cfg.pileHeight * edge, h[i] + SNOW.AMOUNT * cfg.pileRate)
        }
    }
}

// ---------- Снежки: лепка, физика, снеговик ----------

const BALL = {
    MAX_SPEED: 1600,
    BREAK_SPEED: 1000,  // бросок в другой снежок сильнее - разбивается
    PLACE_SPEED: 220,   // отпустили медленнее - значит положили
    // остальное меняется в настройках
    get MAX_R() { return cfg.ballMax },
    get MAX_VOL() { return ((cfg.ballMax - 4) / 1.3) ** 2 },
    get GRAVITY() { return cfg.gravity },
    get FALL_HEIGHT() { return cfg.fallHeight },
    get SHAKE_OFF() { return cfg.shakeOff },
    get GROW() { return cfg.grow },
    get FRICTION() { return cfg.friction },
    get CRUMBLE() { return cfg.crumble }
}

let held = null
let balls = []
let noClickUntil = 0

const ballRadius = vol => Math.min(BALL.MAX_R, 4 + Math.sqrt(Math.max(0, vol)) * 1.3)
const column = (pile, r, x) => Math.max(0, Math.min(pile.h.length - 1, (x - r.left) / SNOW.STEP | 0))

function surfaces() {
    return [...piles].map(([el, pile]) => ({ el, pile, r: el.getBoundingClientRect() })).filter(s => s.r.width)
}

function findSnow(x, y) {
    return surfaces().find(({ pile, r }) => {
        if (x < r.left || x > r.right) return false
        const h = pile.h[column(pile, r, x)]
        return h >= 2 && y <= r.top + 3 && y >= r.top - h - 14
    })
}

// забирает из сугроба только тонкий слой, а не весь снег разом
function take(ball, pile, r, x, depth) {
    const { h } = pile
    for (let i = column(pile, r, x - 8); i <= column(pile, r, x + 8) && ball.vol < BALL.MAX_VOL; i++) {
        const v = Math.min(depth, h[i])
        h[i] -= v
        ball.vol = Math.min(BALL.MAX_VOL, ball.vol + v * BALL.GROW)
        ball.taken?.push([h, i, v])
    }
}

function burst(x, y, count) {
    for (let i = 0; i < count && falling.length < SNOW.MAX_PARTICLES; i++) {
        falling.push({ x, y, vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 4, r: 1 + Math.random() * 2 })
    }
}

// небольшая горка ровно там, куда ударился снежок
function shatter(ball, s) {
    burst(ball.x, ball.y, 26)
    for (const bit of falling.slice(-10)) bit.r += 2
    ball.dead = true
    if (!s) return
    const { pile: { h }, r } = s
    const half = Math.ceil(ballRadius(ball.vol) / SNOW.STEP)
    const mid = column(s.pile, r, ball.x)
    for (let d = -half; d <= half; d++) {
        const i = mid + d
        if (i < 0 || i >= h.length) continue
        h[i] = Math.min(24, h[i] + ball.vol / (half * 2 + 1) * (1 - Math.abs(d) / (half + 1)))
    }
}

const newBall = (x, y) => ({ x, y, vx: 0, vy: 0, vol: 0, angle: 0, ground: null, on: null })

// кнопки твёрдые: снежок остаётся с той стороны, с которой подошёл
function solid(ball, px, py, list) {
    const rad = ballRadius(ball.vol)
    for (const { el, r } of list) {
        if (!el.matches('button')) continue
        const left = r.left - rad, right = r.right + rad
        const top = r.top - rad, bottom = r.bottom + rad
        if (ball.x <= left || ball.x >= right || ball.y <= top || ball.y >= bottom) continue

        if (py <= r.top + 4) { ball.y = top; ball.vy = Math.min(0, ball.vy) }
        else if (px <= left) { ball.x = left; ball.vx = Math.min(0, -ball.vx * 0.4) }
        else if (px >= right) { ball.x = right; ball.vx = Math.max(0, -ball.vx * 0.4) }
        else if (py >= bottom) { ball.y = bottom; ball.vy = Math.max(0, ball.vy) }
    }
}

// стоит ли шар (прямо или через другие) на base
function standsOn(ball, base) {
    for (let b = ball.on; b; b = b.on) if (b === base) return true
    return false
}

// шар в руке: снизу подхватывает, сверху ложится, сбоку толкает
function touchOthers(ball, vx) {
    for (const other of balls) {
        if (other === ball || standsOn(other, ball)) continue
        const min = (ballRadius(ball.vol) + ballRadius(other.vol)) * 0.92
        const dx = other.x - ball.x, dy = other.y - ball.y
        if (Math.hypot(dx, dy) >= min) continue

        if (Math.abs(dx) < min * 0.55) {
            if (dy < 0 && !balls.some(c => c.on === ball)) {
                Object.assign(other, { on: ball, offset: dx * 0.4, ground: null, vx: 0, vy: 0 })
                delete other.peak
            } else if (dy >= 0) {
                ball.y = other.y - Math.sqrt(min * min - dx * dx)
            }
        } else {
            other.x += Math.sign(dx) * (Math.sqrt(Math.max(0, min * min - dy * dy)) - Math.abs(dx))
            other.vx = Math.max(-500, Math.min(500, vx * 0.8))
            other.on = null
        }
    }
}

function updateBalls(dt) {
    const list = surfaces()

    // снизу вверх, чтобы верхние шары видели новое положение нижних
    for (const ball of [...balls].sort((a, b) => b.y - a.y)) {
        if (ball.dead) continue
        const rad = ballRadius(ball.vol)

        // лежащий снежок постепенно осыпается
        if (ball.ground || ball.on) {
            ball.vol -= BALL.CRUMBLE * dt
            if (Math.random() < dt * 4) burst(ball.x + (Math.random() - 0.5) * rad, ball.y + rad * 0.6, 1)
            if (ball.vol < 4) {
                ball.dead = true
                continue
            }
        }

        // стоит на другом шаре
        if (ball.on) {
            const base = ball.on
            const calm = balls.includes(base) && Math.abs(base.vx) < 60 && Math.abs(base.vy) < 300
            if (!base.dead && (base === held?.ball || calm)) {
                ball.x = base.x + ball.offset
                ball.y = base.y - (ballRadius(base.vol) + ballRadius(ball.vol)) * 0.88
                continue
            }
            ball.on = null
        }

        // едет вместе с элементом при прокрутке страницы
        if (ball.ground) {
            const now = ball.ground.getBoundingClientRect()
            ball.x += now.left - ball.groundRect.left
            ball.y += now.top - ball.groundRect.top
            ball.groundRect = now
        }

        const under = ball.ground && list.find(s => s.el === ball.ground && ball.x >= s.r.left && ball.x <= s.r.right)

        if (under) {
            // катится: трение и уклон сугроба
            const { pile, r } = under
            const i = column(pile, r, ball.x)
            const slope = (pile.h[i + 1] || 0) - (pile.h[i - 1] || 0)
            ball.vx = (ball.vx - slope * 12 * dt) * Math.exp(-BALL.FRICTION * dt)
            if (Math.abs(ball.vx) < 8) ball.vx = 0
            const px = ball.x
            ball.x += ball.vx * dt
            solid(ball, px, ball.y, list.filter(s => s.el !== ball.ground))
            ball.y = r.top - pile.h[column(pile, r, ball.x)] * 0.5 - ballRadius(ball.vol)
            take(ball, pile, r, ball.x, 8) // всё, что под шаром, налипает на него
        } else {
            ball.ground = null
            const prevBottom = ball.y + rad
            const px = ball.x, py = ball.y
            ball.peak = Math.min(ball.peak ?? py, py)
            ball.vy += BALL.GRAVITY * dt
            ball.x += ball.vx * dt
            ball.y += ball.vy * dt

            const hit = ball.vy > 0 && list
                .filter(s => ball.x >= s.r.left && ball.x <= s.r.right &&
                    prevBottom <= s.r.top + 1 && ball.y + rad >= s.r.top)
                .sort((a, b) => a.r.top - b.r.top)[0]

            if (hit) {
                if (hit.r.top - rad - ball.peak > BALL.FALL_HEIGHT) {
                    shatter(ball, hit)
                    continue
                }
                delete ball.peak
                ball.ground = hit.el
                ball.groundRect = hit.r
                ball.y = hit.r.top - rad
                ball.vy = 0
            } else solid(ball, px, py, list)
        }
        ball.angle += ball.vx * dt / rad

        if (ball.x < rad || ball.x > innerWidth - rad) {
            ball.x = Math.max(rad, Math.min(innerWidth - rad, ball.x))
            ball.vx *= -0.5
        }
        if (!ball.ground && ball.y > innerHeight + rad) ball.dead = true

        collide(ball, list)
    }
    balls = balls.filter(b => !b.dead)
}

function collide(a, list) {
    for (const b of balls) {
        if (b === a || b.dead || a.dead || b.on === a) continue
        const min = ballRadius(a.vol) + ballRadius(b.vol)
        const dx = a.x - b.x
        const dist = Math.hypot(dx, a.y - b.y)
        if (dist >= min * 0.95) continue

        const fell = !a.ground && !a.on && a.y - a.peak > BALL.FALL_HEIGHT
        if (fell || Math.hypot(a.vx - b.vx, a.vy - b.vy) > BALL.BREAK_SPEED) {
            shatter(a, list.find(s => s.el === b.ground))
            return
        }
        // попал сверху и почти по центру - прилипает (так строится снеговик)
        if (a.y < b.y && Math.abs(dx) < min * 0.55 && (b.ground || b.on) && !balls.some(c => c.on === b)) {
            delete a.peak
            a.on = b
            a.offset = dx * 0.4
            a.ground = null
            a.vx = a.vy = 0
            return
        }
        // иначе расталкиваются
        const dir = Math.sign(dx) || 1
        a.x += dir * (Math.sqrt(Math.max(0, (min * 0.95) ** 2 - (a.y - b.y) ** 2)) - Math.abs(dx))
        const push = (a.vx + b.vx) / 2
        a.vx = push + dir * 40
        b.vx = push - dir * 40
    }
}

function drawBall(ball) {
    const { x, y, angle } = ball
    const r = ballRadius(ball.vol)
    ctx.save()
    ctx.translate(x, y)
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fillStyle = spriteColor
    ctx.fill()

    const shade = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.2, 0, 0, r)
    shade.addColorStop(0, 'rgba(255,255,255,0.5)')
    shade.addColorStop(1, 'rgba(70,100,150,0.45)')
    ctx.fillStyle = shade
    ctx.fill()

    // комочки на поверхности, чтобы было видно вращение
    ctx.rotate(angle)
    ctx.fillStyle = 'rgba(90,120,170,0.25)'
    for (const [a, d, s] of [[0.4, 0.55, 0.14], [2.5, 0.65, 0.1], [4.3, 0.4, 0.12]]) {
        ctx.beginPath()
        ctx.arc(Math.cos(a) * r * d, Math.sin(a) * r * d, r * s, 0, Math.PI * 2)
        ctx.fill()
    }
    ctx.restore()
}

function grab(e) {
    if (!canvas || !cfg.balls || held || e.button > 0 || e.target.closest?.('dialog, input, select')) return
    const { clientX: x, clientY: y } = e

    // сначала пробуем поднять готовый снежок, потом лепим новый
    let ball = [...balls].reverse().find(b => Math.hypot(b.x - x, b.y - y) <= ballRadius(b.vol) + 6)
    const fresh = !ball
    if (fresh) {
        const snow = findSnow(x, y)
        if (!snow) return
        ball = newBall(x, y)
        ball.taken = []
        take(ball, snow.pile, snow.r, x, 6)
        ball.vol = Math.max(ball.vol, 9)
    }
    held = { ball, fresh, id: e.pointerId, startX: x, startY: y, moved: false, time: e.timeStamp, vx: 0, vy: 0 }
}

function carry(e) {
    const { ball } = held
    const dt = Math.max(8, e.timeStamp - held.time) / 1000
    const clamp = v => Math.max(-BALL.MAX_SPEED, Math.min(BALL.MAX_SPEED, v))

    held.moved ||= Math.hypot(e.clientX - held.startX, e.clientY - held.startY) > 6
    if (!held.moved) return
    balls = balls.filter(b => b !== ball)

    Object.assign(ball, { ground: null, on: null })
    delete ball.peak
    const list = surfaces()
    const fromX = ball.x, fromY = ball.y
    // шагаем от того места, где шар реально стоит: упёршись, он не перескочит на ту сторону
    for (let i = 0; i < 500; i++) {
        const px = ball.x, py = ball.y
        const dx = e.clientX - px, dy = e.clientY - py
        const k = Math.min(1, 8 / (Math.hypot(dx, dy) || 1))
        ball.x += dx * k
        ball.y += dy * k
        touchOthers(ball, clamp((e.clientX - fromX) / dt))
        solid(ball, px, py, list)
        if (Math.hypot(ball.x - px, ball.y - py) < 0.5) break
    }

    // скорость считаем по тому, как двигался сам шар, а не курсор
    held.vx = clamp((ball.x - fromX) / dt)
    held.vy = clamp((ball.y - fromY) / dt)
    held.time = e.timeStamp
    if (Math.hypot(held.vx, held.vy) > BALL.SHAKE_OFF) {
        for (const other of balls) {
            if (other.on === ball) Object.assign(other, { on: null, vx: held.vx * 0.3 })
        }
    }
    ball.angle += (ball.x - fromX) / ballRadius(ball.vol)

    // собираем снег под шаром, а новый комок ещё и там, где курсор
    for (const { pile, r } of list) {
        const bottom = ball.y + ballRadius(ball.vol)
        if (ball.x >= r.left && ball.x <= r.right && bottom >= r.top - pile.h[column(pile, r, ball.x)] - 4 && bottom <= r.top + 8) {
            take(ball, pile, r, ball.x, 8)
        }
    }
    if (held.fresh) {
        const snow = findSnow(e.clientX, e.clientY)
        if (snow) take(ball, snow.pile, snow.r, e.clientX, 3)
    }
}

function release(e) {
    if (!held || e.pointerId !== held.id) return
    const { ball, fresh, moved, time, vx, vy } = held
    held = null

    if (!moved) {
        if (fresh) for (const [h, i, v] of ball.taken) h[i] += v
        return
    }
    delete ball.taken
    noClickUntil = performance.now() + 100

    const place = e.timeStamp - time > 80 || Math.hypot(vx, vy) < BALL.PLACE_SPEED
    ball.vx = place ? 0 : vx
    ball.vy = place ? 0 : vy

    // положили на кнопку или карточку - сажаем ровно на верхний край
    const rad = ballRadius(ball.vol)
    const seat = place && surfaces()
        .filter(({ r }) => ball.x >= r.left && ball.x <= r.right && ball.y < r.top + 4 && ball.y + rad >= r.top - 2)
        .sort((a, b) => a.r.top - b.r.top)
        .pop()
    if (seat) {
        ball.ground = seat.el
        ball.groundRect = seat.r
        ball.y = seat.r.top - rad
    }
    balls.push(ball)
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

// ---------- Снежинки в воздухе (3 слоя глубины) ----------

// share - доля от общего числа, size - радиус, speed - px/с
const LAYERS = [
    { share: 0.62, size: [0.7, 1.6], speed: [18, 32], alpha: 0.45, sway: 6 },
    { share: 0.30, size: [1.8, 3.2], speed: [35, 60], alpha: 0.75, sway: 16 },
    { share: 0.08, size: [5, 9], speed: [55, 90], alpha: 0.9, sway: 28, crystal: true }
]

let flakes = []
let sprites = null
let spriteColor = ''
let lastTime = 0

const between = ([a, b]) => a + Math.random() * (b - a)

function makeSprite(color, crystal) {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    g.translate(32, 32)

    if (crystal) {
        g.strokeStyle = color
        g.lineWidth = 3
        g.lineCap = 'round'
        g.beginPath()
        for (let i = 0; i < 6; i++) {
            g.moveTo(0, 0)
            g.lineTo(0, -29)
            g.moveTo(-8, -26)
            g.lineTo(0, -17)
            g.lineTo(8, -26)
            g.rotate(Math.PI / 3)
        }
        g.stroke()
    } else {
        // мягкий комочек: плотный центр, прозрачные края
        g.fillStyle = color
        for (const [r, a] of [[30, 0.12], [23, 0.3], [16, 1]]) {
            g.globalAlpha = a
            g.beginPath()
            g.arc(0, 0, r, 0, Math.PI * 2)
            g.fill()
        }
    }
    return c
}

function makeFlake(layer, y) {
    return {
        layer,
        x: Math.random() * innerWidth,
        y,
        size: between(layer.size),
        speed: between(layer.speed),
        phase: Math.random() * Math.PI * 2,
        freq: 0.5 + Math.random(),
        angle: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 1.2,
        push: 0
    }
}

function seedFlakes() {
    const total = Math.round(Math.min(260, innerWidth * innerHeight / 6500) * cfg.amount)
    flakes = LAYERS.flatMap(layer => Array.from(
        { length: Math.round(total * layer.share) },
        () => makeFlake(layer, Math.random() * innerHeight)
    ))
}

function drawFlakes(color, time) {
    const dt = Math.min(0.05, (time - lastTime) / 1000 || 0)
    lastTime = time

    if (color !== spriteColor) {
        spriteColor = color
        sprites = { dot: makeSprite(color, false), crystal: makeSprite(color, true) }
    }

    // ветер плавно меняет силу и направление
    const t = time / 1000
    const wind = (Math.sin(t * 0.13) * 22 + Math.sin(t * 0.37 + 2) * 10) * cfg.wind

    for (const f of flakes) {
        const { layer } = f
        const depth = f.speed / 90
        f.phase += f.freq * dt
        f.angle += f.spin * dt
        f.push *= Math.pow(0.1, dt)
        f.y += f.speed * cfg.speed * dt
        f.x += (wind * depth * 1.6 + Math.cos(f.phase) * layer.sway + f.push) * dt

        const size = f.size * cfg.size
        const d = size * 2
        if (f.y > innerHeight + d) Object.assign(f, makeFlake(layer, -d))
        if (f.x < -d) f.x = innerWidth + d
        else if (f.x > innerWidth + d) f.x = -d

        ctx.globalAlpha = layer.alpha
        if (layer.crystal && cfg.crystals) {
            ctx.save()
            ctx.translate(f.x, f.y)
            ctx.rotate(f.angle)
            ctx.drawImage(sprites.crystal, -size, -size, d, d)
            ctx.restore()
        } else {
            ctx.drawImage(sprites.dot, f.x - size, f.y - size, d, d)
        }
    }
    ctx.globalAlpha = 1
}

// курсор и палец разгоняют снежинки рядом
function scatter(x, y) {
    for (const f of flakes) {
        const dx = f.x - x
        const dist = Math.hypot(dx, f.y - y)
        if (dist < 70) f.push = (Math.sign(dx) || 1) * (70 - dist) * 4
    }
}

let targets = []
let targetsAt = -Infinity

function draw(time = performance.now()) {
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    const { r: red, g: green, b: blue, a: alpha } = cfg.color
    const color = `rgba(${red}, ${green}, ${blue}, ${alpha})`
    const dt = Math.min(0.05, (time - lastTime) / 1000 || 0)
    drawFlakes(color, time)
    ctx.fillStyle = color

    for (const el of piles.keys()) {
        if (!el.isConnected) piles.delete(el)
    }

    if (time - targetsAt > 500) {
        targets = [...document.querySelectorAll('.card, button')]
        targetsAt = time
    }
    for (const el of targets) {
        if (el.closest('dialog')) continue
        if (!el.dataset.snowId) el.dataset.snowId = Math.random().toString(36).slice(2)

        const r = el.getBoundingClientRect()
        if (!r.width) continue

        const pile = getPile(el, r.width)
        if (cfg.piles) accumulate(pile)
        else pile.h.fill(0)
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

    updateBalls(dt)
    for (const ball of balls) if (ball !== held?.ball) drawBall(ball)
    if (held) drawBall(held.ball)

    if (performance.now() - lastSave > SNOW.SAVE_INTERVAL) saveSnow()

    frame = requestAnimationFrame(draw)
}

function shake(x, y) {
    if (!canvas) return
    scatter(x, y)
    if (!cfg.shake) return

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
        seedFlakes()
        lastTime = performance.now()
        draw()
    } else if (!on && canvas) {
        saveSnow()
        cancelAnimationFrame(frame)
        canvas.remove()
        canvas = null
        ctx = null
        piles.clear()
        falling = []
        flakes = []
        balls = []
        held = null
    }
}

addEventListener('resize', () => {
    if (!canvas) return
    const oldWidth = canvas.width / pixelRatio()
    resize()
    // на телефоне высота прыгает вместе с адресной строкой - пересоздаём только при смене ширины
    if (Math.abs(oldWidth - innerWidth) > 1) seedFlakes()
})
addEventListener('pagehide', () => canvas && saveSnow())

// стряхиваем только быстрым взмахом, чтобы медленно подведённый курсор не сметал снег
let last = null
addEventListener('pointermove', e => {
    if (held) {
        if (e.pointerId === held.id) carry(e)
        return
    }
    const speed = last ? Math.hypot(e.clientX - last.x, e.clientY - last.y) / Math.max(8, e.timeStamp - last.t) : 0
    last = { x: e.clientX, y: e.clientY, t: e.timeStamp }
    if (e.pointerType === 'mouse' && speed > 0.6) shake(e.clientX, e.clientY)
})
addEventListener('pointerdown', grab)
addEventListener('pointerup', release)
addEventListener('snow-config', e => {
    if (!canvas) return
    if (e.detail === 'amount') seedFlakes()
    if (e.detail === 'balls' && !cfg.balls) { balls = []; held = null }
})
addEventListener('pointercancel', release)

// пока держим снежок: не выделяем текст, не скроллим и не нажимаем кнопки
const block = e => { if (held && e.cancelable) e.preventDefault() }
addEventListener('mousedown', block)
addEventListener('touchstart', block, { passive: false })
addEventListener('touchmove', block, { passive: false })
addEventListener('click', e => {
    if (performance.now() < noClickUntil) {
        e.preventDefault()
        e.stopPropagation()
    }
}, true)

addEventListener('touchmove', e => {
    if (held) return
    for (const t of e.touches) shake(t.clientX, t.clientY)
}, { passive: true })

new MutationObserver(toggle).observe(root, { attributes: true, attributeFilter: ['class'] })

if (document.readyState === 'complete') toggle()
else addEventListener('load', toggle, { once: true })
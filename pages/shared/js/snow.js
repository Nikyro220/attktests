// Снегопад содержит частицы, сугробы, снежки и их столкновения. Работает на canvas.
// Запускается при загрузке страницы, если снег включён в настройках. Значения берутся из snow-config.js.

import { SNOW, STORAGE } from '/shared/js/shared.js'
import { readJSON, writeJSON } from '/shared/js/utils.js'
import { snowCfg as cfg } from '/shared/js/snow-config.js'
import { updateFrost, removeFrost, thaw, drawOutfit } from '/shared/js/snow-extras.js'

const root = document.documentElement
const piles = new Map() // el -> { h: number[], max: number, }
const savedRaw = readJSON(STORAGE.SNOW, [])
const savedPiles = new Map(Array.isArray(savedRaw) ? savedRaw : [])

let falling = []
let canvas = null
let ctx = null
let backCanvas = null  // снежинки за содержимым страницы
let backCtx = null
let frame = 0
let lastSave = 0


const maxFor = el => el.matches('#answers *, .reset-btn, .test-hint, .test-hint button') ? 0
    : el.matches('.card') ? SNOW.MAX_CARD : SNOW.MAX_OTHER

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
    backCanvas.width = innerWidth * k
    backCanvas.height = innerHeight * k
    backCtx.setTransform(k, 0, 0, k, 0, 0)
}

function getPile(el, width) {
    const n = Math.ceil(width / SNOW.STEP)
    let pile = piles.get(el)

    if (!pile) {
        const limit = maxFor(el) * cfg.pileHeight
        const saved = (savedPiles.get(el.dataset.snowId) || []).map(v => Math.min(v, limit))
        pile = { h: Array.from({ length: n }, (_, i) => saved[i] || (document.body.hasAttribute('data-sandbox') && el.matches('.snow-solid') ? 12 : 0)), max: maxFor(el) }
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
    get BREAK_SPEED() { return cfg.breakSpeed },
    get PLACE_SPEED() { return cfg.placeSpeed },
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
let splats = [] // снег, прилипший к стенам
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
        h[i] += ball.vol * 2 / (half * 2 + 1) * (1 - Math.abs(d) / (half + 1))
    }
}

const newBall = (x, y) => ({ x, y, vx: 0, vy: 0, vol: 0, angle: 0, ground: null, on: null,
    type: randomType(), bounces: cfg.bounces, shape: Array.from({ length: 11 }, () => 0.75 + Math.random() * 0.4) })

// кнопки твёрдые: снежок остаётся с той стороны, с которой подошёл
function solid(ball, px, py, list) {
    let wall = null
    const k = ball.type === 'dense' ? 0.8 : 0.3
    const rad = ballRadius(ball.vol)
    for (const { el, r } of list) {
        if (!el.matches('button, .snow-solid')) continue
        const left = r.left - rad, right = r.right + rad
        const top = r.top - rad, bottom = r.bottom + rad
        if (ball.x <= left || ball.x >= right || ball.y <= top || ball.y >= bottom) continue

        if (py <= r.top + 4) { ball.y = top; ball.vy = Math.min(0, ball.vy) }
        else if (px <= left) { ball.x = left; ball.vx = Math.min(0, -ball.vx * k); wall = { el, r } }
        else if (px >= right) { ball.x = right; ball.vx = Math.max(0, -ball.vx * k); wall = { el, r } }
        else if (py >= bottom) { ball.y = bottom; ball.vy = Math.max(0, ball.vy) }
    }
    return wall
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
        if (Math.hypot(dx, dy) >= min || ball.type === 'sticky' || other.type === 'sticky') continue

        if (Math.abs(dx) < min * 0.55) {
            if (dy < 0 && !balls.some(c => c.on === ball)) {
                Object.assign(other, { on: ball, offset: dx * 0.4, offsetY: null, ground: null, vx: 0, vy: 0 })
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

// пятно снега на поверхности; (nx, ny) - нормаль от поверхности наружу
function smear(wall, x, y, nx, ny, rad, count) {
    const blobs = Array.from({ length: count }, (_, i) => {
        const size = rad * (i < count / 3 ? 0.45 : 0.12 + Math.random() * 0.22)
        const along = (Math.random() - 0.5) * rad * (i < count / 3 ? 1.2 : 3)
        const out = Math.random() * size * 0.4
        return { dx: -ny * along + nx * out, dy: nx * along + ny * out, size }
    })
    splats.push({ el: wall?.el, rect: wall?.r, x, y, blobs, turn: Math.atan2(ny, nx), life: cfg.splatLife })
    if (splats.length > 30) splats.shift()
}

// чего касается шар: ближайшая точка твёрдого элемента или край экрана
function contact(ball, list) {
    const rad = ballRadius(ball.vol)
    for (const s of list) {
        if (!s.el.matches('button, .snow-solid')) continue
        const px = Math.max(s.r.left, Math.min(s.r.right, ball.x))
        const py = Math.max(s.r.top, Math.min(s.r.bottom, ball.y))
        const dist = Math.hypot(ball.x - px, ball.y - py)
        if (dist && dist <= rad + 4) return { wall: s, x: px, y: py, nx: (ball.x - px) / dist, ny: (ball.y - py) / dist }
    }
    if (ball.x <= rad + 4) return { x: 0, y: ball.y, nx: 1, ny: 0 }
    if (ball.x >= innerWidth - rad - 4) return { x: innerWidth, y: ball.y, nx: -1, ny: 0 }
    return null
}

// приклеивает шар; flat - какая часть радиуса сплющена
function stick(ball, c, flat) {
    const rad = ballRadius(ball.vol)
    Object.assign(ball, { flat, vx: 0, vy: 0, age: 0, on: null })
    delete ball.peak
    ball.x = c.x + c.nx * rad * (1 - flat)
    ball.y = c.y + c.ny * rad * (1 - flat)
    if (c.ny < -0.7 && c.wall) {
        Object.assign(ball, { ground: c.wall.el, groundRect: c.wall.r, stuck: null })
    } else {
        Object.assign(ball, { ground: null, stuck: { el: c.wall?.el, rect: c.wall?.r, x: c.x, y: c.y, nx: c.nx, ny: c.ny } })
    }
    if (flat > 0.1) smear(c.wall, c.x, c.y, c.nx, c.ny, rad * (0.6 + flat), 9)
}

// полежавший снежок отрывается не целиком: часть остаётся на поверхности
function tear(ball, list) {
    const sag = ball.sag || 0
    if (sag > 0.15) {
        const lost = ball.vol * 0.6 * sag
        const rad = ballRadius(ball.vol)
        const s = ball.stuck
        if (s) smear(list.find(l => l.el === s.el), s.x, s.y, s.nx, s.ny, rad, 14)
        const under = ball.ground && list.find(l => l.el === ball.ground)
        if (under) {
            const { pile: { h }, r } = under
            const mid = column(under.pile, r, ball.x)
            const half = Math.ceil(rad / SNOW.STEP)
            for (let d = -half; d <= half; d++) {
                if (mid + d >= 0 && mid + d < h.length) h[mid + d] += lost * 2 / half * (1 - Math.abs(d) / (half + 1))
            }
        }
        ball.vol = Math.max(9, ball.vol - lost)
    }
    Object.assign(ball, { sag: 0, age: 0, flat: 0 })
}

function splatWall(ball, wall) {
    const rad = ballRadius(ball.vol)
    const c = contact(ball, wall ? [wall] : []) || { x: ball.x, y: ball.y, nx: ball.vx > 0 ? -1 : 1, ny: 0 }
    smear(wall, c.x, c.y, c.nx, c.ny, rad, 18)
    burst(c.x + c.nx * 4, c.y, 12)
    ball.dead = true
}

function drawSplats(dt) {
    splats = splats.filter(s => {
        if (s.el) {
            const now = s.el.getBoundingClientRect()
            if (!now.width) return false
            s.x += now.left - s.rect.left
            s.y += now.top - s.rect.top
            s.rect = now
        }
        s.life -= dt * BALL.CRUMBLE / 2
        s.y += dt * 0.8 // медленно сползает
        if (BALL.CRUMBLE && Math.random() < dt) burst(s.x, s.y + 10, 1)
        const k = Math.max(0, Math.min(1, s.life / 10))
        ctx.fillStyle = spriteColor
        ctx.beginPath()
        for (const { dx, dy, size } of s.blobs) {
            ctx.moveTo(s.x + dx, s.y + dy)
            ctx.ellipse(s.x + dx, s.y + dy, size * 0.55 * k, size * k, s.turn, 0, Math.PI * 2)
        }
        ctx.fill()
        return s.life > 0
    })
}

function randomType() {
    const on = [cfg.typeLoose && 'loose', cfg.typeDense && 'dense', cfg.typeSticky && 'sticky'].filter(Boolean)
    return on[Math.random() * on.length | 0] || 'dense'
}

function hitWall(ball, speed, wall) {
    if (ball.type === 'loose' && speed > 60) shatter(ball)
    else if (ball.type === 'sticky' && speed > cfg.smashSpeed) {
        splatWall(ball, wall)
    } else if (ball.type === 'sticky' && speed > 80) {
        const c = contact(ball, wall ? [wall] : [])
        if (c) stick(ball, c, Math.min(0.45, speed / 1500))
    } else if (ball.type === 'dense' && speed > 500 && ball.bounces-- <= 0) shatter(ball)
}

// удар о поверхность сверху
function land(ball, hit, rad) {
    const y = hit.r.top - rad
    const drop = y - ball.peak
    // батут подбрасывает любой снежок, не разбивая
    if (hit.el.classList?.contains('trampoline') && ball.vy > 120) {
        ball.y = ball.peak = y
        ball.vy *= -0.9
        return
    }
    if (ball.type === 'loose') {
        if (drop > 20) return shatter(ball, hit)
    } else if (ball.type === 'dense') {
        if (ball.vy > 260 && ball.bounces > 0) {
            ball.bounces--
            ball.y = ball.peak = y
            // высота отскока - доля от пролёта: при постоянной гравитации h ~ v², поэтому скорость берём как корень
            ball.vy *= -Math.sqrt(cfg.bounceHeight)
            return
        }
        if (ball.vy > 260 && Math.random() < 0.5) return shatter(ball, hit)
    } else if (drop > BALL.FALL_HEIGHT) return shatter(ball, hit)
    delete ball.peak
    Object.assign(ball, { ground: hit.el, groundRect: hit.r, y, vy: 0 })
}

// три шара друг на друге
function isSnowman(head) {
    const mid = head.on, base = mid?.on
    return !!base && mid.y - head.y > ballRadius(mid.vol) * 0.8 && base.y - mid.y > ballRadius(base.vol) * 0.8
}

// песочница пока отключена: true вернёт вход в неё через снеговика
const SANDBOX_ENABLED = false

// снеговик - тайный вход в песочницу (но не во время теста)
function checkSnowman(dt) {
    if (!SANDBOX_ENABLED || held || /^\/(test|sandbox)/.test(location.pathname)) return
    const head = balls.find(isSnowman)
    if (!head) return
    const before = head.shown || 0
    head.shown = before + dt
    // ровно один раз, чтобы кнопка "назад" не закидывала обратно
    if (before < 2 && head.shown >= 2) location.assign('/sandbox/')
}

function updateBalls(dt) {
    const list = surfaces()

    // снизу вверх, чтобы верхние шары видели новое положение нижних
    for (const ball of [...balls].sort((a, b) => b.y - a.y)) {
        if (ball.dead) continue
        const rad = ballRadius(ball.vol)

        // лежащий снежок постепенно осыпается
        if (ball.ground || ball.on || ball.stuck) {
            ball.vol -= BALL.CRUMBLE * dt * ({ loose: cfg.looseMelt, dense: 0.5, sticky: 0.5 }[ball.type] ?? 1)
            if (Math.random() < dt * 4) burst(ball.x + (Math.random() - 0.5) * rad, ball.y + rad * 0.6, 1)
            if (ball.vol < 4) {
                ball.dead = true
                continue
            }
        }

        // липкий со временем оседает и прирастает к месту
        if (ball.type === 'sticky' && (ball.ground || ball.stuck)) {
            ball.age = ball.vx ? 0 : (ball.age || 0) + dt
            ball.sag = Math.max(0, Math.min(1, (ball.age - cfg.sagTime) / 12))
            ball.flat = Math.max(ball.flat || 0, ball.sag * 0.4)
        }

        if (ball.stuck) {
            const s = ball.stuck
            if (s.el) {
                const now = s.el.getBoundingClientRect()
                if (!now.width) { ball.stuck = null; continue }
                const dx = now.left - s.rect.left, dy = now.top - s.rect.top
                ball.x += dx
                ball.y += dy
                s.x += dx
                s.y += dy
                s.rect = now
            }
            continue
        }

        // стоит на другом шаре
        if (ball.on) {
            const base = ball.on
            const calm = balls.includes(base) && Math.abs(base.vx) < 60 && Math.abs(base.vy) < 300
            if (!base.dead && (base === held?.ball || calm)) {
                ball.x = base.x + ball.offset
                ball.y = base.y + (ball.offsetY ?? -(ballRadius(base.vol) + ballRadius(ball.vol)) * 0.88)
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
            const radius = ballRadius(ball.vol)
            const around = [-1, -0.5, 0, 0.5, 1].map(k => pile.h[column(pile, r, ball.x + k * radius)])
            const sink = ball.type === 'loose' ? cfg.sink : Math.max(0.08, ball.flat || 0)
            if (ball.flat > 0.1) ball.vx = 0
            ball.y = r.top - Math.max(...around) * 0.5 - radius * (1 - sink)
            if (ball.vx) take(ball, pile, r, ball.x, 8) // снег налипает, только пока катится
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

            const vx = Math.abs(ball.vx)
            if (hit) land(ball, hit, rad)
            else {
                const wall = solid(ball, px, py, list)
                if (wall) hitWall(ball, vx, wall)
            }
            if (ball.dead) continue
        }
        ball.angle += ball.vx * dt / rad

        if (ball.x < rad || ball.x > innerWidth - rad) {
            ball.x = Math.max(rad, Math.min(innerWidth - rad, ball.x))
            const speed = Math.abs(ball.vx)
            ball.vx *= ball.type === 'dense' ? -0.8 : -0.3
            if (!ball.ground) hitWall(ball, speed)
        }
        if (!ball.ground && ball.y > innerHeight + rad) ball.dead = true

        collide(ball, list)
    }
    balls = balls.filter(b => !b.dead)
    checkSnowman(dt)
}

function collide(a, list) {
    for (const b of balls) {
        if (b === a || b.dead || a.dead || b.on === a) continue
        const min = ballRadius(a.vol) + ballRadius(b.vol)
        const dx = a.x - b.x
        const dist = Math.hypot(dx, a.y - b.y)
        if (dist >= min * 0.95) continue

        const speed = Math.hypot(a.vx - b.vx, a.vy - b.vy)
        if (a.type === 'loose' && speed > 150) return shatter(a)
        if ((a.type === 'sticky' || b.type === 'sticky') && (b.ground || b.on)) {
            const k = min * 0.85 / (dist || 1)
            delete a.peak
            Object.assign(a, { on: b, offset: dx * k, offsetY: (a.y - b.y) * k, ground: null, vx: 0, vy: 0 })
            return
        }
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
            a.offsetY = null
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

function circle(x, y, radius) {
    ctx.moveTo(x + radius, y)
    ctx.arc(x, y, radius, 0, Math.PI * 2)
}

// мокрый комковатый снег; сторона, которой он прижат, плоская и расплывшаяся
function drawSticky(ball, r) {
    const cx = -(ball.stuck?.nx ?? 0), cy = -(ball.stuck?.ny ?? -1) // куда прижат
    const flat = ball.stuck || ball.ground ? ball.flat || 0 : 0
    const seed = ball.shape[0] * 10
    ctx.beginPath()
    for (let i = 0; i < 28; i++) {
        const a = i / 28 * Math.PI * 2
        const rr = r * (1 + 0.08 * Math.sin(3 * a + seed) + 0.05 * Math.sin(7 * a + seed * 2))
        const turn = a + ball.angle
        let x = Math.cos(turn) * rr, y = Math.sin(turn) * rr
        const along = x * cx + y * cy, limit = r * (1 - flat)
        if (along > limit) { x -= cx * (along - limit); y -= cy * (along - limit) }
        const side = (y * cx - x * cy) * flat * 0.8 * Math.max(0, along / r)
        ctx.lineTo(x - cy * side, y + cx * side)
    }
    ctx.closePath()
    ctx.fill()
    const shade = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.2)
    shade.addColorStop(0, 'rgba(255,255,255,0.7)')
    shade.addColorStop(0.6, 'rgba(190,185,225,0.25)')
    shade.addColorStop(1, 'rgba(120,110,170,0.55)')
    ctx.fillStyle = shade
    ctx.fill()
    // влажные блики
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.beginPath()
    for (const [a, d, size] of [[3.9, 0.55, 0.11], [4.6, 0.7, 0.07], [0.7, 0.3, 0.06], [2.2, 0.55, 0.05]]) {
        circle(Math.cos(a + ball.angle) * r * d, Math.sin(a + ball.angle) * r * d, r * size)
    }
    ctx.fill()
}

// рыхлый - пушистый комок, плотный - ледяной и гладкий, липкий - мокрый с каплями
function carve(x, y) {
    for (const { pile, r } of surfaces()) {
        if (x < r.left || x > r.right) continue
        const mid = column(pile, r, x)
        if (pile.h[mid] < 2 || y > r.top + 8 || y < r.top - pile.h[mid] - 6) continue
        pile.trail ??= []
        for (let i = Math.max(0, mid - 2); i <= Math.min(pile.h.length - 1, mid + 2); i++) {
            const depth = pile.h[i] * (Math.abs(i - mid) < 2 ? 0.8 : 0.4)
            if (depth > (pile.trail[i] || 0)) pile.trail[i] = depth
        }
    }
}

function healTrails(dt) {
    for (const { trail } of piles.values()) {
        trail?.forEach((v, i) => trail[i] = Math.max(0, v - dt * 0.6))
    }
}

function drawBall(ball) {
    const { x, y, angle, type } = ball
    const r = ballRadius(ball.vol)
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = spriteColor
    ctx.beginPath()
    if (type === 'sticky') {
        drawSticky(ball, r)
    } else if (type === 'loose') {
        circle(0, 0, r * 0.72)
        ball.shape.forEach((m, i) => {
            const a = angle + i / ball.shape.length * Math.PI * 2
            circle(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68, r * 0.34 * m)
        })
        ctx.fill()
    } else {
        circle(0, 0, r)
        ctx.fill()
        const shade = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.1)
        shade.addColorStop(0, 'rgba(255,255,255,0.6)')
        shade.addColorStop(1, 'rgba(110,135,175,0.55)')
        ctx.fillStyle = shade
        ctx.fill()
        if (type === 'dense') {
            ctx.strokeStyle = 'rgba(120,145,185,0.8)'
            ctx.lineWidth = 1
            ctx.stroke()
            ctx.fillStyle = '#fff'
            ctx.beginPath()
            ctx.ellipse(-r * 0.38, -r * 0.45, r * 0.28, r * 0.13, -0.7, 0, Math.PI * 2)
            ctx.fill()
        }
    }

    if (!isSnowman(ball) && type === 'loose') {
        // комочки, чтобы было видно вращение
        ctx.rotate(angle)
        ctx.fillStyle = 'rgba(90,120,170,0.22)'
        ctx.beginPath()
        for (const [a, d, size] of [[0.4, 0.5, 0.14], [2.5, 0.6, 0.1], [4.3, 0.35, 0.12]]) {
            circle(Math.cos(a) * r * d, Math.sin(a) * r * d, r * size)
        }
        ctx.fill()
    }
    ctx.restore()
}

function grab(e) {
    if (!canvas || !cfg.balls || held || e.button > 0 || e.target.closest?.('dialog, input, select, #gen')) return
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

    const surfacesNow = surfaces()
    if (ball.ground || ball.stuck) tear(ball, surfacesNow)
    held.cx = e.clientX
    held.cy = e.clientY
    Object.assign(ball, { ground: null, on: null, stuck: null, flat: 0 })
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
    const { ball, fresh, moved, time, vx, vy, cx, cy } = held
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

    // липкий клеится к чему прикоснулся; чем сильнее прижали (курсор ушёл дальше шара), тем больше сплющится
    if (ball.type === 'sticky' && place) {
        const c = contact(ball, surfaces())
        if (c) {
            const press = Math.hypot(cx - ball.x, cy - ball.y)
            stick(ball, c, press < 12 ? 0 : Math.min(0.45, press / 120))
            balls.push(ball)
            return
        }
    }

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

function drawPile({ h, seed = 0, trail = [] }, r, radius = 0) {
    const n = h.length
    // слишком крутые склоны осыпаются, и получается горка, а не столб
    for (let i = 0; i < n - 1; i++) {
        const diff = h[i] - h[i + 1]
        if (Math.abs(diff) > cfg.slope) {
            const move = (diff - Math.sign(diff) * cfg.slope) / 2
            h[i] -= move
            h[i + 1] += move
        }
    }

    const scale = Math.min(1, r.width / 350)
    const top = [], bottom = []
    for (let i = 0; i < n; i++) {
        const x = r.left + Math.min(r.width, i * SNOW.STEP + SNOW.STEP / 2)
        const side = Math.min(x - r.left, r.right - x)
        const edge = r.top + 1 + (side < radius ? radius - Math.sqrt(radius ** 2 - (radius - side) ** 2) : 0)
        let v = ((h[i - 1] || 0) + h[i] * 2 + (h[i + 1] || 0)) / 4 - (trail[i] || 0)
        if (v < 0.3) v = 0
        // наплыв на элемент и редкие языки свисающего снега
        const drip = Math.max(0, Math.sin(i * 0.37 + seed)) ** 6
        const lip = Math.min(8, v * 0.4) * (0.7 + 0.3 * Math.sin(i * 1.3 + seed * 2)) + Math.min(9, v) * drip
        top.push([x, edge - v * (0.4 + 0.6 * scale)])
        bottom.push([x, edge + lip * scale * cfg.overhang])
    }
    ctx.beginPath()
    ctx.moveTo(r.left, bottom[0][1])
    ctx.quadraticCurveTo(r.left - Math.min(8, h[0] * 0.6) * scale, top[0][1], ...top[0])
    for (const p of top) ctx.lineTo(...p)
    ctx.quadraticCurveTo(r.right + Math.min(8, h[n - 1] * 0.6) * scale, top[n - 1][1], r.right, bottom[n - 1][1])
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(...bottom[i])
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
let spriteKey = ''
let lastTime = 0

const between = ([a, b]) => a + Math.random() * (b - a)

function makeSprite(color, crystal) {
    const c = document.createElement('canvas')
    c.width = c.height = cfg.flakeRes
    const g = c.getContext('2d')
    g.scale(cfg.flakeRes / 64, cfg.flakeRes / 64)
    g.translate(32, 32)
    // при нулевой случайности все значения берутся из середины диапазона
    const rnd = (a, b) => (a + b) / 2 + (Math.random() - 0.5) * (b - a) * cfg.flakeRandom

    if (crystal) {
        g.strokeStyle = color
        g.lineCap = 'round'
        const arms = cfg.flakeArms
        const branch = rnd(10, 20), spread = rnd(5, 10)
        for (let i = 0; i < arms; i++) {
            const len = rnd(19, 29), at = branch + rnd(-3, 3)
            g.lineWidth = Math.max(1, rnd(2, 4))
            g.beginPath()
            g.moveTo(0, 0)
            g.lineTo(rnd(-2, 2), -len)
            for (const side of [-1, 1]) {
                g.moveTo(0, -at)
                g.lineTo(side * spread, -at - rnd(4, 9))
            }
            g.stroke()
            g.rotate(Math.PI * 2 / arms + rnd(-0.08, 0.08))
        }
    } else {
        // неровный комочек из нескольких пятен
        g.fillStyle = color
        for (let i = 0; i < 5; i++) {
            g.globalAlpha = i ? 0.55 : 0.9
            g.beginPath()
            g.arc(i ? rnd(-12, 12) : 0, i ? rnd(-12, 12) : 0, Math.max(3, rnd(10, 19)), 0, Math.PI * 2)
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
        push: 0,
        variant: Math.random() * 6 | 0,
        life: 1 + Math.random() * 3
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
    // снежинки за содержимым - на отдельном холсте, перед содержимым - на основном
    const g = cfg.behind ? backCtx : ctx
    const dt = Math.min(0.05, (time - lastTime) / 1000 || 0)
    lastTime = time

    // спрайты пересоздаются, когда меняется цвет или форма
    const key = [color, cfg.flakeRes, cfg.flakeRandom, cfg.flakeArms].join()
    if (key !== spriteKey) {
        spriteKey = key
        spriteColor = color
        const many = crystal => Array.from({ length: 6 }, () => makeSprite(color, crystal))
        sprites = { dot: many(false), crystal: many(true) }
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
        f.x += (wind * depth * 1.6 + Math.cos(f.phase) * layer.sway + f.push) * dt

        const size = f.size * cfg.size
        const d = size * 2
        if (cfg.speed === 0) {
            // без падения снежинка появляется в случайном месте и через пару секунд - в другом
            f.life -= dt
            if (f.life <= 0) Object.assign(f, makeFlake(layer, Math.random() * innerHeight), { life: 1 + Math.random() * 3 })
        } else {
            f.y += f.speed * cfg.speed * dt
            // положительная скорость - вниз, отрицательная - вверх
            if (cfg.speed > 0 && f.y > innerHeight + d) Object.assign(f, makeFlake(layer, -d))
            else if (cfg.speed < 0 && f.y < -d) Object.assign(f, makeFlake(layer, innerHeight + d))
        }
        if (f.x < -d) f.x = innerWidth + d
        else if (f.x > innerWidth + d) f.x = -d

        g.globalAlpha = layer.alpha
        if (layer.crystal && cfg.crystals) {
            g.save()
            g.translate(f.x, f.y)
            g.rotate(f.angle)
            g.drawImage(sprites.crystal[f.variant], -size, -size, d, d)
            g.restore()
        } else {
            g.drawImage(sprites.dot[f.variant], f.x - size, f.y - size, d, d)
        }
    }
    g.globalAlpha = 1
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

// не рисуем снег на элементах, уехавших под шапку или другой блок
function visible(el, r) {
    const y = r.top + 2
    if (y < 0 || y > innerHeight) return true
    return [0.2, 0.5, 0.8].some(k => {
        const hit = document.elementFromPoint(r.left + r.width * k, y)
        return !hit || el.contains(hit) || !!hit.closest('dialog')
    })
}

function draw(time = performance.now()) {
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    backCtx.clearRect(0, 0, innerWidth, innerHeight)
    const { r: red, g: green, b: blue, a: alpha } = cfg.color
    const color = `rgba(${red}, ${green}, ${blue}, ${alpha})`
    const dt = Math.min(0.05, (time - lastTime) / 1000 || 0)
    if (cfg.frost) updateFrost(color, time)
    else removeFrost()
    drawFlakes(color, time)
    ctx.fillStyle = color

    for (const el of piles.keys()) {
        if (!el.isConnected) piles.delete(el)
    }

    if (time - targetsAt > 500) {
        targets = [...document.querySelectorAll('.card, button, .snow-solid, .element-bg')]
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
        pile.seed ??= Math.random() * 100
        if (r.bottom < 0 || r.top > innerHeight + 60 || !visible(el, r)) continue
        drawPile(pile, r, Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, r.height / 2))
    }

    // полоску таймера повторяем на холсте поверх сугробов, иначе снег её закрывает
    const timer = document.getElementById('timerBar')
    const bar = timer && timer.getBoundingClientRect()
    if (bar && bar.width) {
        ctx.save()
        ctx.fillStyle = getComputedStyle(timer).backgroundColor
        ctx.fillRect(bar.left, bar.top, bar.width, bar.height)
        ctx.restore()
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
    drawSplats(dt)
    for (const ball of balls) if (ball !== held?.ball) drawBall(ball)
    if (held) drawBall(held.ball)
    if (cfg.outfits) {
        for (const head of balls) if (isSnowman(head)) drawOutfit(ctx, head, ballRadius(head.vol))
    }
    healTrails(dt)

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
    const on = root.classList.contains('anim-snow') || document.body.hasAttribute('data-sandbox')

    if (on && !canvas) {
        backCanvas = document.createElement('canvas')
        backCanvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1'
        document.body.append(backCanvas)
        // без этого фон body закрыл бы слой с z-index: -1
        document.body.style.isolation = 'isolate'
        backCtx = backCanvas.getContext('2d')
        canvas = document.createElement('canvas')
        // сугробы и снежки всегда поверх содержимого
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
        backCanvas.remove()
        canvas = null
        ctx = null
        backCanvas = null
        backCtx = null
        piles.clear()
        falling = []
        flakes = []
        balls = []
        splats = []
        removeFrost()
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
    if (cfg.frost) thaw(e.clientX, e.clientY)
    if (e.pointerType !== 'mouse') return
    if (speed > 0.6) shake(e.clientX, e.clientY)
    else if (cfg.trails) carve(e.clientX, e.clientY)
})
addEventListener('pointerdown', grab)
addEventListener('pointerup', release)
addEventListener('snow-config', e => {
    if (!canvas) return
    if (e.detail === 'clear') { balls = []; splats = []; falling = []; for (const p of piles.values()) p.h.fill(0) }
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
    for (const t of e.touches) {
        if (cfg.frost) thaw(t.clientX, t.clientY)
        if (cfg.trails) carve(t.clientX, t.clientY)
        else shake(t.clientX, t.clientY)
    }
}, { passive: true })

new MutationObserver(toggle).observe(root, { attributes: true, attributeFilter: ['class'] })

if (document.readyState === 'complete') toggle()
else addEventListener('load', toggle, { once: true })

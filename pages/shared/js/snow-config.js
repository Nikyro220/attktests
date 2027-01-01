import { Locale } from '/shared/js/locales.js'
// Настройки снега и морозного узора, их значения по умолчанию, сохранение и зависимости между настройками.
// SNOW_GROUPS описывает настройки для окна настроек, SNOW_DEFAULTS хранит значения по умолчанию.
// snowCfg содержит текущие значения, загруженные из localStorage поверх значений по умолчанию.
// setSnow меняет настройку и сохраняет её, snowVisible решает, нужно ли её показывать.
// SNOW_REQUIRES перечисляет настройки, которые зависят от других.

// Настройки снега: общие для окна настроек и snow.js
const KEY = 'snowCfg_v1'

// [ключ, подпись, по умолчанию, min, max, step, единица]
export const SNOW_GROUPS = [
    [Locale.get('snow.group.snow'), [
        ['amount', Locale.get('snow.amount'), 1, 0.2, 3, 0.1, '×'],
        ['speed', Locale.get('snow.speed'), 1, -2.5, 2.5, 0.1, '×'],
        ['behind', Locale.get('snow.behind'), true],
        ['size', Locale.get('snow.size'), 1, 0.5, 2.5, 0.1, '×'],
        ['wind', Locale.get('snow.wind'), 1, 0, 4, 0.1, '×'],
        ['crystals', Locale.get('snow.crystals'), true],
        ['flakeRes', Locale.get('snow.flakeRes'), 64, 16, 128, 8, 'px'],
        ['flakeArms', Locale.get('snow.flakeArms'), 6, 3, 12, 1, ''],
        ['flakeRandom', Locale.get('snow.flakeRandom'), 1, 0, 2, 0.1, '×'],
        ['color', Locale.get('snow.color'), { r: 220, g: 239, b: 255, a: 1 }]
    ]],
    [Locale.get('snow.group.frost'), [
        ['frost', Locale.get('snow.frost'), true],
        ['freezeAfter', Locale.get('snow.freezeAfter'), 300, 0, 3600, 10, Locale.get('snow.unitSec')],
        ['frostAmount', Locale.get('snow.frostAmount'), 1, 0.2, 4, 0.2, '×'],
        ['frostSize', Locale.get('snow.frostSize'), 1, 0.4, 3, 0.1, '×'],
        ['frostOpacity', Locale.get('snow.frostOpacity'), 0.4, 0.05, 1, 0.05, ''],
        ['frostThaw', Locale.get('snow.frostThaw'), 45, 0, 150, 5, 'px'],
        ['frostRegrow', Locale.get('snow.frostRegrow'), 1, 0, 5, 0.5, '×']
    ]],
    [Locale.get('snow.group.drifts'), [
        ['piles', Locale.get('snow.piles'), true],
        ['pileRate', Locale.get('snow.pileRate'), 1, 0.2, 5, 0.2, '×'],
        ['pileHeight', Locale.get('snow.pileHeight'), 0.6, 0.3, 2.5, 0.1, '×'],
        ['shake', Locale.get('snow.shake'), true],
        ['trails', Locale.get('snow.trails'), true],
        ['overhang', Locale.get('snow.overhang'), 0.5, 0, 2.5, 0.1, '×'],
        ['slope', Locale.get('snow.slope'), 5, 1, 15, 1, '']
    ]],
    [Locale.get('snow.group.balls'), [
        ['balls', Locale.get('snow.balls'), true],
        ['outfits', Locale.get('snow.outfits'), true],
        ['typeLoose', Locale.get('snow.typeLoose'), true],
        ['typeDense', Locale.get('snow.typeDense'), true],
        ['typeSticky', Locale.get('snow.typeSticky'), true],
        ['looseMelt', Locale.get('snow.looseMelt'), 4, 1, 10, 0.5, '×'],
        ['sink', Locale.get('snow.sink'), 0.25, 0, 0.6, 0.05, '×'],
        ['bounces', Locale.get('snow.bounces'), 3, 0, 10, 1, ''],
        ['bounceHeight', Locale.get('snow.bounceHeight'), 0.5, 0.1, 0.9, 0.1, '×'],
        ['splatLife', Locale.get('snow.splatLife'), 30, 5, 120, 5, ''],
        ['sagTime', Locale.get('snow.sagTime'), 6, 1, 30, 1, ''],
        ['smashSpeed', Locale.get('snow.smashSpeed'), 700, 300, 1600, 50, ''],
        ['breakSpeed', Locale.get('snow.breakSpeed'), 1000, 200, 1600, 100, ''],
        ['placeSpeed', Locale.get('snow.placeSpeed'), 220, 50, 800, 10, ''],
        ['ballMax', Locale.get('snow.ballMax'), 28, 14, 45, 1, 'px'],
        ['grow', Locale.get('snow.grow'), 0.25, 0.05, 1, 0.05, '×'],
        ['crumble', Locale.get('snow.crumble'), 2, 0, 10, 0.5, ''],
        ['gravity', Locale.get('snow.gravity'), 1600, 400, 3000, 100, ''],
        ['friction', Locale.get('snow.friction'), 1.6, 0.2, 5, 0.2, ''],
        ['fallHeight', Locale.get('snow.fallHeight'), 70, 30, 400, 10, 'px'],
        ['shakeOff', Locale.get('snow.shakeOff'), 1200, 300, 3000, 100, '']
    ]]
]

export const SNOW_DEFAULTS = Object.fromEntries(
    SNOW_GROUPS.flatMap(([, fields]) => fields.map(f => [f[0], f[2]]))
)

function load() {
    try {
        return JSON.parse(localStorage.getItem(KEY)) || {}
    } catch {
        return {}
    }
}

export const snowCfg = { ...SNOW_DEFAULTS, ...load() }
// раньше цвет хранился строкой
if (typeof snowCfg.color !== 'object') snowCfg.color = SNOW_DEFAULTS.color

// Параметр, который имеет смысл только при включённом переключателе (или другом параметре).
// Ключ — настройка, значение — от какого параметра она зависит.
export const SNOW_REQUIRES = {
    flakeRes: 'crystals', flakeArms: 'crystals', flakeRandom: 'crystals',
    frostAmount: 'frost', frostSize: 'frost', frostOpacity: 'frost', frostThaw: 'frost',
    frostRegrow: 'frost', freezeAfter: 'frost',
    pileRate: 'piles', pileHeight: 'piles', overhang: 'piles', slope: 'piles',
    trails: 'piles', shake: 'piles',
    typeLoose: 'balls', typeDense: 'balls', typeSticky: 'balls', outfits: 'balls',
    ballMax: 'balls', grow: 'balls', crumble: 'balls', gravity: 'balls', friction: 'balls',
    fallHeight: 'balls', shakeOff: 'balls', placeSpeed: 'balls', breakSpeed: 'balls', splatLife: 'balls',
    looseMelt: 'typeLoose', sink: 'typeLoose',
    bounces: 'typeDense', bounceHeight: 'typeDense',
    smashSpeed: 'typeSticky', sagTime: 'typeSticky',
}

// Показывать ли настройку: все родители (по цепочке) должны быть включены.
export function snowVisible(key, cfg = snowCfg) {
    const parent = SNOW_REQUIRES[key]
    if (!parent) return true
    return !!cfg[parent] && snowVisible(parent, cfg)
}

export function setSnow(key, value) {
    snowCfg[key] = value
    const changed = Object.fromEntries(Object.entries(snowCfg).filter(([k, v]) => v !== SNOW_DEFAULTS[k]))
    try { localStorage.setItem(KEY, JSON.stringify(changed)) } catch {}
    dispatchEvent(new CustomEvent('snow-config', { detail: key }))
}

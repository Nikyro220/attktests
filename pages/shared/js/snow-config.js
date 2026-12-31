// Настройки снега: общие для окна настроек и snow.js
const KEY = 'snowCfg_v1'

// [ключ, подпись, по умолчанию, min, max, step, единица]
export const SNOW_GROUPS = [
    ['Снегопад', [
        ['amount', 'Количество снежинок', 1, 0.2, 3, 0.1, '×'],
        ['speed', 'Скорость падения (0 - на месте, < 0 - вверх)', 1, -2.5, 2.5, 0.1, '×'],
        ['behind', 'Снежинки только на фоне', true],
        ['size', 'Размер снежинок', 1, 0.5, 2.5, 0.1, '×'],
        ['wind', 'Сила ветра', 1, 0, 4, 0.1, '×'],
        ['crystals', 'Фигурные снежинки', true],
        ['flakeRes', 'Разрешение снежинок', 64, 16, 128, 8, 'px'],
        ['flakeArms', 'Лучей у фигурной', 6, 3, 12, 1, ''],
        ['flakeRandom', 'Случайность формы', 1, 0, 2, 0.1, '×'],
        ['color', 'Цвет снега', { r: 220, g: 239, b: 255, a: 1 }]
    ]],
    ['Морозный узор', [
        ['frost', 'Узор по краям', true],
        ['freezeAfter', 'Иней нарастает после бездействия, с (0 - никогда)', 300, 0, 3600, 10, 'с'],
        ['frostAmount', 'Густота', 1, 0.2, 4, 0.2, '×'],
        ['frostSize', 'Размер пятен', 1, 0.4, 3, 0.1, '×'],
        ['frostOpacity', 'Яркость', 0.4, 0.05, 1, 0.05, ''],
        ['frostThaw', 'Радиус оттаивания (0 - не тает)', 45, 0, 150, 5, 'px'],
        ['frostRegrow', 'Скорость нарастания обратно', 1, 0, 5, 0.5, '×']
    ]],
    ['Сугробы', [
        ['piles', 'Сугробы накапливаются', true],
        ['pileRate', 'Скорость накопления', 1, 0.2, 5, 0.2, '×'],
        ['pileHeight', 'Высота сугробов', 0.6, 0.3, 2.5, 0.1, '×'],
        ['shake', 'Стряхивать мышью и пальцем', true],
        ['trails', 'Следы в сугробах', true],
        ['overhang', 'Свисание сугробов', 0.5, 0, 2.5, 0.1, '×'],
        ['slope', 'Крутизна склонов', 5, 1, 15, 1, '']
    ]],
    ['Снежки', [
        ['balls', 'Можно лепить снежки', true],
        ['outfits', 'Наряды для снеговика', true],
        ['typeLoose', 'Лепятся рыхлые', true],
        ['typeDense', 'Лепятся плотные', true],
        ['typeSticky', 'Лепятся липкие', true],
        ['looseMelt', 'Рыхлый тает быстрее в', 4, 1, 10, 0.5, '×'],
        ['sink', 'Проседание рыхлого', 0.25, 0, 0.6, 0.05, '×'],
        ['bounces', 'Отскоков у плотного', 3, 0, 10, 1, ''],
        ['bounceHeight', 'Высота отскока (доля от пролёта)', 0.5, 0.1, 0.9, 0.1, '×'],
        ['splatLife', 'Пятно на стене держится', 30, 5, 120, 5, ''],
        ['sagTime', 'Липкий проседает через, с', 6, 1, 30, 1, ''],
        ['smashSpeed', 'Липкий разлетается при броске от', 700, 300, 1600, 50, ''],
        ['breakSpeed', 'Прочность при броске в шар', 1000, 200, 1600, 100, ''],
        ['placeSpeed', 'Порог "положил / бросил"', 220, 50, 800, 10, ''],
        ['ballMax', 'Максимальный радиус', 28, 14, 45, 1, 'px'],
        ['grow', 'Скорость роста', 0.25, 0.05, 1, 0.05, '×'],
        ['crumble', 'Скорость осыпания (0 - не тают)', 2, 0, 10, 0.5, ''],
        ['gravity', 'Гравитация', 1600, 400, 3000, 100, ''],
        ['friction', 'Трение качения', 1.6, 0.2, 5, 0.2, ''],
        ['fallHeight', 'Разбивается при падении с', 70, 30, 400, 10, 'px'],
        ['shakeOff', 'Устойчивость снеговика при переносе', 1200, 300, 3000, 100, '']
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

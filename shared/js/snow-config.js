// Настройки снега: общие для окна настроек и snow.js
const KEY = 'snowCfg_v1'

// [ключ, подпись, по умолчанию, min, max, step, единица]
export const SNOW_GROUPS = [
    ['Снегопад', [
        ['amount', 'Количество снежинок', 1, 0.2, 3, 0.1, '×'],
        ['speed', 'Скорость падения', 1, 0.3, 2.5, 0.1, '×'],
        ['size', 'Размер снежинок', 1, 0.5, 2.5, 0.1, '×'],
        ['wind', 'Сила ветра', 1, 0, 4, 0.1, '×'],
        ['crystals', 'Фигурные снежинки', true],
        ['color', 'Цвет снега', { r: 220, g: 239, b: 255, a: 1 }]
    ]],
    ['Сугробы', [
        ['piles', 'Сугробы накапливаются', true],
        ['pileRate', 'Скорость накопления', 1, 0.2, 5, 0.2, '×'],
        ['pileHeight', 'Высота сугробов', 1, 0.3, 2.5, 0.1, '×'],
        ['shake', 'Стряхивать мышью и пальцем', true]
    ]],
    ['Снежки', [
        ['balls', 'Можно лепить снежки', true],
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

export function setSnow(key, value) {
    snowCfg[key] = value
    const changed = Object.fromEntries(Object.entries(snowCfg).filter(([k, v]) => v !== SNOW_DEFAULTS[k]))
    try { localStorage.setItem(KEY, JSON.stringify(changed)) } catch {}
    dispatchEvent(new CustomEvent('snow-config', { detail: key }))
}
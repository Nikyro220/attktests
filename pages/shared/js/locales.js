// Локализация интерфейса. Словари лежат в папке shared/locales в файлах по языкам, ключи плоские.
// Locale.get возвращает строку по ключу, а места для вида {имя} заполняет из переданного объекта.
// Locale.set переопределяет строку до перезагрузки страницы.
// Locale.setLanguage меняет язык и запоминает выбор.
// Locale.apply заменяет тексты в элементах с атрибутом data-i18n.
// Locale.languages содержит список доступных языков.
// Если ключа нет в выбранном языке, берётся русский вариант.

// Локализация интерфейса. Словари лежат в shared/locales/<язык>.json с плоскими ключами:
//   {"bind.confirm": "Подтвердить ответ", "stats.line": "Правильно {w} · Неправильно {l}"}
// Локализация работает так:
//   Locale.get('stats.line', {w: 3, l: 1}) -> 'Правильно 3 · Неправильно 1'
//   Locale.get('missing.key')              -> 'missing.key' (если ключа нет ни в языке, ни в русском)
//   Locale.set('ui.close', 'Закрыть окно') -> переопределяет строку до перезагрузки страницы
// Язык выбирается в «Настройках» и запоминается. Русский — запасной для любого ключа.

import { localStore } from '/shared/js/utils.js'

const LANGUAGES = [
    { id: 'ru_ru', label: 'Русский' },
    { id: 'en_us', label: 'English' }
]
const DEFAULT_LANG = 'ru_ru'
const STORAGE_KEY = 'language_v1'
const BASE = '/shared/locales/'

let current = DEFAULT_LANG
let dict = {}      // строки выбранного языка
let fallback = {}  // русские строки: запасной вариант

async function readDict(id) {
    const res = await fetch(BASE + id + '.json')
    if (!res.ok) throw new Error(`Не загрузился словарь ${id}: ${res.status}`)
    return res.json()
}

// Загружает словарь выбранного языка. Если сохранённого языка уже нет, берётся русский.
async function load() {
    const saved = localStore.get(STORAGE_KEY)
    current = LANGUAGES.some(l => l.id === saved) ? saved : DEFAULT_LANG
    fallback = await readDict(DEFAULT_LANG)
    dict = current === DEFAULT_LANG ? fallback : await readDict(current).catch(() => ({}))
    document.documentElement.lang = current.slice(0, 2)
}

export const Locale = {
    languages: LANGUAGES,

    get current() {
        return current
    },

    // Строка по ключу. vars подставляются вместо {имя}. Нет ключа — возвращается сам ключ.
    get(key, vars) {
        const raw = String(dict[key] ?? fallback[key] ?? key)
        if (!vars) return raw
        return raw.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match))
    },

    // Переопределяет строку в текущей сессии (не сохраняется в файлах и не переживает перезагрузку)
    set(key, value) {
        dict[key] = String(value)
    },

    // Запоминает язык. Применяется после перезагрузки страницы.
    setLanguage(id) {
        if (LANGUAGES.some(l => l.id === id)) localStore.set(STORAGE_KEY, id)
    },

    // Заменяет текст у элементов с data-i18n="ключ"
    apply(root = document) {
        root.querySelectorAll('[data-i18n]').forEach(el => {
            el.textContent = Locale.get(el.dataset.i18n)
        })
    }
}

await load()

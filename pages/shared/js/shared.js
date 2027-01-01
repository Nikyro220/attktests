// Константы приложения и несколько простых функций.
// Версия, язык дат, пути и ключи хранилища включают VERSION, LOCALE, PATHS и STORAGE.
// Единицы времени в миллисекундах содержатся в MS.
// Ограничения и обозначения включают INFINITE_COUNT и INFINITY_SYMBOL.
// Значения по умолчанию включают DEFAULT_TEST_COUNT, DEFAULT_EXAM_MINUTES и DEFAULT_ANSWER_DELAY_S.
// Настройки поиска включают DEFAULT_SEARCH_PRECISION, SEARCH_DEBOUNCE_MS и MIN_MATCH_CHARS.
// Параметры снега и интерфейса содержатся в SNOW и UI.
// Простые функции включают clamp, который ограничивает число диапазоном, и pad2, который дополняет число нулём до двух знаков.

export const VERSION = 3
export const LOCALE = 'ru-RU'

export const MS = {
    SECOND: 1000,
    MINUTE: 60_000,
    HOUR: 3_600_000,
    DAY: 86_400_000
}

export const PATHS = {
    JSON_ROOT: '/src/json/',
    JSON_REL: '../src/json/'
}

export const STORAGE = {
    SETTINGS: 'settings_v2',
    LOOKUP_PREFIX: 'lookup_settings_',
    SUBJECTS_PREFIX: 'subjects_',
    QUIZ_STATE_PREFIX: 'quizState:',
    SNOW: 'snow-piles'
}

export const INFINITE_COUNT = 999999
export const INFINITY_SYMBOL = '∞'
export const DEFAULT_TEST_COUNT = 10
export const DEFAULT_EXAM_MINUTES = 45
export const DEFAULT_ANSWER_DELAY_S = 3
export const DEFAULT_SEARCH_PRECISION = '0.35'
export const SEARCH_DEBOUNCE_MS = 150
export const MIN_MATCH_CHARS = 2

export const SNOW = {
    STEP: 4,
    DENSITY: 80,
    AMOUNT: 0.4,
    MAX_CARD: 14,
    MAX_OTHER: 7,
    MAX_PARTICLES: 300,
    SAVE_INTERVAL: 2000
}

export const UI = {
    FINISHED: 'test.finished',
    TIME_UP: 'test.timeUp',
    NOT_FOUND: 'search.empty',
    LABEL_LEFT: 'time.left',
    CONFETTI_COUNT: 40
}

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))

export const pad2 = n => String(n).padStart(2, '0')
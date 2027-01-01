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
    FINISHED: 'Тест завершён',
    TIME_UP: 'Время вышло - экзамен закончен',
    NOT_FOUND: 'Ничего не найдено',
    LABEL_LEFT: 'Осталось:',
    CONFETTI_COUNT: 40
}

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n))

export const pad2 = n => String(n).padStart(2, '0')
// Горячие клавиши, их значения по умолчанию, подписи и перенастройка пользователем.
// KeyBinds.bindKey назначает действие на клавишу, KeyBinds.bindKeyUp на отпускание клавиши.
// KeyBinds.bindChord и KeyBinds.bindCombo назначают сочетания клавиш.
// KeyBinds.onChange вызывает функцию после смены сочетаний, KeyBinds.resetAll возвращает значения по умолчанию.
// DEFAULT_BINDS хранит значения по умолчанию, bindLabel возвращает подпись действия.
// normalizeKey и keyLabel готовят сочетание к записи и показу.
// supported показывает, есть ли у устройства физическая клавиатура, то есть не телефон.

import { localStore } from '/shared/js/utils.js'
import { Locale } from '/shared/js/locales.js'

const STORAGE_KEY = 'keybinds_v1'

const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta']
const MOD_CODES = {
	ControlLeft: 'Ctrl', ControlRight: 'Ctrl',
	AltLeft: 'Alt', AltRight: 'Alt',
	ShiftLeft: 'Shift', ShiftRight: 'Shift',
	MetaLeft: 'Meta', MetaRight: 'Meta'
}

const ALIASES = {
	space: 'Space', ' ': 'Space',
	enter: 'Enter', return: 'Enter',
	esc: 'Escape', escape: 'Escape',
	tab: 'Tab', backspace: 'Backspace', delete: 'Delete',
	up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
	ctrl: 'Ctrl', control: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Meta', cmd: 'Meta'
}

// Привязки по умолчанию. Значение — список комбинаций; любая из них срабатывает (логическое «или»).
export const DEFAULT_BINDS = {
	'choose.1': ['Digit1'],
	'choose.2': ['Digit2'],
	'choose.3': ['Digit3'],
	'choose.4': ['Digit4'],
	'choose.5': ['Digit5'],
	'confirm': ['Enter'],
	'skipPause': ['Enter'],
	'restart': ['KeyR'],
	'pause': ['Space']
}

// Название действия для окна настроек, из словаря: bind.<имя>
export const bindLabel = name => Locale.get('bind.' + name)

const KEY_LABELS = {
	get Space() { return Locale.get('key.space') }, Escape: 'Esc', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Tab: 'Tab',
	ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→'
}

export const supported = typeof matchMedia === 'function' && matchMedia('(any-pointer: fine)').matches

// Приводит запись вида 'r', '1', 'ctrl', 'space', 'KeyR' к коду клавиши (значению e.code)
export function normalizeKey(key) {
	const s = String(key).trim()
	if (/^[a-z]$/i.test(s)) return 'Key' + s.toUpperCase()
	if (/^\d$/.test(s)) return 'Digit' + s
	return ALIASES[s.toLowerCase()] ?? s
}

// Разбор комбинации. Все клавиши должны быть нажаты одновременно (аккорд), модификаторы — тоже.
//   'KeyA' -> {keys: ['KeyA'], mods: []}
//   'Ctrl+KeyZ' или ['ctrl', 'z'] -> {keys: ['KeyZ'], mods: ['Ctrl']}
//   ['KeyA', 'KeyB'] или 'KeyA+KeyB' -> {keys: ['KeyA', 'KeyB'], mods: []}
function parseCombo(input) {
	const items = (Array.isArray(input) ? input : String(input).split('+')).map(normalizeKey)
	const mods = MODS.filter(m => items.includes(m))
	let keys = items.filter(k => !MODS.includes(k))
	if (!keys.length) keys = [mods.pop()]
	return {keys, mods: mods.filter(m => !keys.includes(m))}
}

function comboString({keys, mods}) {
	return [...MODS.filter(m => mods.includes(m)), ...keys].join('+')
}

// Текст для показа пользователю: 'Ctrl+KeyZ' -> 'Ctrl+Z'
export function keyLabel(combo) {
	return combo.split('+').map(part => {
		if (MODS.includes(part)) return part
		if (/^Key[A-Z]$/.test(part)) return part.slice(3)
		if (/^Digit\d$/.test(part)) return part.slice(5)
		return KEY_LABELS[part] ?? part
	}).join('+')
}

const canon = code => MOD_CODES[code] ?? code

const events = new EventTarget()
const held = new Set()
const pressedNow = new Set()
const releasedNow = new Set()

const keyHandlers = []            // {spec, fn, up, repeat}
const sequences = []              // {specs, maxDelay, fn, idx, last}
const namedHandlers = new Map()   // name -> {down: Set, up: Set}
let compiled = {}                 // name -> [spec]
let binds = {}                    // name -> ['Digit1', 'Ctrl+KeyZ', ...]

// По умолчанию игнорируем ввод в полях и при открытом диалоге (настройки)
let guard = e => !!e.target.closest?.('input, textarea, select, [contenteditable]') || !!document.querySelector('dialog[open]')

function loadBinds() {
	const stored = localStore.json(STORAGE_KEY, {})
	const result = {}
	for (const [name, list] of Object.entries(DEFAULT_BINDS)) result[name] = list.slice()
	for (const [name, list] of Object.entries(stored)) {
		if (Array.isArray(list) && list.every(s => typeof s === 'string')) result[name] = list.slice()
	}
	return result
}

function saveBinds() {
	const changed = {}
	for (const [name, list] of Object.entries(binds)) {
		const def = DEFAULT_BINDS[name] ?? []
		if (list.join('|') !== def.join('|')) changed[name] = list
	}
	if (Object.keys(changed).length) localStore.setJson(STORAGE_KEY, changed)
	else localStore.remove(STORAGE_KEY)
}

function compile() {
	compiled = {}
	for (const [name, list] of Object.entries(binds)) compiled[name] = list.map(s => parseCombo(s))
}

function notify() {
	events.dispatchEvent(new Event('change'))
}

// Срабатывает, когда событие пришло от одной из клавиш комбинации и остальные клавиши и модификаторы уже удерживаются
function matchSpec(spec, k) {
	return spec.keys.includes(k)
		&& spec.keys.every(x => x === k || held.has(x))
		&& MODS.every(m => m === k || held.has(m) === spec.mods.includes(m))
}

// Все клавиши и модификаторы комбинации удерживаются сейчас
function comboHeld(spec) {
	return spec.keys.every(x => held.has(x)) && spec.mods.every(m => held.has(m))
}

function fireNamed(name, e, kind) {
	const h = namedHandlers.get(name)
	if (!h) return
	for (const fn of h[kind]) fn(e, name)
}

function runSequences(e, k) {
	for (const seq of sequences) {
		let i = seq.idx > 0 && e.timeStamp - seq.last > seq.maxDelay ? 0 : seq.idx
		if (!matchSpec(seq.specs[i], k)) {
			i = 0
			if (!matchSpec(seq.specs[0], k)) {
				seq.idx = 0
				continue
			}
		}
		seq.idx = i + 1
		seq.last = e.timeStamp
		if (seq.idx === seq.specs.length) {
			seq.idx = 0
			seq.fn(e)
		}
	}
}

// Сброс «нажато в этом кадре» сразу после того, как кадр обработал события
let clearScheduled = false
function scheduleClear() {
	if (clearScheduled) return
	clearScheduled = true
	requestAnimationFrame(() => {
		pressedNow.clear()
		releasedNow.clear()
		clearScheduled = false
	})
}

if (supported) {
	binds = loadBinds()
	compile()

	addEventListener('keydown', e => {
		const k = canon(e.code)
		held.add(k)
		if (!e.repeat) pressedNow.add(k)
		scheduleClear()

		if (guard(e)) return

		for (const h of keyHandlers) {
			if (h.up || (e.repeat && !h.repeat) || !matchSpec(h.spec, k)) continue
			h.fn(e)
		}
		if (!e.repeat) runSequences(e, k)

		for (const [name, specs] of Object.entries(compiled)) {
			if (!specs.some(s => matchSpec(s, k))) continue
			if (e.repeat) {
				const h = namedHandlers.get(name)
				if (!h || h.repeat !== true) continue
			}
			fireNamed(name, e, 'down')
		}
	})

	addEventListener('keyup', e => {
		const k = canon(e.code)
		held.delete(k)
		releasedNow.add(k)
		scheduleClear()

		if (guard(e)) return
		for (const h of keyHandlers) {
			if (h.up && matchSpec(h.spec, k)) h.fn(e)
		}
		for (const [name, specs] of Object.entries(compiled)) {
			if (specs.some(s => s.keys.includes(k))) fireNamed(name, e, 'up')
		}
	})

	addEventListener('blur', () => held.clear())
}

const noop = () => () => {}

// Текущий ожидающий захват: finish(null). Нужен, чтобы новый захват мог отменить старый
let pendingCapture = null
function cancelPendingCapture() {
	if (pendingCapture) pendingCapture(null)
}

export const KeyBinds = {
	supported,

	// Прямые привязки. fn(e). Комбинации: 'Ctrl+KeyZ' или ['ctrl', 'z'].
	// opts.repeat — вызывать и при автоповторе клавиши (по умолчанию нет).
	bindKey(key, fn, opts = {}) {
		if (!supported) return noop()
		const h = {spec: parseCombo(key), fn, up: false, repeat: !!opts.repeat}
		keyHandlers.push(h)
		return () => keyHandlers.splice(keyHandlers.indexOf(h), 1)
	},

	bindKeyUp(key, fn) {
		if (!supported) return noop()
		const h = {spec: parseCombo(key), fn, up: true, repeat: false}
		keyHandlers.push(h)
		return () => keyHandlers.splice(keyHandlers.indexOf(h), 1)
	},

	// Аккорд: все клавиши нажаты одновременно, fn срабатывает на нажатии последней из них.
	// bindChord(['KeyA', 'KeyB'], fn) — это A+B; с модификатором: bindChord(['Ctrl', 'KeyA', 'KeyB'], fn)
	bindChord(keys, fn, opts = {}) {
		return KeyBinds.bindKey(keys, fn, opts)
	},

	// Комбинация с модификатором: bindCombo(['Ctrl', 'KeyZ'], fn). То же, что bindChord.
	bindCombo(keys, fn, opts = {}) {
		return KeyBinds.bindKey(keys, fn, opts)
	},

	// Ctrl + каждая из клавиш: bindCtrl(['z', 'y'], fn) — fn(e, 'KeyZ') / fn(e, 'KeyY')
	bindCtrl(keys, fn, opts = {}) {
		if (!supported) return noop()
		const list = Array.isArray(keys) ? keys : [keys]
		const unbinds = list.map(k => {
			const code = normalizeKey(k)
			return KeyBinds.bindKey(['Ctrl', code], e => fn(e, code), opts)
		})
		return () => unbinds.forEach(u => u())
	},

	// Последовательность: bindSequence(['KeyG', 'KeyH'], 800, fn)
	// maxInputDelay — сколько миллисекунд можно ждать следующую клавишу.
	bindSequence(keys, maxInputDelay, fn) {
		if (!supported) return noop()
		const seq = {specs: keys.map(k => parseCombo(k)), maxDelay: maxInputDelay, fn, idx: 0, last: 0}
		sequences.push(seq)
		return () => sequences.splice(sequences.indexOf(seq), 1)
	},

	// Именованная привязка: bindNamed('restart', fn). fn(e, name).
	// opts.repeat — вызывать и при автоповторе.
	bindNamed(name, fn, opts = {}) {
		if (!supported) return noop()
		if (!namedHandlers.has(name)) namedHandlers.set(name, {down: new Set(), up: new Set(), repeat: false})
		const h = namedHandlers.get(name)
		h.down.add(fn)
		if (opts.repeat) h.repeat = true
		return () => h.down.delete(fn)
	},

	bindNamedUp(name, fn) {
		if (!supported) return noop()
		if (!namedHandlers.has(name)) namedHandlers.set(name, {down: new Set(), up: new Set(), repeat: false})
		const h = namedHandlers.get(name)
		h.up.add(fn)
		return () => h.up.delete(fn)
	},

	// Текущие привязки имени (копия). Пример: ['Digit1', 'Ctrl+KeyZ']
	getNamed(name) {
		return (binds[name] ?? []).slice()
	},

	// Задать привязку имени. keys — строка или массив. Одна клавиша может быть у нескольких действий:
	// каждое из них срабатывает само по себе, поэтому ничего у других имён не снимается.
	setNamed(name, keys) {
		if (!supported) return
		const list = (Array.isArray(keys) ? keys : [keys]).map(k => comboString(parseCombo(k)))
		binds[name] = [...new Set(list)]
		compile()
		saveBinds()
		notify()
	},

	resetNamed(name) {
		if (!supported) return
		binds[name] = (DEFAULT_BINDS[name] ?? []).slice()
		compile()
		saveBinds()
		notify()
	},

	resetAll() {
		if (!supported) return
		binds = Object.fromEntries(Object.entries(DEFAULT_BINDS).map(([n, l]) => [n, l.slice()]))
		compile()
		saveBinds()
		notify()
	},

	names() {
		return Object.keys(binds)
	},

	// Ждёт комбинацию: клавиши (с модификаторами или без) нажимаются вместе, результат — когда все отпущены.
	// Примеры результата: 'KeyR', 'Ctrl+KeyQ', 'KeyA+KeyB'. Esc до первой клавиши — отмена (resolve(null)).
	capture() {
		// Ждёт только одна привязка за раз: начатый захват отменяет предыдущий, иначе одна клавиша
		// достанется сразу всем ожидающим, например первому ответу, если нажали и его кнопку, и второго
		cancelPendingCapture()
		return new Promise(resolve => {
			if (!supported) return resolve(null)
			const pressed = []          // основные клавиши в порядке нажатия
			const comboMods = new Set() // модификаторы, которые были нажаты во время ввода
			const heldMods = new Set()  // модификаторы, которые удерживаются сейчас
			const down = new Set()      // основные клавиши, которые удерживаются сейчас
			let finished = false

			const finish = value => {
				if (finished) return
				finished = true
				if (pendingCapture === finish) pendingCapture = null
				removeEventListener('keydown', onDown, true)
				removeEventListener('keyup', onUp, true)
				resolve(value)
			}
			pendingCapture = finish

			const onDown = e => {
				const k = canon(e.code)
				// модификаторы не перехватываем: обычный учёт held должен их видеть
				if (MOD_CODES[e.code]) {
					heldMods.add(k)
					comboMods.add(k)
					return
				}
				e.preventDefault()
				e.stopImmediatePropagation()
				if (k === 'Escape' && !pressed.length) return finish(null)
				if (!pressed.includes(k)) pressed.push(k)
				down.add(k)
				heldMods.forEach(m => comboMods.add(m))
			}

			const onUp = e => {
				const k = canon(e.code)
				if (MOD_CODES[e.code]) {
					heldMods.delete(k)
					return
				}
				e.preventDefault()
				e.stopImmediatePropagation()
				down.delete(k)
				if (!down.size && pressed.length) {
					finish(comboString({keys: pressed, mods: MODS.filter(m => comboMods.has(m))}))
				}
			}

			addEventListener('keydown', onDown, true)
			addEventListener('keyup', onUp, true)
		})
	},

	// Опрос состояния. Клавиша — как в normalizeKey (например 'KeyR', 'r', 'Ctrl').
	getKeyDown(key) {
		return supported && pressedNow.has(normalizeKey(key))
	},
	getKeyHeld(key) {
		return supported && held.has(normalizeKey(key))
	},
	getKeyUp(key) {
		return supported && releasedNow.has(normalizeKey(key))
	},

	// Для комбинаций: «down» — последняя из клавиш нажата в этом кадре, пока все удерживаются
	getNamedDown(name) {
		return supported && (compiled[name] ?? []).some(s => s.keys.some(x => pressedNow.has(x)) && comboHeld(s))
	},
	getNamedHeld(name) {
		return supported && (compiled[name] ?? []).some(s => comboHeld(s))
	},
	getNamedUp(name) {
		return supported && (compiled[name] ?? []).some(s => s.keys.some(x => releasedNow.has(x)))
	},

	// Сбросить «нажато/отпущено в этом кадре» вручную, если свой игровой цикл
	endFrame() {
		pressedNow.clear()
		releasedNow.clear()
	},

	// Свой обработчик защиты: fn(e) -> true, если события клавиш нужно игнорировать
	setGuard(fn) {
		guard = fn
	},

	onChange(fn) {
		events.addEventListener('change', fn)
		return () => events.removeEventListener('change', fn)
	},

	keyLabel
}

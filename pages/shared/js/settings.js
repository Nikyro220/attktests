import { SNOW_GROUPS, SNOW_DEFAULTS, snowCfg, setSnow, snowVisible } from '/shared/js/snow-config.js'
import { FontPicker } from '/shared/js/ui.js'

const STORAGE_KEYS = {
    SETTINGS: 'settings_v2',
    THEME_CSS: 'themeCss_v2',
    FAST_MODE: 'fastMode_v2',
    NO_ANIM: 'noAnim_v2',
    ANIM_PREFIX: 'anim2.'
}

const Storage = {
	get(key) {
		try {
			return localStorage.getItem(key)
		} catch (e) {
			return null
		}
	},

	set(key, value) {
		try {
			localStorage.setItem(key, value)
		} catch (e) {}
	},

	remove(key) {
		try {
			localStorage.removeItem(key)
		} catch (e) {}
	},

	json(key, fallback = {}) {
		try {
			return JSON.parse(this.get(key)) ?? fallback
		} catch (e) {
			return fallback
		}
	}
}

class Setting {
	constructor({key, label, get, set, reset, defaultValue, type = 'text', attrs = {}, cssName = null, changed = null, options = null}) {
		this.options = options
		this.key = key
		this.label = label
		this.type = type
		this.attrs = attrs
		this.defaultValue = defaultValue
		this.cssName = cssName
		this._get = get
		this._set = set
		this._reset = reset
		this._changed = changed
	}

	read() {
		if (this._get) return this._get(this)
		return this.defaultValue
	}

	write(value) {
		if (this._set) this._set(value, this)
	}

	clear() {
		if (this._reset) this._reset(this)
	}

	isChanged() {
		if (this._changed) return this._changed()
		return String(this.read()) !== String(this.defaultValue)
	}
}

class RangeSetting extends Setting {
	constructor(opts) {
		super({...opts, type: 'range', attrs: {min: opts.min, max: opts.max, step: opts.step ?? 1}})
		this.unit = opts.unit ?? ''
	}
}

class CheckboxSetting extends Setting {
	constructor(opts) {
		super({...opts, type: 'checkbox'})
	}
}

class ColorSetting extends Setting {
	constructor(opts) {
		super({...opts, type: 'color'})
		this.mode = 'rgb'
		this.expanded = false
		this._rgba = opts.rgba
		this._applyRgba = opts.applyRgba
	}

	rgba() {
		return this._rgba()
	}

	writeRgba(c) {
		this._applyRgba(c)
	}

	read() {
		return rgbToHex(this.rgba())
	}

	write(hex) {
		this.writeRgba({...hexToRgb(hex), a: this.rgba().a})
	}

	text(format) {
		const c = this.rgba()
		const a = +c.a.toFixed(2)
		if (format === 'hex') return rgbaToHex(c)
		if (format === 'rgb') return `${c.r}, ${c.g}, ${c.b}, ${a}`
		const hsl = rgbToHsl(c)
		return `${hsl.h}, ${hsl.s}, ${hsl.l}, ${a}`
	}

	parseText(text, format) {
		const t = text.trim()
		const hex = t.match(/^#?([0-9a-f]{6})([0-9a-f]{2})?$/i)

		if (hex) {
			const a = hex[2] ? Math.round(parseInt(hex[2], 16)/255*100)/100 : this.rgba().a
			return {...hexToRgb('#' + hex[1]), a}
		}

		const parts = t.split(',').map(s => parseFloat(s))
		if (parts.length < 3 || parts.slice(0, 3).some(isNaN)) return null

		const a = parts[3] !== undefined && !isNaN(parts[3]) ? clamp(parts[3], 0, 1) : this.rgba().a

		if (format === 'rgb') {
			return {
				r: clamp(Math.round(parts[0]), 0, 255),
				g: clamp(Math.round(parts[1]), 0, 255),
				b: clamp(Math.round(parts[2]), 0, 255),
				a
			}
		}

		return {
			...hslToRgb({h: clamp(parts[0], 0, 360), s: clamp(parts[1], 0, 100), l: clamp(parts[2], 0, 100)}),
			a
		}
	}

	channelValues(mode) {
		const c = this.rgba()
		if (mode === 'rgb') return c
		return {...rgbToHsl(c), a: c.a}
	}

	setChannel(mode, name, value) {
		const v = +value
		const cur = this.rgba()

		if (name === 'a') {
			this.writeRgba({...cur, a: v})
			return
		}

		if (mode === 'rgb') {
			this.writeRgba({...cur, [name]: v})
			return
		}

		const hsl = {...rgbToHsl(cur), [name]: v}
		this.writeRgba({...hslToRgb(hsl), a: cur.a})
	}

	channels() {
		return {
			rgb: [
				{name: 'r', label: 'R', min: 0, max: 255, step: 1},
				{name: 'g', label: 'G', min: 0, max: 255, step: 1},
				{name: 'b', label: 'B', min: 0, max: 255, step: 1},
				{name: 'a', label: 'A', min: 0, max: 1, step: 0.01}
			],
			hsl: [
				{name: 'h', label: 'H', min: 0, max: 360, step: 1},
				{name: 's', label: 'S', min: 0, max: 100, step: 1},
				{name: 'l', label: 'L', min: 0, max: 100, step: 1},
				{name: 'a', label: 'A', min: 0, max: 1, step: 0.01}
			]
		}
	}
}

class Group {
	constructor(title, settings = [], {open = false, reset = null} = {}) {
		this.reset = reset
		this.title = title
		this.settings = settings
		this.open = open
	}
}

const root = document.documentElement

function clamp(n, min, max) {
	return Math.min(max, Math.max(min, n))
}

function hexToRgb(hex) {
	return {
		r: parseInt(hex.slice(1, 3), 16),
		g: parseInt(hex.slice(3, 5), 16),
		b: parseInt(hex.slice(5, 7), 16)
	}
}

function rgbToHex({r, g, b}) {
	return '#' + [r, g, b].map(n => Math.round(n).toString(16).padStart(2, '0')).join('')
}

function rgbaToHex({r, g, b, a}) {
	const alpha = a < 1 ? Math.round(clamp(a, 0, 1)*255).toString(16).padStart(2, '0') : ''
	return rgbToHex({r, g, b}) + alpha
}

function rgbToHsl({r, g, b}) {
	r /= 255
	g /= 255
	b /= 255
	const max = Math.max(r, g, b)
	const min = Math.min(r, g, b)
	const l = (max + min) / 2
	const d = max - min
	let h = 0
	let s = 0

	if (d) {
		s = d / (1 - Math.abs(2*l - 1))
		if (max === r) h = ((g - b) / d) % 6
		else if (max === g) h = (b - r) / d + 2
		else h = (r - g) / d + 4
		h = (h*60 + 360) % 360
	}

	return {h: Math.round(h), s: Math.round(s*100), l: Math.round(l*100)}
}

function hslToRgb({h, s, l}) {
	s /= 100
	l /= 100
	const c = (1 - Math.abs(2*l - 1)) * s
	const x = c * (1 - Math.abs((h/60) % 2 - 1))
	const m = l - c / 2
	let r = 0
	let g = 0
	let b = 0

	if (h < 60) [r, g, b] = [c, x, 0]
	else if (h < 120) [r, g, b] = [x, c, 0]
	else if (h < 180) [r, g, b] = [0, c, x]
	else if (h < 240) [r, g, b] = [0, x, c]
	else if (h < 300) [r, g, b] = [x, 0, c]
	else [r, g, b] = [c, 0, x]

	return {r: Math.round((r + m)*255), g: Math.round((g + m)*255), b: Math.round((b + m)*255)}
}

function computedVarRgba(cssVar) {
	const probe = document.createElement('div')
	probe.style.color = `var(${cssVar})`
	probe.style.display = 'none'
	document.body.appendChild(probe)
	const color = getComputedStyle(probe).color
	probe.remove()
	const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently: true})
	ctx.fillStyle = color
	ctx.fillRect(0, 0, 1, 1)
	const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
	return {r, g, b, a: Math.round(a/255*100)/100}
}

const themeStore = {
	read() {
		return Storage.json(STORAGE_KEYS.SETTINGS)
	},

	write(obj) {
		if (Object.keys(obj).length) Storage.set(STORAGE_KEYS.SETTINGS, JSON.stringify(obj))
		else Storage.remove(STORAGE_KEYS.SETTINGS)
	}
}

function themeRange(key, label, cssName, min, max, step, unit = '', defaultValue) {
	return new RangeSetting({
		key,
		label,
		min,
		max,
		step,
		unit,
		defaultValue,
		cssName,
		get() {
			const stored = themeStore.read()
			return key in stored ? stored[key] : defaultValue
		},
		set(value) {
			const stored = themeStore.read()
			stored[key] = value
			themeStore.write(stored)
			// размеры в CSS не бывают отрицательными: при снятых лимитах значение сохраняется, но применяется не ниже 0
			root.style.setProperty(cssName, Math.max(0, value) + unit)
		},
		reset() {
			const stored = themeStore.read()
			delete stored[key]
			themeStore.write(stored)
			root.style.removeProperty(cssName)
		}
	})
}

function colorVar(key, label, cssVar) {
	return new ColorSetting({
		key,
		label,
		changed() {
			return key in themeStore.read()
		},
		rgba() {
			const stored = themeStore.read()[key]
			return stored ?? computedVarRgba(cssVar)
		},
		applyRgba(c) {
			const stored = themeStore.read()
			stored[key] = c
			themeStore.write(stored)
			root.style.setProperty(cssVar, `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`)
			syncActiveCustom()
		},
		reset() {
			const stored = themeStore.read()
			delete stored[key]
			themeStore.write(stored)
			root.style.removeProperty(cssVar)
			syncActiveCustom()
		}
	})
}

const THEME_VARS = {
	bg: '--bg-color', container: '--container-color', element: '--element-color',
	elementHover: '--element-hover-color', border: '--border-color', text: '--text-color',
	muted: '--text-muted-color', accent: '--accent-color', button: '--button-accent-color',
	correct: '--correct-color', wrong: '--wrong-color', unsure: '--unsure-color'
}
const COLOR_KEYS = ['accent', 'bgColor', 'containerColor', 'modalColor', 'textColor', 'mutedColor',
	'elementColor', 'elementHoverColor', 'borderColor', 'buttonColor', 'buttonTextColor',
	'correctColor', 'wrongColor', 'unsureColor']

const themeStyle = document.createElement('style')
themeStyle.textContent = Storage.get(STORAGE_KEYS.THEME_CSS) || ''
document.head.appendChild(themeStyle)

function themeCss({type, colors}) {
	const vars = Object.entries(THEME_VARS).map(([k, v]) => `${v}: ${colors[k]};`)
	vars.push(`--modal-color: ${colors.container};`, `color-scheme: ${type};`)
	if (type === 'light') vars.push('--state-mix: 30%;', '--state-text: var(--text-color);')
	return `:root { ${vars.join(' ')} }`
}

function clearTheme() {
	const stored = themeStore.read()
	delete stored.theme
	themeStore.write(stored)
	Storage.remove(STORAGE_KEYS.THEME_CSS)
	themeStyle.textContent = ''
}

async function applyTheme(id) {
	if (!id) {
		clearTheme()
		return refresh()
	}
	const res = await fetch(`/shared/themes/${id}.json`)
	if (!res.ok) return
	const css = themeCss(await res.json())

	COLOR_KEYS.forEach(k => allSettings().find(s => s.key === k)?.clear())
	const stored = themeStore.read()
	stored.theme = id
	themeStore.write(stored)
	Storage.set(STORAGE_KEYS.THEME_CSS, css)
	themeStyle.textContent = css
	refresh()
}

const themeSetting = new Setting({
	key: 'theme',
	label: 'Пресет',
	type: 'select',
	get: () => themeStore.read().theme || '',
	set: applyTheme,
	reset: clearTheme,
	changed: () => 'theme' in themeStore.read()
})

const accentSetting = colorVar('accent', 'Акцентный цвет', '--accent-color')

const fontSetting = new Setting({
	key: 'font',
	label: 'Шрифт текста',
	defaultValue: '',
	get: () => themeStore.read().font || '',
	set: v => {
		const stored = themeStore.read()
		const id = FontPicker.apply(v)
		if (id) stored.font = id
		else delete stored.font
		themeStore.write(stored)
	},
	reset: () => {
		FontPicker.apply('')
		const stored = themeStore.read()
		delete stored.font
		themeStore.write(stored)
	},
	changed: () => 'font' in themeStore.read(),
	options: FontPicker.OPTIONS
})
FontPicker.apply(themeStore.read().font || '')

const ANIMATIONS = [
	{key: 'buttons', label: 'Плавная подсветка кнопок', enabled: true},
	{key: 'gear', label: 'Задержка при открытии настроек', enabled: false},
	{key: 'arrow', label: 'Поворот стрелок настроек', enabled: true},
	{key: 'sections', label: 'Раскрытие разделов настроек', enabled: true},
	{key: 'timer', label: 'Полоска до следующего вопроса', enabled: true},
	{key: 'progress', label: 'Плавный прогресс теста', enabled: true},
	{key: 'rgb', label: 'RGB рамка кнопок', enabled: false},
	{key: 'glow', label: 'RGB Свечение карточки', enabled: false},
	{key: 'titles', label: 'RGB заголовки', enabled: false},
	{key: 'rainbow', label: 'RGB кнопки', enabled: false},
	{key: 'bg', label: 'RGB переливающийся фон', enabled: false},
	{key: 'appear', label: 'Появление страницы', enabled: false},
	{key: 'answers', label: 'Анимации ответов', enabled: false},
	{key: 'lift', label: 'Кнопки приподнимаются', enabled: false},
	{key: 'bars', label: 'RGB полоски прогресса', enabled: false},
	{key: 'question', label: 'Проявление вопроса', enabled: false},
	{key: 'flip', label: 'Переворот ответов', enabled: false},
	{key: 'confetti', label: 'Конфетти за правильный ответ', enabled: false},
	{key: 'ripple', label: 'Волна от нажатия', enabled: false},
	{key: 'dialog', label: 'Выезд окна настроек', enabled: false},
	{key: 'pulse', label: 'Пульс таймера в последнюю минуту', enabled: false},
	{key: 'snow', label: 'Снегопад', enabled: false}
]

const animDefault = key => ANIMATIONS.find(a => a.key === key).enabled

function animEnabled(key) {
	const saved = Storage.get(STORAGE_KEYS.ANIM_PREFIX + key)
	return saved ? saved === 'on' : animDefault(key)
}

function setAnim(key, on) {
	if (on === animDefault(key)) Storage.remove(STORAGE_KEYS.ANIM_PREFIX + key)
	else Storage.set(STORAGE_KEYS.ANIM_PREFIX + key, on ? 'on' : 'off')
	root.classList.toggle('anim-' + key, on)
	root.classList.toggle('no-anim-' + key, !on)
}

// снег настраивается в разделе «Прочее», общие переключатели анимаций его не трогают
const UI_ANIMATIONS = ANIMATIONS.filter(a => a.key !== 'snow')

const resetAnimations = () => UI_ANIMATIONS.forEach(a => setAnim(a.key, animDefault(a.key)))

if (Storage.get(STORAGE_KEYS.NO_ANIM) === 'true') ANIMATIONS.forEach(a => setAnim(a.key, false))
Storage.remove(STORAGE_KEYS.NO_ANIM)
ANIMATIONS.forEach(a => setAnim(a.key, animEnabled(a.key)))

document.addEventListener('pointerdown', e => {
	if (!root.classList.contains('anim-ripple')) return
	const target = e.target.closest('button, label.clickable, .row.clickable')
	if (!target) return
	const dot = document.createElement('span')
	dot.className = 'ripple'
	dot.style.left = e.clientX + 'px'
	dot.style.top = e.clientY + 'px'
	;(target.closest('dialog') || document.body).appendChild(dot)
	dot.animate([{scale: 0, opacity: 0.5}, {scale: 12, opacity: 0}], {duration: 500, easing: 'ease-out'})
		.onfinish = () => dot.remove()
})

document.head.appendChild(Object.assign(document.createElement('script'), {src: '/shared/js/snow.js', type: 'module'}))

const animationSettings = [
	new CheckboxSetting({
		key: 'animAll',
		label: 'Все анимации',
		get: () => UI_ANIMATIONS.every(a => animEnabled(a.key)),
		set: v => UI_ANIMATIONS.forEach(a => setAnim(a.key, v))
	}),
	...ANIMATIONS.map(a => new CheckboxSetting({
		key: STORAGE_KEYS.ANIM_PREFIX + a.key,
		label: a.label,
		get: () => animEnabled(a.key),
		set: v => setAnim(a.key, v),
		reset: () => setAnim(a.key, animDefault(a.key))
	}))
]

const snowToggle = animationSettings.find(s => s.key === STORAGE_KEYS.ANIM_PREFIX + 'snow')

const applyOnReleaseSetting = new CheckboxSetting({
	key: 'applyOnRelease',
	label: 'Применять ползунки только при отпускании',
	defaultValue: false,
	get: () => localStorage.getItem('applyOnRelease') === 'on',
	set: v => localStorage.setItem('applyOnRelease', v ? 'on' : 'off'),
	reset: () => localStorage.removeItem('applyOnRelease')
})

const CONFIG = [
	new Group('Цвета', [
		themeSetting,
		accentSetting,
		colorVar('bgColor', 'Фон страницы', '--bg-color'),
		colorVar('containerColor', 'Карточка', '--container-color'),
		colorVar('modalColor', 'Модалка', '--modal-color'),
		colorVar('textColor', 'Текст', '--text-color'),
		colorVar('mutedColor', 'Приглушённый текст', '--text-muted-color'),
		colorVar('elementColor', 'Ответы и вторичные кнопки', '--element-color'),
		colorVar('elementHoverColor', 'Они же при наведении', '--element-hover-color'),
		colorVar('borderColor', 'Рамки', '--border-color'),
		colorVar('buttonColor', 'Основные кнопки', '--button-accent-color'),
		colorVar('buttonTextColor', 'Текст основных кнопок', '--button-text-color'),
		colorVar('correctColor', 'Правильно', '--correct-color'),
		colorVar('wrongColor', 'Неправильно', '--wrong-color'),
		colorVar('unsureColor', 'Одинаковые правильные ответы', '--unsure-color')
	]),

	new Group('Размеры', [
		fontSetting,
		applyOnReleaseSetting,
		themeRange('fontSize', 'Размер шрифта', '--base-font-size', 0.8, 1.5, 0.05, 'em', 1),
		themeRange('h1', 'Размер заголовка h1', '--h1-size', 1.2, 3, 0.1, 'em', 1.8),
		themeRange('h2', 'Размер заголовка h2', '--h2-size', 1, 2.5, 0.1, 'em', 1.3),
		themeRange('lineHeight', 'Межстрочный интервал', '--line-height', 1, 2, 0.1, '', 1.2),
		themeRange('cardWidth', 'Ширина карточки', '--card-width', 400, 1000, 50, 'px', 600),
		themeRange('radius', 'Скругление углов', '--radius', 0, 20, 1, 'px', 2),
		themeRange('modalWidth', 'Ширина модальных окон', '--modal-width', 20, 100, 5, '%', 40)
	]),

	new Group('Анимации', animationSettings.filter(s => s !== snowToggle), {reset: resetAnimations}),

	new Group('Прочее', [
		themeRange('delay', 'Пауза перед следующим вопросом', '--answer-delay', 0.5, 10, 0.5, 's', 3),
		new CheckboxSetting({
			key: 'testHint',
			label: 'Подсказка перед тестом',
			defaultValue: true,
			get: () => localStorage.getItem('testHint') !== 'off',
			set: v => localStorage.setItem('testHint', v ? 'on' : 'off'),
			reset: () => localStorage.removeItem('testHint')
		}),
		new CheckboxSetting({
			key: 'confirmAnswer',
			label: 'Подтверждать ответ кнопкой',
			defaultValue: false,
			get: () => localStorage.getItem('confirmAnswer') === 'on',
			set: v => localStorage.setItem('confirmAnswer', v ? 'on' : 'off'),
			reset: () => localStorage.removeItem('confirmAnswer')
		}),
		snowToggle
	])
]

function snowSetting([key, label, defaultValue, min, max, step, unit]) {
	const opts = {
		key: 'snow.' + key,
		label,
		defaultValue,
		get: () => snowCfg[key],
		set: v => setSnow(key, typeof defaultValue === 'number' ? +v : v),
		reset: () => setSnow(key, SNOW_DEFAULTS[key])
	}
	if (key === 'color') {
		return new ColorSetting({
			...opts,
			changed: () => snowCfg.color !== SNOW_DEFAULTS.color,
			rgba: () => snowCfg.color,
			applyRgba: c => setSnow(key, c)
		})
	}
	if (typeof defaultValue === 'boolean') return new CheckboxSetting(opts)
	if (typeof defaultValue === 'number') return new RangeSetting({...opts, min, max, step, unit})
}

const snowGroups = SNOW_GROUPS.map(([title, fields]) => new Group(title, fields.map(snowSetting)))
const snowSettings = snowGroups.flatMap(g => g.settings)
let snowSection = null

// строки и заголовки групп снега, чтобы прятать параметры, которые сейчас не действуют
let snowUi = []

function updateSnowVisibility() {
	for (const {title, rows} of snowUi) {
		let any = false
		for (const row of rows) {
			const show = snowVisible(row.dataset.snowKey)
			row.style.display = show ? '' : 'none'
			any = any || show
		}
		title.style.display = any ? '' : 'none'
	}
}

function buildSnowSection() {
	const det = document.createElement('details')
	det.className = 'st-sec'
	det.innerHTML = '<summary>Настройки снега</summary>'
	snowUi = []
	snowGroups.forEach(group => {
		const title = document.createElement('p')
		title.className = 'muted-color'
		title.textContent = group.title
		const rows = group.settings.map(s => {
			const row = buildField(s)
			row.dataset.snowKey = s.key.slice('snow.'.length)
			return row
		})
		snowUi.push({title, rows})
		det.append(title, ...rows)
	})
	updateSnowVisibility()
	const btn = document.createElement('button')
	btn.type = 'button'
	btn.className = 'st-small secondary'
	btn.textContent = 'Сбросить настройки снега'
	btn.addEventListener('click', () => {
		snowSettings.forEach(s => s.clear())
		refresh()
	})
	det.appendChild(btn)
	animateSection(det)
	return det
}

function allSettings() {
	return [...CONFIG.flatMap(g => g.settings), ...snowSettings]
}

function injectStyle() {
	document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/shared/css/animations.css">')
	if (document.querySelector('link[data-st-styles]')) return
	const link = document.createElement('link')
	link.rel = 'stylesheet'
	link.href = '/shared/css/settings.css'
	link.dataset.stStyles = ''
	document.head.appendChild(link)
}

function channelGradient(mode, name, cur) {
	if (name === 'a') {
		const solid = mode === 'rgb'
			? `rgb(${cur.r}, ${cur.g}, ${cur.b})`
			: `hsl(${cur.h} ${cur.s}% ${cur.l}%)`
		return `linear-gradient(to right, transparent, ${solid})`
	}

	if (mode === 'rgb') {
		const from = {...cur, [name]: 0}
		const to = {...cur, [name]: 255}
		return `linear-gradient(to right, rgb(${from.r}, ${from.g}, ${from.b}), rgb(${to.r}, ${to.g}, ${to.b}))`
	}

	if (name === 'h') {
		const stops = [0, 60, 120, 180, 240, 300, 360].map(h => `hsl(${h} 100% 50%)`)
		return `linear-gradient(to right, ${stops.join(', ')})`
	}

	if (name === 's') {
		return `linear-gradient(to right, hsl(${cur.h} 0% ${cur.l}%), hsl(${cur.h} 100% ${cur.l}%))`
	}

	return `linear-gradient(to right, hsl(${cur.h} ${cur.s}% 0%), hsl(${cur.h} ${cur.s}% 50%), hsl(${cur.h} ${cur.s}% 100%))`
}

const controls = []

// Лимиты слайдеров: по умолчанию включены. Выключенные лимиты позволяют вписать любое число.
const LIMITS_KEY = 'settingsUnlimited'
const limitsUnlocked = () => localStorage.getItem(LIMITS_KEY) === 'on'
let limitsBtn = null
let limitsDialog = null

const LIMITS_TEXT = {
	unlock: {
		title: 'Снять лимиты?',
		body: 'Мы не ручаемся за лаги, баги, сбои теста, неверные значения и поломку интерфейса. Значения вне допустимых пределов могут работать непредсказуемо.',
		button: 'Снять лимиты'
	},
	lock: {
		title: 'Вернуть лимиты?',
		body: 'Значения, которые вышли за допустимые пределы, будут сброшены к стандартным. Значения в пределах останутся без изменений.',
		button: 'Вернуть лимиты'
	}
}

let limitsMode = 'unlock'

// Сбрасывает только слайдеры, значения которых вне допустимых пределов
function restoreLimits() {
	allSettings().filter(s => s.type === 'range').forEach(s => {
		const v = Number(s.read())
		const min = Number(s.attrs.min)
		const max = Number(s.attrs.max)
		if (!Number.isFinite(v) || v < min || v > max) s.clear()
	})
	localStorage.setItem(LIMITS_KEY, 'off')
}

function openLimitsConfirm(mode) {
	limitsMode = mode
	if (!limitsDialog) {
		limitsDialog = document.createElement('dialog')
		limitsDialog.className = 'st-dialog'
		limitsDialog.innerHTML = `
			<div class="st-head">
				<h2 class="wrong-color" data-title></h2>
			</div>
			<p data-body></p>
			<label class="st-check"><input type="checkbox" data-understand> Я понимаю, на что подписываюсь</label>
			<div class="st-foot">
				<button type="button" class="st-small secondary" data-cancel>Отмена</button>
				<button type="button" class="st-small danger" data-confirm disabled></button>
			</div>`
		const box = limitsDialog.querySelector('[data-understand]')
		const ok = limitsDialog.querySelector('[data-confirm]')
		box.addEventListener('change', () => { ok.disabled = !box.checked })
		limitsDialog.querySelector('[data-cancel]').addEventListener('click', () => limitsDialog.close())
		ok.addEventListener('click', () => {
			if (!box.checked) return
			if (limitsMode === 'unlock') localStorage.setItem(LIMITS_KEY, 'on')
			else restoreLimits()
			limitsDialog.close()
			refresh()
		})
		limitsDialog.addEventListener('close', () => {
			box.checked = false
			ok.disabled = true
		})
		document.body.append(limitsDialog)
	}

	const text = LIMITS_TEXT[mode]
	limitsDialog.querySelector('[data-title]').textContent = text.title
	limitsDialog.querySelector('[data-body]').textContent = text.body
	limitsDialog.querySelector('[data-confirm]').textContent = text.button
	limitsDialog.showModal()
}

// Строка в «Прочее»: снять лимиты (с подтверждением) или вернуть их
function buildLimitsRow() {
	const row = document.createElement('div')
	row.className = 'st-row'
	limitsBtn = document.createElement('button')
	limitsBtn.type = 'button'
	limitsBtn.className = 'st-small danger'
	limitsBtn.addEventListener('click', () => openLimitsConfirm(limitsUnlocked() ? 'lock' : 'unlock'))
	row.append(limitsBtn)
	return row
}

function buildColorField(setting) {
	const wrap = document.createElement('div')
	wrap.className = 'st-row st-color'
	wrap.innerHTML = `
		<div class="st-color-line">
			<input type="color" data-picker title="Выбрать цвет">
			<span class="st-color-name">${setting.label}</span>
			<input type="text" class="st-hex" data-hex spellcheck="false">
			<button type="button" class="st-small secondary st-icon-btn" data-reset title="Сбросить">↺</button>
			<button type="button" class="st-small secondary st-toggle" data-toggle title="Слайдеры"><span class="st-arrow"></span></button>
		</div>
		<div class="st-color-details" data-details hidden>
			<input type="text" class="st-hex st-fmt" data-fmt spellcheck="false">
			<div class="st-modes">
				<button type="button" class="st-small secondary" data-mode="rgb">RGB</button>
				<button type="button" class="st-small secondary" data-mode="hsl">HSL</button>
			</div>
			<div data-channels></div>
		</div>
	`

	const picker = wrap.querySelector('[data-picker]')
	const hexInput = wrap.querySelector('[data-hex]')
	const fmtInput = wrap.querySelector('[data-fmt]')
	const resetBtn = wrap.querySelector('[data-reset]')
	const toggleBtn = wrap.querySelector('[data-toggle]')
	const details = wrap.querySelector('[data-details]')
	const channelsBox = wrap.querySelector('[data-channels]')
	const modeBtns = wrap.querySelectorAll('[data-mode]')

	function syncChannels() {
		if (document.activeElement !== hexInput) hexInput.value = setting.text('hex')
		if (document.activeElement !== picker) picker.value = setting.read()

		if (!setting.expanded) return

		if (document.activeElement !== fmtInput) fmtInput.value = setting.text(setting.mode)

		const cur = setting.channelValues(setting.mode)

		channelsBox.querySelectorAll('.st-channel').forEach(row => {
			const name = row.dataset.name
			const input = row.querySelector('input')
			const out = row.querySelector('output')

			if (document.activeElement !== input) input.value = cur[name]
			out.textContent = name === 'a' ? (+cur.a).toFixed(2) : cur[name]
			input.style.background = channelGradient(setting.mode, name, cur)
		})
	}

	function renderChannels() {
		modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === setting.mode))
		channelsBox.innerHTML = ''

		setting.channels()[setting.mode].forEach(ch => {
			const row = document.createElement('label')
			row.className = 'st-channel'
			row.dataset.name = ch.name
			row.innerHTML = `<span>${ch.label}</span><input type="range" min="${ch.min}" max="${ch.max}" step="${ch.step}"><output></output>`
			row.querySelector('input').addEventListener('input', e => {
				setting.setChannel(setting.mode, ch.name, e.target.value)
				refresh()
			})
			channelsBox.appendChild(row)
		})

		syncChannels()
	}

	function setExpanded(value) {
		const animate = setting.expanded !== value && root.classList.contains('anim-sections')   
		setting.expanded = value
		toggleBtn.classList.toggle('active', value)
		details.getAnimations().forEach(a => a.cancel())  

		if (value) {
			details.hidden = false
			renderChannels()
		} else {
			syncChannels()
		}

		if (!animate) {
			details.hidden = !value
			return
		}

		const closed = {height: '0px', opacity: 0, overflow: 'hidden'}
		const opened = {height: details.scrollHeight + 'px', opacity: 1, overflow: 'hidden'}
		const animation = details.animate(value ? [closed, opened] : [opened, closed], {duration: 300, easing: 'ease-in-out'})
		if (!value) animation.onfinish = () => details.hidden = true   
	}
	toggleBtn.addEventListener('click', () => setExpanded(!setting.expanded))  

	wrap.querySelector('.st-color-line').addEventListener('click', e => {
		if (e.target.closest('input, button')) return  
		setExpanded(!setting.expanded)
	})
	modeBtns.forEach(b => b.addEventListener('click', () => {
		setting.mode = b.dataset.mode
		renderChannels()
	}))

	picker.addEventListener('input', () => {
		setting.write(picker.value)
		refresh()
	})

	hexInput.addEventListener('input', () => {
		const c = setting.parseText(hexInput.value, 'hex')
		if (!c) return
		setting.writeRgba(c)
		refresh()
	})

	fmtInput.addEventListener('input', () => {
		const c = setting.parseText(fmtInput.value, setting.mode)
		if (!c) return
		setting.writeRgba(c)
		refresh()
	})

	resetBtn.addEventListener('click', () => {
		setting.clear()
		refresh()
	})

	controls.push({setting, input: picker, output: null, resetBtn, sync: syncChannels})
	setExpanded(false)
	return wrap
}

function buildField(setting) {
	if (setting instanceof ColorSetting) return buildColorField(setting)

	const row = document.createElement('div')
	row.className = 'st-row'

	let input
	let output = null
	let resetBtn = null
	let numInput = null
	let unitEl = null

	if (setting.type === 'checkbox') {
		row.classList.add('inline')
		const lbl = document.createElement('label')
		input = document.createElement('input')
		input.type = 'checkbox'
		lbl.append(input, setting.label)
		row.appendChild(lbl)
	} else if (setting.options) {
		input = document.createElement('select')
		setting.options.forEach(o => input.add(new Option(o.label, o.id)))
		row.append(setting.label, input)
	} else if (setting.type === 'select') {
		input = document.createElement('select')
		input.add(new Option('По умолчанию', ''))
		fetch('/shared/themes/index.json')
			.then(res => res.json())
			.then(list => {
				;['Тёмные', 'Светлые', 'Контрастные'].forEach(title => {
					const group = document.createElement('optgroup')
					group.label = title
					list.filter(t => t.group === title).forEach(t => group.append(new Option(t.name, t.id)))
					input.append(group)
				})
				refresh()
			})
			.catch(err => console.error('Темы не загрузились:', err))
		row.append(setting.label, input)
	} else {
		const head = document.createElement('div')
		head.className = 'st-label'
		head.innerHTML = `<span>${setting.label}</span><output></output><button type="button" class="st-small secondary">Сбросить</button>`
		output = head.querySelector('output')
		resetBtn = head.querySelector('button')

		input = document.createElement('input')
		input.type = setting.type
		Object.entries(setting.attrs).forEach(([k, v]) => {
			if (v !== undefined) input.setAttribute(k, v)
		})

		row.append(head, input)
		resetBtn.addEventListener('click', () => {
			setting.clear()
			refresh()
		})

		if (setting.type === 'range') {
			numInput = document.createElement('input')
			numInput.type = 'number'
			numInput.className = 'st-num'
			numInput.step = setting.attrs.step ?? 'any'
			numInput.hidden = true
			numInput.addEventListener('input', () => {
				if (numInput.value === '') return
				setting.write(Number(numInput.value))
				refresh()
			})

			unitEl = document.createElement('span')
			unitEl.className = 'st-unit muted-color'
			unitEl.textContent = setting.unit
			unitEl.hidden = true

			head.insertBefore(numInput, resetBtn)
			head.insertBefore(unitEl, resetBtn)
		}
	}

	// Ползунки: по умолчанию значение применяется сразу, при включённой настройке — только после отпускания
	const deferred = () => setting.type === 'range' && localStorage.getItem('applyOnRelease') === 'on'
	input.addEventListener('input', () => {
		if (deferred()) {
			if (output) output.textContent = input.value + setting.unit
			return
		}
		setting.write(setting.type === 'checkbox' ? input.checked : input.value)
		refresh()
	})
	input.addEventListener('change', () => {
		if (!deferred()) return
		setting.write(input.value)
		refresh()
	})

	controls.push({setting, input, output, resetBtn, numInput, unitEl})
	return row
}

function refresh() {
	if (limitsBtn) {
		const unlocked = limitsUnlocked()
		limitsBtn.textContent = unlocked ? 'Вернуть лимиты' : 'Снять лимиты'
	}
	if (snowSection) snowSection.style.display = animEnabled('snow') || document.body.hasAttribute('data-sandbox') ? '' : 'none'
	updateSnowVisibility()

	if (themePanelSync) themePanelSync()
	controls.forEach(c => {
		const {setting, input, output, resetBtn, numInput, unitEl, sync} = c
		const value = setting.read()
		const unlocked = limitsUnlocked() && !!numInput

		if (setting.type === 'checkbox') input.checked = !!value
		else if (!(setting instanceof ColorSetting)) input.value = value

		if (output) {
			if (setting.type === 'range') output.textContent = value + setting.unit
			else output.textContent = ''
			output.hidden = unlocked
		}

		if (numInput) {
			numInput.hidden = !unlocked
			unitEl.hidden = !unlocked
			if (document.activeElement !== numInput) numInput.value = value
		}

		if (resetBtn) resetBtn.disabled = !setting.isChanged()
		if (sync) sync()
	})
}

function animateSection(det) {
	const summary = det.querySelector('summary')
	let animation = null

	summary.addEventListener('click', e => {
		if (!root.classList.contains('anim-sections')) return
		e.preventDefault()

		const opening = !det.open || det.classList.contains('closing')
		const from = det.offsetHeight
		animation?.cancel()

		det.open = false
		const closed = det.offsetHeight
		det.open = true
		const opened = det.offsetHeight
		det.classList.toggle('closing', !opening)

		animation = det.animate(
			{height: [from + 'px', (opening ? opened : closed) + 'px'], boxSizing: ['border-box', 'border-box'], overflow: ['hidden', 'hidden']},
			{duration: 300, easing: 'ease-in-out'}
		)
		animation.onfinish = () => {
			det.open = opening
			det.classList.remove('closing')
		}
	})
}

// ---------- Экспорт и импорт ----------
// Тема: только цвета (и сброс пресета). Настройки: всё остальное, что отличается от значений по умолчанию.

function downloadJson(obj, name) {
	const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], {type: 'application/json'}))
	const a = document.createElement('a')
	a.href = url
	a.download = name
	document.body.appendChild(a)
	a.click()
	a.remove()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function readJsonFile(file) {
	try {
		return JSON.parse(await file.text())
	} catch (e) {
		alert('Файл не удалось прочитать: это не JSON.')
		return null
	}
}

const isRgba = c => !!c && typeof c === 'object'
	&& ['r', 'g', 'b'].every(k => Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= 255)
	&& Number.isFinite(c.a) && c.a >= 0 && c.a <= 1

// ---------- Темы: пресеты и пользовательские ----------
// Режим и активная тема хранятся в settings_v2 (mode, theme, custom).
// Пользовательские темы хранятся отдельно, в customThemes_v1: { id: { name, colors } }.
// Цвета в файлах и пользовательских темах — короткие ключи и hex, как в пресетах сайта.

const CUSTOM_KEY = 'customThemes_v1'
const HEX_RE = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i

const THEME_KEYS = {
	bg: 'bgColor', container: 'containerColor', element: 'elementColor', elementHover: 'elementHoverColor',
	border: 'borderColor', text: 'textColor', muted: 'mutedColor', accent: 'accent', button: 'buttonColor',
	correct: 'correctColor', wrong: 'wrongColor', unsure: 'unsureColor'
}

const customStore = {
	read: () => Storage.json(CUSTOM_KEY, {}),
	write: obj => Storage.set(CUSTOM_KEY, JSON.stringify(obj))
}

let applyingTheme = false
let presetList = null
let themePanelRender = null
let themePanelSync = null

async function loadPresetList() {
	if (!presetList) presetList = await fetch('/shared/themes/index.json').then(r => r.json()).catch(() => [])
	return presetList
}

const presetName = id => presetList?.find(t => t.id === id)?.name ?? id ?? 'Моя тема'

function currentColorsHex() {
	const out = {}
	for (const [short, key] of Object.entries(THEME_KEYS)) {
		const c = allSettings().find(s => s.key === key).rgba()
		out[short] = c.a < 1 ? rgbaToHex(c) : rgbToHex(c)
	}
	return out
}

function themeType(colors) {
	const {r, g, b} = hexToRgb(colors.bg.slice(0, 7))
	return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5 ? 'dark' : 'light'
}

function applyColorsHex(colors) {
	COLOR_KEYS.forEach(k => allSettings().find(s => s.key === k)?.clear())
	for (const [short, hex] of Object.entries(colors)) {
		const key = THEME_KEYS[short]
		if (!key) continue
		const a = hex.length === 9 ? Math.round(parseInt(hex.slice(7), 16) / 255 * 100) / 100 : 1
		allSettings().find(s => s.key === key).writeRgba({...hexToRgb(hex.slice(0, 7)), a})
	}
}

// Любое изменение цвета в режиме пользовательской темы сохраняется в неё.
function syncActiveCustom() {
	if (applyingTheme) return
	const st = themeStore.read()
	if (st.mode !== 'custom') return
	const all = customStore.read()
	if (!all[st.custom]) return
	all[st.custom].colors = currentColorsHex()
	customStore.write(all)
}

function createCustom(name, colors) {
	const all = customStore.read()
	let n = name
	for (let i = 2; Object.values(all).some(t => t.name === n); i++) n = `${name} (${i})`
	const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
	all[id] = {name: n, colors}
	customStore.write(all)
	return id
}

function applyPreset(id) {
	const st = themeStore.read()
	st.mode = 'preset'
	delete st.custom
	themeStore.write(st)
	applyTheme(id || '')
}

function applyCustom(id) {
	const t = customStore.read()[id]
	if (!t) return false
	applyingTheme = true
	try {
		applyTheme('')
		applyColorsHex(t.colors)
	} finally {
		applyingTheme = false
	}
	const st = themeStore.read()
	st.mode = 'custom'
	st.custom = id
	delete st.theme
	themeStore.write(st)
	refresh()
	return true
}

function initThemeMode() {
	const st = themeStore.read()
	if (st.mode === 'custom' && st.custom && customStore.read()[st.custom]) applyCustom(st.custom)
}

// Файл темы: {name, type, colors: {bg: "#rrggbb", ...}}
function parseThemeFile(data) {
	if (!data || typeof data !== 'object' || !data.colors || typeof data.colors !== 'object') {
		return 'Это не файл темы: нет поля colors.'
	}
	const extra = Object.keys(data.colors).filter(k => !(k in THEME_KEYS))
	if (extra.length) return `Неизвестные цвета в файле: ${extra.join(', ')}.`
	const colors = {}
	for (const short of Object.keys(THEME_KEYS)) {
		const hex = data.colors[short]
		if (typeof hex !== 'string' || !HEX_RE.test(hex)) return `Нет цвета «${short}» или он записан неверно.`
		colors[short] = hex.toLowerCase()
	}
	const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'Импортированная тема'
	return {name, colors}
}

function exportCurrentTheme() {
	const st = themeStore.read()
	const custom = st.mode === 'custom' ? customStore.read()[st.custom] : null
	const name = custom ? custom.name : presetName(st.theme)
	const colors = currentColorsHex()
	downloadJson({name, type: themeType(colors), colors}, `${name.replace(/[\\/:*?"<>|]+/g, '_')}.json`)
}

function openImportDialog(theme) {
	const all = customStore.read()
	const ids = Object.keys(all)
	const dialog = document.createElement('dialog')
	dialog.className = 'st-dialog'

	const title = document.createElement('h2')
	title.className = 'accent-color'
	title.textContent = 'Импорт темы'
	const info = document.createElement('p')
	info.textContent = `Тема «${theme.name}». Куда её сохранить?`

	const group = 'import-target-' + Date.now()
	const radioLabel = (value, text, checked, disabled) => {
		const label = document.createElement('label')
		const input = document.createElement('input')
		input.type = 'radio'
		input.name = group
		input.value = value
		input.checked = checked
		input.disabled = disabled
		label.append(input, ' ' + text)
		return {label, input}
	}
	const newRadio = radioLabel('new', 'Создать новую пользовательскую тему', true, false)
	const replaceRadio = radioLabel('replace', 'Заменить существующую (название и цвета будут перезаписаны)', false, !ids.length)

	const nameInput = document.createElement('input')
	nameInput.type = 'text'
	nameInput.maxLength = 40
	nameInput.value = theme.name

	const replaceSelect = document.createElement('select')
	for (const id of ids) replaceSelect.add(new Option(all[id].name, id))
	replaceSelect.disabled = !ids.length

	const foot = document.createElement('div')
	foot.className = 'st-foot'
	const cancel = document.createElement('button')
	cancel.type = 'button'
	cancel.className = 'st-small secondary'
	cancel.textContent = 'Отмена'
	const ok = document.createElement('button')
	ok.type = 'button'
	ok.className = 'st-small'
	ok.textContent = 'Импортировать'
	foot.append(cancel, ok)

	dialog.append(title, info, newRadio.label, nameInput, replaceRadio.label, replaceSelect, foot)
	document.body.appendChild(dialog)
	dialog.addEventListener('close', () => dialog.remove())
	cancel.addEventListener('click', () => dialog.close())
	ok.addEventListener('click', () => {
		let id
		if (replaceRadio.input.checked && ids.length) {
			id = replaceSelect.value
			const updated = customStore.read()
			updated[id] = {name: theme.name, colors: theme.colors}
			customStore.write(updated)
		} else {
			id = createCustom(nameInput.value.trim() || theme.name, theme.colors)
		}
		applyCustom(id)
		dialog.close()
	})
	dialog.showModal()
}

async function exportThemeFromPanel() {
	await loadPresetList()
	exportCurrentTheme()
}

function smallButton(label, onClick) {
	const btn = document.createElement('button')
	btn.type = 'button'
	btn.className = 'st-small secondary'
	btn.textContent = label
	btn.addEventListener('click', onClick)
	return btn
}

// Панель «Тема» в разделе «Цвета»: режим, выбор темы, имя, действия
function buildThemePanel() {
	const wrap = document.createElement('div')
	wrap.style.cssText = 'display:flex;flex-direction:column;gap:0.5em'

	const caption = document.createElement('p')
	caption.className = 'muted-color'
	caption.textContent = 'Тема'

	const modes = document.createElement('div')
	modes.style.cssText = 'display:flex;gap:0.4em'
	const btnPresets = smallButton('Пресеты', async () => {
		await loadPresetList()
		const st = themeStore.read()
		if (st.mode !== 'custom') return
		applyPreset(st.theme || presetList[0]?.id)
		render()
	})
	const btnCustom = smallButton('Пользовательские', () => {
		const st = themeStore.read()
		if (st.mode === 'custom') return
		const all = customStore.read()
		const id = all[st.custom] ? st.custom : Object.keys(all)[0] ?? createCustom('Моя тема', currentColorsHex())
		applyCustom(id)
		render()
	})
	modes.append(btnPresets, btnCustom)

	const select = document.createElement('select')
	const nameInput = document.createElement('input')
	nameInput.type = 'text'
	nameInput.maxLength = 40
	nameInput.placeholder = 'Название темы'

	const actions = document.createElement('div')
	actions.style.cssText = 'display:flex;gap:0.4em;flex-wrap:wrap'

	const picker = makeFilePicker(async file => {
		const data = await readJsonFile(file)
		if (!data) return
		const parsed = parseThemeFile(data)
		if (typeof parsed === 'string') return alert(parsed)
		openImportDialog(parsed)
	})

	select.addEventListener('change', async () => {
		if (themeStore.read().mode === 'custom') applyCustom(select.value)
		else applyPreset(select.value)
		render()
	})

	nameInput.addEventListener('input', () => {
		const st = themeStore.read()
		const all = customStore.read()
		if (!all[st.custom]) return
		all[st.custom].name = nameInput.value || 'Без названия'
		customStore.write(all)
		if (select.selectedOptions[0]) select.selectedOptions[0].textContent = all[st.custom].name
	})

	const render = async () => {
		await loadPresetList()
		const st = themeStore.read()
		const isCustom = st.mode === 'custom'
		btnPresets.style.opacity = isCustom ? 0.6 : 1
		btnCustom.style.opacity = isCustom ? 1 : 0.6
		select.replaceChildren()
		if (isCustom) {
			const all = customStore.read()
			for (const [id, t] of Object.entries(all)) select.add(new Option(t.name, id))
			select.value = st.custom ?? ''
			nameInput.hidden = false
			nameInput.value = all[st.custom]?.name ?? ''
		} else {
			for (const p of presetList) select.add(new Option(p.name, p.id))
			select.value = st.theme ?? ''
			nameInput.hidden = true
		}
		actions.replaceChildren()
		if (isCustom) {
			actions.append(
				smallButton('Новая', () => {
					applyCustom(createCustom('Новая тема', currentColorsHex()))
					render()
				}),
				smallButton('Удалить', () => {
					const st2 = themeStore.read()
					const all = customStore.read()
					const name = all[st2.custom]?.name ?? ''
					if (!confirm(`Удалить тему «${name}»?`)) return
					delete all[st2.custom]
					customStore.write(all)
					const left = Object.keys(all)
					applyCustom(left[0] ?? createCustom('Моя тема', currentColorsHex()))
					render()
				})
			)
		} else {
			actions.append(smallButton('Сделать пользовательской', () => {
				applyCustom(createCustom(presetName(st.theme), currentColorsHex()))
				render()
			}))
		}
		actions.append(
			smallButton('Экспорт темы', exportThemeFromPanel),
			smallButton('Импорт темы', () => picker.click())
		)
	}

	themePanelRender = render
	themePanelSync = () => {
		const st = themeStore.read()
		if (st.mode === 'custom' && select.value !== st.custom) select.value = st.custom ?? ''
		if (st.mode === 'custom' && document.activeElement !== nameInput) {
			nameInput.value = customStore.read()[st.custom]?.name ?? ''
		}
	}
	wrap.append(caption, modes, select, nameInput, actions, picker)
	render()
	return wrap
}

// Проверка значения под тип настройки. Возвращает true, если значение можно записать.
function validSettingValue(s, v) {
	if (s instanceof ColorSetting) return isRgba(v)
	if (s.type === 'checkbox') return typeof v === 'boolean'
	if (s.type === 'range') return Number.isFinite(v)
	if (s.options) return typeof v === 'string' && s.options.some(o => o.id === v)
	return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
}

function exportSettings() {
	const values = {}
	for (const s of allSettings()) {
		if (COLOR_KEYS.includes(s.key) || s.key === 'theme' || !s.isChanged()) continue
		values[s.key] = s instanceof ColorSetting ? s.rgba() : s.read()
	}
	downloadJson({format: 'attk-settings', version: 1, values}, 'attk-settings.json')
}

async function importSettings(file) {
	const data = await readJsonFile(file)
	if (!data) return
	if (data.format !== 'attk-settings' || data.version !== 1 || !data.values || typeof data.values !== 'object') {
		return alert('Это не файл настроек ATTK.')
	}
	const settings = allSettings().filter(s => !COLOR_KEYS.includes(s.key) && s.key !== 'theme')
	const known = new Map(settings.map(s => [s.key, s]))
	for (const [key, v] of Object.entries(data.values)) {
		if (!known.has(key)) continue
		if (!validSettingValue(known.get(key), v)) return alert(`Некорректное значение: ${key}`)
	}
	// Значения из файла заменяют текущие, остальные возвращаются к умолчанию.
	for (const s of settings) {
		if (!(s.key in data.values)) {
			s.clear()
			continue
		}
		const v = data.values[s.key]
		if (s instanceof ColorSetting) s.writeRgba(v)
		else s.write(v)
	}
	FontPicker.apply(themeStore.read().font || '')
	refresh()
}

function makeFilePicker(onFile) {
	const picker = document.createElement('input')
	picker.type = 'file'
	picker.accept = '.json,application/json'
	picker.hidden = true
	picker.addEventListener('change', () => {
		const file = picker.files[0]
		picker.value = ''
		if (file) onFile(file)
	})
	return picker
}

function buildButtonRow(actions) {
	const row = document.createElement('div')
	row.style.cssText = 'display:flex;gap:0.5em;margin:0.5em 0'
	for (const [label, fn] of actions) {
		const btn = document.createElement('button')
		btn.type = 'button'
		btn.className = 'st-small secondary'
		btn.textContent = label
		btn.style.flex = '1 1 0'
		btn.addEventListener('click', fn)
		row.appendChild(btn)
	}
	return row
}

function buildTransferSection() {
	const det = document.createElement('details')
	det.className = 'st-sec'
	det.innerHTML = '<summary>Экспорт и импорт настроек</summary>'
	const picker = makeFilePicker(importSettings)
	det.append(picker, buildButtonRow([
		['Экспорт настроек', () => exportSettings()],
		['Импорт настроек', () => picker.click()]
	]))
	animateSection(det)
	return det
}

initThemeMode()

function buildModal() {
	const dialog = document.createElement('dialog')
	dialog.className = 'st-dialog'
	dialog.innerHTML = `
		<div class="st-head">
			<h2 class="accent-color">Настройки</h2>
			<button type="button" class="st-small secondary" data-close>Закрыть</button>
		</div>
		<div class="st-body" data-body></div>
		<div class="st-preview">
			<p class="muted-color" style="font-size:0.85em;text-transform:uppercase">Пример</p>
			<h1 class="accent-color">Заголовок h1</h1>
			<h2 class="accent-color">Заголовок h2</h2>
			<p>Обычный текст страницы с <span class="accent-color">акцентом</span>.</p>
			<div class="st-chip neutral">Вариант ответа</div>
			<div class="st-chip ok">Правильный ответ</div>
			<div class="st-chip bad">Неправильный ответ</div>
			<div class="st-chip unsure">Несколько одинаковых правильных ответов</div>
			<button type="button">Кнопка</button>
		</div>
		<div class="st-foot" style="margin-top:1em">
			<button type="button" class="st-small secondary" data-reset-all>Сбросить все</button>
			<button type="button" class="st-small" data-close>Готово</button>
		</div>
	`

	const body = dialog.querySelector('[data-body]')

	CONFIG.forEach(group => {
		const det = document.createElement('details')
		det.className = 'st-sec'
		det.open = group.open
		det.innerHTML = `<summary>${group.title}</summary>`
		group.settings.forEach(s => {
			if (s.key === 'theme') det.appendChild(buildThemePanel())
			else det.appendChild(buildField(s))
			if (s.key === STORAGE_KEYS.ANIM_PREFIX + 'snow') det.appendChild(snowSection = buildSnowSection())
		})
		if (group.title === 'Прочее') det.appendChild(buildLimitsRow())
		if (group.reset) {
			const btn = document.createElement('button')
			btn.type = 'button'
			btn.className = 'st-small secondary'
			btn.textContent = 'Сбросить анимации'
			btn.addEventListener('click', () => {
				group.reset()
				refresh()
			})
			det.appendChild(btn)
		}
		animateSection(det)
		body.appendChild(det)
	})

	body.appendChild(buildTransferSection())

	dialog.querySelectorAll('[data-close]').forEach(b => {
		b.addEventListener('click', () => dialog.close())
	})
	dialog.querySelector('[data-reset-all]').addEventListener('click', resetAll)
	// dialog.addEventListener('click', e => {
	//	 if (e.target === dialog) dialog.close()
	// })

	document.body.appendChild(dialog)
	return dialog
}

function resetAll() {
	allSettings().forEach(s => s.clear())
	;[STORAGE_KEYS.SETTINGS, STORAGE_KEYS.FAST_MODE].forEach(k => Storage.remove(k))
	refresh()
}

function restoreTheme() {
	const stored = themeStore.read()

	Object.entries(stored).forEach(([k, v]) => {
		const s = allSettings().find(x => x.key === k)
		if (!s) return
		if (s.type === 'range') s.write(v)
		if (s.type === 'color' && typeof v === 'object') s.writeRgba(v)
	})
}

function init() {
	injectStyle()
	restoreTheme()
	document.querySelectorAll('main details').forEach(animateSection)

	const dialog = buildModal()
	refresh()

	document.querySelectorAll('[data-open-settings]').forEach(b => {
		b.classList.add('gear')
		b.setAttribute('aria-label', 'Настройки')
	})

	window.openSettings = () => {
		refresh()
		dialog.showModal()
	}

	document.addEventListener('click', e => {
		const btn = e.target.closest('[data-open-settings]')
		if (!btn) return

		e.preventDefault()
		const reduced = root.classList.contains('no-anim-gear') || matchMedia('(prefers-reduced-motion: reduce)').matches
		if (!reduced) {
			btn.querySelector('svg')?.animate(
				{transform: ['rotate(0deg)', 'rotate(180deg)']},
				{duration: 450, easing: 'cubic-bezier(.34,1.56,.64,1)'}
			)
		}

		setTimeout(() => {
			refresh()
			if (!dialog.open) dialog.showModal()
		}, reduced ? 0 : 280)
	})
}

init()
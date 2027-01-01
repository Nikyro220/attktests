// Окно настроек включает темы, шрифты, размеры, анимации, снег, горячие клавиши, экспорт и импорт.
// Открывается кнопкой на странице и сохраняет настройки в localStorage под ключами settings_v2 и связанными.
// Значения применяются сразу, а размеры, которые меняют верстку, применяются по отпусканию ползунка.
// Значения по умолчанию задаются в вызовах themeRange и sizeRange, boot.js повторяет их до загрузки модуля.

import { SNOW_GROUPS, SNOW_DEFAULTS, snowCfg, setSnow, snowVisible } from '/shared/js/snow-config.js'
import { FontPicker, wireApply } from '/shared/js/ui.js'
import { USER_PREFIX, userFontsReady, addUserFont, removeUserFont } from '/shared/js/fonts.js'
import { DEFAULT_ANSWER_DELAY_S, clamp } from '/shared/js/shared.js'
import { localStore, hexToRgb, rgbToHex, rgbaToHex, rgbToHsl, hslToRgb } from '/shared/js/utils.js'
import { KeyBinds, bindLabel, DEFAULT_BINDS, keyLabel, supported as keysSupported } from '/shared/js/keybinds.js'
import { Locale } from '/shared/js/locales.js'
import { modal } from '/shared/js/modal.js'

// иконка «сбросить» для всех кнопок сброса, кроме «Сбросить все»; подпись остаётся в title и aria-label
const RESET_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 4v6h6M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>'

const STORAGE_KEYS = {
    SETTINGS: 'settings_v2',
    THEME_CSS: 'themeCss_v2',
    FAST_MODE: 'fastMode_v2',
    NO_ANIM: 'noAnim_v2',
    ANIM_PREFIX: 'anim2.'
}

class Setting {
	constructor({key, label, get, set, reset, defaultValue, type = 'text', attrs = {}, cssName = null, changed = null, options = null, autoApply = true}) {
		this.autoApply = autoApply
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
	// custom — функция, возвращающая DOM-блок, который добавляется в конец раздела (для нестандартных элементов)
	constructor(title, settings = [], {open = false, reset = null, resetLabel = '', custom = null} = {}) {
		this.reset = reset
		this.resetLabel = resetLabel
		this.custom = custom
		this.title = title
		this.settings = settings
		this.open = open
	}
}

const root = document.documentElement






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
		return localStore.json(STORAGE_KEYS.SETTINGS)
	},

	write(obj) {
		if (Object.keys(obj).length) localStore.set(STORAGE_KEYS.SETTINGS, JSON.stringify(obj))
		else localStore.remove(STORAGE_KEYS.SETTINGS)
	}
}

// Значения по умолчанию для размеров задаются только в вызовах themeRange и отсюда попадают в CSS.
// Выбранное пользователем пишется в style у root и перекрывает это правило, а сброс возвращает к нему.
const defaultsStyle = document.head.appendChild(document.createElement('style'))

function themeRange(key, label, cssName, min, max, step, unit = '', defaultValue) {
	defaultsStyle.textContent += `:root { ${cssName}: ${defaultValue}${unit}; }\n`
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

// размеры меняют расположение слайдеров, поэтому их значение применяется по отпусканию (см. wireApply)
const sizeRange = (...args) => Object.assign(themeRange(...args), {autoApply: false})

function colorVar(key, label, cssVar) {
	const setting = new ColorSetting({
		key,
		label,
		changed() {
			if (themeStore.read().theme !== 'temp') return false
			const temp = tempStore.read()
			const short = shortName(cssVar)
			return temp.colors?.[short] !== temp.base?.[short]
		},
		rgba() {
			return computedVarRgba(cssVar)
		},
		applyRgba(c) {
			editColor(cssVar, rgbaToHex(c))
		},
		reset() {
			if (themeStore.read().theme !== 'temp') return
			const original = tempStore.read().base?.[shortName(cssVar)]
			if (original) editColor(cssVar, original)
		}
	})
	setting.cssVar = cssVar
	return setting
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

// <style> может уже существовать: его добавляет boot.js до первой отрисовки
const themeStyle = document.getElementById('theme-boot') ?? document.createElement('style')
themeStyle.id = 'theme-boot'
themeStyle.textContent = localStore.get(STORAGE_KEYS.THEME_CSS) || ''
if (!themeStyle.isConnected) document.head.appendChild(themeStyle)

function themeCss({type, colors}) {
	const vars = Object.entries(THEME_VARS).map(([k, v]) => `${v}: ${colors[k]};`)
	vars.push(`--modal-color: ${colors.modal ?? colors.container};`, `color-scheme: ${type};`)
	if (colors.buttonText) vars.push(`--button-text-color: ${colors.buttonText};`)
	if (type === 'light') vars.push('--state-mix: 30%;', '--state-text: var(--text-color);')
	return `:root { ${vars.join(' ')} }`
}

// ---------- Временная и свои темы ----------
// Формат как у пресетов: {name, type, colors}. Временная хранит ещё base: цвета до ручных правок.
const tempStore = {
	read: () => localStore.json('tempTheme_v1', {}),
	write: theme => localStore.set('tempTheme_v1', JSON.stringify(theme))
}

const customStore = {
	read: () => localStore.json('customThemes_v1', {}),
	write: all => localStore.set('customThemes_v1', JSON.stringify(all))
}

const ALL_VARS = () => ({...THEME_VARS, modal: '--modal-color', buttonText: '--button-text-color'})
const shortName = cssVar => Object.entries(ALL_VARS()).find(([, v]) => v === cssVar)[0]
const snapshotColors = () => Object.fromEntries(Object.entries(ALL_VARS()).map(([k, v]) => [k, rgbaToHex(computedVarRgba(v))]))

function themeType(colors) {
	const {r, g, b} = hexToRgb(colors.bg)
	return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5 ? 'dark' : 'light'
}

const customType = theme => theme.type ?? themeType(theme.colors)

function clearOverrides() {
	const stored = themeStore.read()
	COLOR_KEYS.forEach(k => delete stored[k])
	themeStore.write(stored)
	Object.values(ALL_VARS()).forEach(v => root.style.removeProperty(v))
}

function showCss(css) {
	localStore.set(STORAGE_KEYS.THEME_CSS, css)
	themeStyle.textContent = css
}

// Любая ручная правка цвета переключает на временную тему и сохраняется в ней
function editColor(cssVar, hex) {
	let temp = tempStore.read()
	if (themeStore.read().theme !== 'temp' || !temp.colors) {
		const colors = snapshotColors()
		// from: тема, поверх которой начали править, нужна для названия при сохранении
		temp = {type: themeType(colors), colors, base: {...colors}, from: themeStore.read().theme}
	}
	temp.colors[shortName(cssVar)] = hex
	temp.type = themeType(temp.colors)
	tempStore.write(temp)
	clearOverrides()
	const stored = themeStore.read()
	stored.theme = 'temp'
	themeStore.write(stored)
	showCss(themeCss(temp))
}

function localTheme(id) {
	if (id === 'temp') return tempStore.read().colors ? tempStore.read() : null
	const theme = customStore.read()[id.slice(7)]
	return theme ? {...theme, type: customType(theme)} : null
}

function saveCustomTheme(name, type, colors = snapshotColors()) {
	const all = customStore.read()
	let unique = name
	for (let i = 2; Object.values(all).some(t => t.name === unique); i++) unique = `${name} (${i})`
	const id = 'c' + Date.now().toString(36)
	all[id] = {name: unique, type, colors}
	customStore.write(all)
	return 'custom:' + id
}

async function sourceName(id) {
	if (id.startsWith('custom:')) return customStore.read()[id.slice(7)]?.name
	const list = await fetch('/shared/themes/index.json').then(r => r.json()).catch(() => [])
	return list.find(t => t.id === id)?.name
}

// ---------- Экспорт и импорт темы ----------
// Формат файла тот же, что у тем в /shared/themes: {name, type, colors}

async function exportTheme() {
	const colors = snapshotColors()
	// необязательные ключи пишутся, только если отличаются от значений по умолчанию
	if (colors.modal === colors.container) delete colors.modal
	if (['#fff', '#ffffff'].includes(colors.buttonText.toLowerCase())) delete colors.buttonText

	const id = themeStore.read().theme
	let name = Locale.get('theme.standard')
	if (id === 'temp') {
		const source = tempStore.read().from && await sourceName(tempStore.read().from)
		name = source ? source.replace(/ custom( \(\d+\))?$/, '') + ' custom' : Locale.get('theme.temp')
	} else if (id) name = await sourceName(id) ?? id

	// тип берётся из самой темы (его могли выбрать вручную), а не угадывается по фону
	let type
	if (id === 'temp' || id?.startsWith('custom:')) type = localTheme(id)?.type
	else if (id) type = (await fetch(`/shared/themes/${id}.json`).then(r => r.json()).catch(() => null))?.type

	downloadJson({name, type: type ?? themeType(colors), colors}, name.replace(/[\\/:*?"<>|]/g, '_') + '.json')
}

async function importTheme(file, onSaved) {
	const data = await readJsonFile(file)
	if (!data) return
	// значения попадают в CSS, поэтому принимаются только hex-цвета
	const isHex = v => typeof v === 'string' && /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)
	const bad = Object.keys(ALL_VARS()).filter(k => {
		const v = data.colors?.[k]
		if (v === undefined && (k === 'modal' || k === 'buttonText')) return false
		return !isHex(v)
	})
	if (bad.length) return alert(Locale.get('theme.notFile') + bad.join(', '))

	const colors = Object.fromEntries(Object.keys(ALL_VARS()).filter(k => data.colors[k]).map(k => [k, data.colors[k]]))
	const name = String(data.name ?? '').trim().slice(0, 40) || Locale.get('theme.imported')
	const type = ['dark', 'light'].includes(data.type) ? data.type : themeType(colors)
	onSaved(saveCustomTheme(name, type, colors))
}

function openSaveDialog(onSaved) {
	const dialog = document.createElement('dialog')
	dialog.className = 'st-dialog'
	dialog.innerHTML = `
		<div class="st-head"><h2 class="accent-color">${Locale.get('theme.save')}</h2></div>
		<div class="st-row st-themes">
			<input type="text" maxlength="40" placeholder="${Locale.get('theme.namePrompt')}">
			<select>
				<option value="dark">${Locale.get('theme.typeDark')}</option>
				<option value="light">${Locale.get('theme.typeLight')}</option>
			</select>
		</div>
		<div class="st-foot" style="margin-top:1em">
			<button type="button" class="st-small secondary" data-cancel>${Locale.get('ui.cancel')}</button>
			<button type="button" class="st-small" data-ok disabled>${Locale.get('ui.save')}</button>
		</div>`
	const name = dialog.querySelector('input')
	const type = dialog.querySelector('select')
	const ok = dialog.querySelector('[data-ok]')
	type.value = themeType(snapshotColors())
	const save = () => {
		if (!name.value.trim()) return
		const id = saveCustomTheme(name.value.trim(), type.value)
		dialog.close()
		onSaved(id)
	}
	name.addEventListener('input', () => { ok.disabled = !name.value.trim() })
	// после правки чужой или своей темы подставляем её название с припиской
	const from = themeStore.read().theme === 'temp' && tempStore.read().from
	if (from) sourceName(from).then(source => {
		if (!source || name.value || !dialog.isConnected) return
		const base = source.replace(/ custom( \(\d+\))?$/, '')
		name.value = base.slice(0, name.maxLength - ' custom'.length) + ' custom'
		ok.disabled = false
		name.select()
	})
	name.addEventListener('keydown', e => {
		if (e.key !== 'Enter') return
		e.preventDefault()
		save()
	})
	ok.addEventListener('click', save)
	dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close())
	dialog.addEventListener('close', () => dialog.remove())
	document.body.appendChild(dialog)
	dialog.showModal()
}

function clearTheme() {
	const stored = themeStore.read()
	delete stored.theme
	themeStore.write(stored)
	localStore.remove(STORAGE_KEYS.THEME_CSS)
	themeStyle.textContent = ''
}

async function applyTheme(id) {
	if (!id) {
		clearTheme()
		return refresh()
	}
	// id записывается сразу, чтобы список не откатывался, пока тема загружается
	const pending = themeStore.read()
	const previous = pending.theme
	pending.theme = id
	themeStore.write(pending)
	let data = null
	if (id === 'temp' || id.startsWith('custom:')) data = localTheme(id)
	else {
		const res = await fetch(`/shared/themes/${id}.json`).catch(() => null)
		data = res?.ok ? await res.json() : null
	}
	// пока грузили, уже могли выбрать другую тему
	if (themeStore.read().theme !== id) return
	if (!data) {
		const stored = themeStore.read()
		if (previous) stored.theme = previous
		else delete stored.theme
		themeStore.write(stored)
		return refresh()
	}
	const css = themeCss(data)

	clearOverrides()
	showCss(css)
	refresh()
}

const themeSetting = new Setting({
	key: 'theme',
	label: Locale.get('setting.theme'),
	type: 'select',
	get: () => themeStore.read().theme || '',
	set: applyTheme,
	reset: clearTheme,
	changed: () => 'theme' in themeStore.read()
})

const accentSetting = colorVar('accent', Locale.get('setting.accent'), '--accent-color')

const fontSetting = new Setting({
	type: 'font',
	key: 'font',
	label: Locale.get('setting.font'),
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
	changed: () => 'font' in themeStore.read()
})
// список растёт при импорте, а проверка файла настроек должна видеть его целиком
Object.defineProperty(fontSetting, 'options', {get: () => FontPicker.all()})
FontPicker.apply(themeStore.read().font || '')
// выбранного своего шрифта на устройстве может не быть: тогда показываем стандартный
userFontsReady.then(() => {
	const id = themeStore.read().font || ''
	if (!FontPicker.all().some(o => o.id === id)) FontPicker.apply('')
})

const ANIMATIONS = [
	{key: 'buttons', label: Locale.get('anim.buttons'), enabled: true},
	{key: 'gear', label: Locale.get('anim.gear'), enabled: false},
	{key: 'arrow', label: Locale.get('anim.arrow'), enabled: true},
	{key: 'sections', label: Locale.get('anim.sections'), enabled: true},
	{key: 'timer', label: Locale.get('anim.timer'), enabled: true},
	{key: 'progress', label: Locale.get('anim.progress'), enabled: true},
	{key: 'rgb', label: Locale.get('anim.rgbBorder'), enabled: false},
	{key: 'glow', label: Locale.get('anim.glow'), enabled: false},
	{key: 'titles', label: Locale.get('anim.rgbTitles'), enabled: false},
	{key: 'rainbow', label: Locale.get('anim.rgbButtons'), enabled: false},
	{key: 'bg', label: Locale.get('anim.bg'), enabled: false},
	{key: 'appear', label: Locale.get('anim.appear'), enabled: false},
	{key: 'answers', label: Locale.get('anim.answers'), enabled: false},
	{key: 'lift', label: Locale.get('anim.lift'), enabled: false},
	{key: 'bars', label: Locale.get('anim.rgbBars'), enabled: false},
	{key: 'question', label: Locale.get('anim.question'), enabled: false},
	{key: 'flip', label: Locale.get('anim.flip'), enabled: false},
	{key: 'confetti', label: Locale.get('anim.confetti'), enabled: false},
	{key: 'ripple', label: Locale.get('anim.ripple'), enabled: false},
	{key: 'dialog', label: Locale.get('anim.dialog'), enabled: false},
	{key: 'pulse', label: Locale.get('anim.pulse'), enabled: false},
	{key: 'snow', label: Locale.get('anim.snow'), enabled: false}
]

const animDefault = key => ANIMATIONS.find(a => a.key === key).enabled

function animEnabled(key) {
	const saved = localStore.get(STORAGE_KEYS.ANIM_PREFIX + key)
	return saved ? saved === 'on' : animDefault(key)
}

function setAnim(key, on) {
	if (on === animDefault(key)) localStore.remove(STORAGE_KEYS.ANIM_PREFIX + key)
	else localStore.set(STORAGE_KEYS.ANIM_PREFIX + key, on ? 'on' : 'off')
	root.classList.toggle('anim-' + key, on)
	root.classList.toggle('no-anim-' + key, !on)
}

// снег настраивается в разделе «Прочее», общие переключатели анимаций его не трогают
const UI_ANIMATIONS = ANIMATIONS.filter(a => a.key !== 'snow')

const resetAnimations = () => UI_ANIMATIONS.forEach(a => setAnim(a.key, animDefault(a.key)))

if (localStore.get(STORAGE_KEYS.NO_ANIM) === 'true') ANIMATIONS.forEach(a => setAnim(a.key, false))
localStore.remove(STORAGE_KEYS.NO_ANIM)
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
		label: Locale.get('anim.all'),
		get: () => UI_ANIMATIONS.every(a => animEnabled(a.key)),
		set: v => UI_ANIMATIONS.forEach(a => setAnim(a.key, v))
	}),
	...ANIMATIONS.map(a => new CheckboxSetting({
		key: STORAGE_KEYS.ANIM_PREFIX + a.key,
		label: a.label,
		defaultValue: animDefault(a.key),
		get: () => animEnabled(a.key),
		set: v => setAnim(a.key, v),
		reset: () => setAnim(a.key, animDefault(a.key))
	}))
]

const snowToggle = animationSettings.find(s => s.key === STORAGE_KEYS.ANIM_PREFIX + 'snow')

const applyOnReleaseSetting = new CheckboxSetting({
	key: 'applyOnRelease',
	label: Locale.get('setting.applyOnRelease'),
	defaultValue: true,
	get: () => localStore.get('applyOnRelease') !== 'off',
	set: v => localStore.set('applyOnRelease', v ? 'on' : 'off'),
	reset: () => localStore.remove('applyOnRelease')
})

// Язык применяется после перезагрузки страницы. Кнопки сброса его не трогают.
const languageSetting = new Setting({
	key: 'language',
	label: Locale.get('setting.language'),
	type: 'select',
	defaultValue: 'ru_ru',
	options: Locale.languages,
	get: () => Locale.current,
	set: v => {
		if (v === Locale.current) return
		Locale.setLanguage(v)
		location.reload()
	},
	reset: () => {}
})

const CONFIG = [
	new Group(Locale.get('group.colors'), [
		themeSetting,
		accentSetting,
		colorVar('bgColor', Locale.get('setting.bg'), '--bg-color'),
		colorVar('containerColor', Locale.get('setting.container'), '--container-color'),
		colorVar('modalColor', Locale.get('setting.modal'), '--modal-color'),
		colorVar('textColor', Locale.get('setting.text'), '--text-color'),
		colorVar('mutedColor', Locale.get('setting.muted'), '--text-muted-color'),
		colorVar('elementColor', Locale.get('setting.element'), '--element-color'),
		colorVar('elementHoverColor', Locale.get('setting.elementHover'), '--element-hover-color'),
		colorVar('borderColor', Locale.get('setting.border'), '--border-color'),
		colorVar('buttonColor', Locale.get('setting.button'), '--button-accent-color'),
		colorVar('buttonTextColor', Locale.get('setting.buttonText'), '--button-text-color'),
		colorVar('correctColor', Locale.get('setting.correct'), '--correct-color'),
		colorVar('wrongColor', Locale.get('setting.wrong'), '--wrong-color'),
		colorVar('unsureColor', Locale.get('setting.unsure'), '--unsure-color')
	]),

	new Group(Locale.get('group.sizes'), [
		fontSetting,
		applyOnReleaseSetting,
		sizeRange('fontSize', Locale.get('setting.fontSize'), '--base-font-size', 0.8, 1.5, 0.05, 'em', 1),
		sizeRange('h1', Locale.get('setting.h1'), '--h1-size', 1.2, 3, 0.1, 'em', 1.8),
		sizeRange('h2', Locale.get('setting.h2'), '--h2-size', 1, 2.5, 0.1, 'em', 1.3),
		sizeRange('lineHeight', Locale.get('setting.lineHeight'), '--line-height', 1, 2, 0.1, '', 1.2),
		sizeRange('cardWidth', Locale.get('setting.cardWidth'), '--card-width', 400, 1000, 50, 'px', 600),
		sizeRange('radius', Locale.get('setting.radius'), '--radius', 0, 20, 1, 'px', 2),
		sizeRange('borderWidth', Locale.get('setting.borderWidth'), '--border-width', 0, 6, 0.5, 'px', 1),
		sizeRange('modalWidth', Locale.get('setting.modalWidth'), '--modal-width', 20, 100, 1, '%', 35)
	]),

	new Group(Locale.get('group.animations'), [
		themeRange('animSpeed', Locale.get('setting.animSpeed'), '--anim-speed', 0.25, 3, 0.25, '', 1),
		...animationSettings.filter(s => s !== snowToggle)
	], {reset: resetAnimations}),

	new Group(Locale.get('group.other'), [
		languageSetting,
		themeRange('dim', Locale.get('setting.dim'), '--dim', 0, 90, 5, '%', 35),
		themeRange('delay', Locale.get('setting.delay'), '--answer-delay', 0.5, 10, 0.5, 's', DEFAULT_ANSWER_DELAY_S),
		new CheckboxSetting({
			key: 'testHint',
			label: Locale.get('setting.testHint'),
			defaultValue: true,
			get: () => localStore.get('testHint') !== 'off',
			set: v => localStore.set('testHint', v ? 'on' : 'off'),
			reset: () => localStore.remove('testHint')
		}),
		new CheckboxSetting({
			key: 'confirmAnswer',
			label: Locale.get('setting.confirmAnswer'),
			defaultValue: false,
			get: () => localStore.get('confirmAnswer') === 'on',
			set: v => localStore.set('confirmAnswer', v ? 'on' : 'off'),
			reset: () => localStore.remove('confirmAnswer')
		}),
		snowToggle
	]),

	// Клавиши недоступны на телефонах, поэтому раздела там нет
	...(keysSupported ? [new Group(Locale.get('group.keys'), [], {
		custom: buildKeybindSection,
		reset: () => KeyBinds.resetAll(),
		resetLabel: ''
	})] : [])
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
	det.innerHTML = `<summary>${Locale.get('snow.settings')}</summary>`
	det.querySelector('summary').append(sectionReset(Locale.get('snow.settings'), () => snowSettings.forEach(s => s.clear())))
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
const limitsUnlocked = () => localStore.get(LIMITS_KEY) === 'on'
let limitsBtn = null
let limitsDialog = null

const LIMITS_TEXT = {
	unlock: {
		title: Locale.get('limits.unlockTitle'),
		body: Locale.get('limits.unlockText'),
		button: Locale.get('limits.unlockButton')
	},
	lock: {
		title: Locale.get('limits.restoreTitle'),
		body: Locale.get('limits.restoreText'),
		button: Locale.get('limits.restoreButton')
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
	localStore.set(LIMITS_KEY, 'off')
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
			<label class="st-check"><input type="checkbox" data-understand> ${Locale.get('limits.understand')}</label>
			<div class="st-foot">
				<button type="button" class="st-small secondary" data-cancel>${Locale.get('ui.cancel')}</button>
				<button type="button" class="st-small danger" data-confirm disabled></button>
			</div>`
		const box = limitsDialog.querySelector('[data-understand]')
		const ok = limitsDialog.querySelector('[data-confirm]')
		box.addEventListener('change', () => { ok.disabled = !box.checked })
		limitsDialog.querySelector('[data-cancel]').addEventListener('click', () => limitsDialog.close())
		ok.addEventListener('click', () => {
			if (!box.checked) return
			if (limitsMode === 'unlock') localStore.set(LIMITS_KEY, 'on')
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
			<input type="color" data-picker title="${Locale.get('color.pick')}">
			<span class="st-color-name">${setting.label}</span>
			<input type="text" class="st-hex" data-hex spellcheck="false">
			<button type="button" class="st-small secondary st-icon-btn st-reset" data-reset title="${Locale.get('ui.reset')}" aria-label="${Locale.get('ui.reset')}">${RESET_ICON}</button>
			<button type="button" class="st-small secondary st-toggle" data-toggle title="${Locale.get('color.sliders')}"><span class="st-arrow"></span></button>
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

// Нечёткий поиск: буквы запроса идут в названии по порядку. Чем кучнее и ближе к началу слов, тем выше.
function fuzzyScore(query, name) {
	const q = query.toLowerCase().replace(/\s+/g, '')
	const n = name.toLowerCase()
	let score = 0
	let prev = -1
	for (const ch of q) {
		const i = n.indexOf(ch, prev + 1)
		if (i < 0) return null
		if (i === prev + 1) score += 3
		if (i === 0 || n[i - 1] === ' ' || n[i - 1] === '-') score += 2
		score -= (i - prev - 1) * 0.1
		prev = i
	}
	return score - n.length * 0.01
}

// Выбор темы прямо в разделе «Цвета»: кнопка раскрывает поиск и список.
// Тема применяется сразу при выборе, в том числе стрелками. Есть value и событие input, как у обычного поля.
// Выбор стрелками в меню тем и шрифтов. Enter в поиске берёт первый найденный пункт.
// items: все кнопки по порядку, current: id выбранной, pick: выбрать по id
function arrowKeys(panel, search, items, current, pick) {
	// на краю группы первое нажатие остаётся на месте, повторное переходит в соседнюю
	let edge = ''
	const groupOf = el => el?.closest('.st-theme-list details')

	const select = btn => {
		edge = ''
		if (!btn) return
		if (document.activeElement !== search && panel.contains(document.activeElement)) btn.focus({preventScroll: true})
		pick(btn.dataset.id)
		btn.scrollIntoView({block: 'nearest'})
	}

	const step = (dir, repeat) => {
		const all = items()
		const i = all.findIndex(b => b.dataset.id === current())
		const now = all[i]
		const next = all[i < 0 ? 0 : clamp(i + dir, 0, all.length - 1)]
		if (next === now) return

		const from = groupOf(now)
		const to = groupOf(next)
		if (from && to && from !== to) {
			const key = current() + dir
			if (edge !== key || repeat) {
				edge = key
				return
			}
		}
		// раскрываем группы нового пункта и сворачиваем те, из которых вышли
		for (let d = from; d; d = groupOf(d.parentElement)) if (!d.contains(next)) d.open = false
		for (let d = to; d; d = groupOf(d.parentElement)) d.open = true
		select(next)
	}

	panel.addEventListener('keydown', e => {
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault()
			step(e.key === 'ArrowDown' ? 1 : -1, e.repeat)
		} else if (e.key === 'Enter' && e.target === search && search.value.trim()) {
			e.preventDefault()
			select(items()[1]) // первый найденный, а не «По умолчанию»
		}
	})
}

// Каркас меню шрифтов и тем: раскрывающаяся секция, поиск и кнопка «По умолчанию»
function createPickerShell(onPickDefault) {
	const wrap = document.createElement('details')
	wrap.className = 'st-sec st-themes'
	const toggle = document.createElement('summary')
	const panel = document.createElement('div')
	const search = Object.assign(document.createElement('input'), {type: 'text', placeholder: Locale.get('ui.search'), spellcheck: false, autocomplete: 'off'})
	const box = document.createElement('div')
	box.className = 'st-theme-list'
	const base = smallButton(Locale.get('ui.default'), onPickDefault)
	base.dataset.id = ''
	panel.append(search, base, box)
	wrap.append(toggle, panel)
	return {wrap, toggle, panel, search, box, base}
}

// Меню шрифтов устроено как меню тем: поиск, разделы, свои шрифты с удалением
function buildFontPicker() {
	const {wrap, toggle, panel, search, box, base} = createPickerShell(() => pick(''))
	const file = Object.assign(document.createElement('input'), {type: 'file', accept: '.woff2,.woff,.ttf,.otf', hidden: true})
	const add = smallButton(Locale.get('font.import'), () => file.click())
	panel.append(add, file)

	let value = ''
	const open = new Set()

	const label = () => {
		toggle.textContent = Locale.get('font.label') + (value ? FontPicker.all().find(o => o.id === value)?.label ?? Locale.get('font.standard') : Locale.get('font.standard'))
	}
	const mark = () => panel.querySelectorAll('button[data-id]').forEach(b => b.classList.toggle('active', b.dataset.id === value))
	const pick = id => {
		if (id === value) return
		value = id
		label()
		mark()
		wrap.dispatchEvent(new Event('input'))
	}

	const item = o => {
		const btn = smallButton(o.label, () => pick(o.id))
		btn.dataset.id = o.id
		if (!o.id.startsWith(USER_PREFIX)) return btn

		const row = document.createElement('div')
		row.className = 'st-theme-own'
		const del = smallButton('', async () => {
			if (!await modal.confirm({message: Locale.get('confirm.deleteFont', {name: o.label}), okText: Locale.get('ui.delete'), danger: true})) return
			try {
				await removeUserFont(o.label)
			} catch {
				return alert(Locale.get('font.deleteFailed'))
			}
			if (value === o.id) pick('')
			render()
		})
		del.classList.add('st-theme-del')
		del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/></svg>'
		del.title = Locale.get('font.delete')
		del.setAttribute('aria-label', Locale.get('font.delete') + ' ' + o.label)
		row.append(btn, del)
		return row
	}

	const section = (title, items) => {
		const det = document.createElement('details')
		det.className = 'st-sec'
		det.open = open.has(title)
		const head = document.createElement('summary')
		head.textContent = title
		const empty = Object.assign(document.createElement('p'), {className: 'muted-color', textContent: Locale.get('font.empty')})
		det.append(head, ...(items.length ? items.map(item) : [empty]))
		det.addEventListener('toggle', () => det.open ? open.add(title) : open.delete(title))
		animateSection(det)
		return det
	}

	const render = () => {
		const all = FontPicker.all().filter(o => o.id)
		const query = search.value.trim()
		if (query) {
			const found = all
				.map(o => ({o, score: fuzzyScore(query, o.label)}))
				.filter(x => x.score !== null)
				.sort((a, b) => b.score - a.score)
			box.replaceChildren(...found.map(x => item(x.o)))
			if (!found.length) box.textContent = Locale.get('search.empty')
		} else {
			box.replaceChildren(
				section(Locale.get('section.custom'), all.filter(o => o.id.startsWith(USER_PREFIX))),
				section(Locale.get('section.standard'), all.filter(o => !o.id.startsWith(USER_PREFIX))))
		}
		mark()
	}

	// ввод в поиске и выбор файла не должны считаться выбором шрифта
	for (const el of [search, file]) {
		el.addEventListener('change', e => e.stopPropagation())
		el.addEventListener('input', e => e.stopPropagation())
	}
	search.addEventListener('input', () => {
		render()
		box.scrollTop = 0
	})
	// все кнопки шрифтов по порядку, включая те, что в свёрнутых разделах
	arrowKeys(panel, search, () => [base, ...box.querySelectorAll('button[data-id]')], () => value, pick)
	file.addEventListener('change', async () => {
		const chosen = file.files[0]
		file.value = ''
		if (!chosen) return
		try {
			const name = await addUserFont(chosen)
			open.add(Locale.get('section.custom'))
			search.value = ''
			pick(USER_PREFIX + name)
			render()
		} catch (err) {
			alert(err.message)
		}
	})

	animateSection(wrap, () => {
		open.clear()
		open.add(value.startsWith(USER_PREFIX) ? Locale.get('section.custom') : Locale.get('section.standard'))
		search.value = ''
		render()
	})

	Object.defineProperty(wrap, 'value', {
		get: () => value,
		set: v => {
			value = v
			label()
			mark()
		}
	})
	userFontsReady.then(() => {
		label()
		if (wrap.open) render()
	})
	label()
	return wrap
}

function buildThemePicker() {
	const {wrap, toggle, panel, search, box, base} = createPickerShell(() => pick(''))

	// прокручиваем только сам список: scrollIntoView сдвигал бы и секцию, пока она раскрывается
	const showActive = () => {
		const btn = box.querySelector('button.active')
		if (!btn) return
		const b = btn.getBoundingClientRect()
		const v = box.getBoundingClientRect()
		if (b.top < v.top) box.scrollTop -= v.top - b.top
		else if (b.bottom > v.bottom) box.scrollTop += b.bottom - v.bottom
	}

	// список строится до замера высоты, иначе анимация идёт к высоте пустого списка
	animateSection(wrap, () => {
		open = new Set(groupsOf(value))
		search.value = ''
		selected = value
		render()
		requestAnimationFrame(showActive)
	})

	let list = []
	let value = ''
	let selected = ''
	let open = new Set()

	const customs = () => Object.entries(customStore.read()).map(([id, t]) => ({id: 'custom:' + id, name: t.name, type: customType(t)}))
	const nameOf = id => {
		if (!id) return Locale.get('theme.kindStandard')
		if (id === 'temp') return Locale.get('theme.kindTemp')
		return [...list, ...customs()].find(t => t.id === id)?.name ?? id
	}
	const label = () => { toggle.textContent = Locale.get('theme.prefix') + nameOf(value) }

	const pick = id => {
		selected = id
		mark()
		if (id === value) return
		value = id
		label()
		wrap.dispatchEvent(new Event('input'))
	}

	// все кнопки по порядку, включая те, что в свёрнутых группах
	const items = () => [base, ...box.querySelectorAll('button[data-id]')]

	// какие группы раскрыть, чтобы была видна выбранная тема
	const groupsOf = id => {
		if (id === 'temp') return [Locale.get('section.customThemes')]
		const own = customs().find(t => t.id === id)
		if (own) return [Locale.get('section.customThemes'), 'custom-' + own.type]
		return [list.find(t => t.id === id)?.group]
	}
	const mark = () => panel.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.id === selected))

	const item = t => {
		const btn = smallButton(t.name, () => pick(t.id))
		btn.dataset.id = t.id
		if (!t.id.startsWith('custom:')) return btn

		// у своих тем кнопка удаления лежит в правом углу кнопки темы
		const row = document.createElement('div')
		row.className = 'st-theme-own'
		const del = smallButton('', () => remove(t))
		del.classList.add('st-theme-del')
		del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/></svg>'
		del.title = Locale.get('theme.delete')
		del.setAttribute('aria-label', Locale.get('theme.delete') + ' ' + t.name)
		row.append(btn, del)
		return row
	}

	const remove = async t => {
		if (!await modal.confirm({message: Locale.get('confirm.deleteTheme', {name: t.name}), okText: Locale.get('ui.delete'), danger: true})) return
		const all = customStore.read()
		delete all[t.id.slice(7)]
		customStore.write(all)
		if (value === t.id) pick('') // удалили активную: возвращаемся к стандартной
		const scroll = box.scrollTop
		render()
		box.scrollTop = scroll
	}

	const render = () => {
		const query = search.value.trim()
		if (query) {
			const found = [...customs(), ...list]
				.map(t => ({t, score: fuzzyScore(query, t.name)}))
				.filter(x => x.score !== null)
				.sort((a, b) => b.score - a.score)
			box.replaceChildren(...found.map(x => item(x.t)))
			if (!found.length) box.textContent = Locale.get('search.empty')
		} else {
			const section = (key, title, ...children) => {
				const det = document.createElement('details')
				det.className = 'st-sec'
				det.open = open.has(key)
				const head = document.createElement('summary')
				head.textContent = title
				det.append(head, ...children)
				det.addEventListener('toggle', () => det.open ? open.add(key) : open.delete(key))
				animateSection(det)
				return det
			}
			const empty = () => Object.assign(document.createElement('p'), {className: 'muted-color', textContent: Locale.get('theme.empty')})
			// пока ручных правок нет, кнопка не выбирает тему, а раскрывает «Пусто»
			let temp = [item({id: 'temp', name: Locale.get('theme.temp')})]
			if (!tempStore.read().colors) {
				const note = empty()
				note.textContent = Locale.get('theme.tempHint')
				note.hidden = true
				const btn = smallButton(Locale.get('theme.temp'), () => { note.hidden = !note.hidden })
				btn.dataset.empty = ''
				temp = [btn, note]
			}
			const own = type => {
				const found = customs().filter(t => t.type === type)
				return found.length ? found.map(item) : [empty()]
			}
			box.replaceChildren(
				section(Locale.get('section.customThemes'), Locale.get('section.customThemes'), ...temp,
					section('custom-dark', Locale.get('section.dark'), ...own('dark')),
					section('custom-light', Locale.get('section.light'), ...own('light'))),
				...[Locale.get('section.dark'), Locale.get('section.light'), Locale.get('section.contrast')].map(title =>
					section(title, title, ...list.filter(t => t.group === title).map(item)))
			)
		}
		mark()
	}

	search.addEventListener('input', e => {
		e.stopPropagation() // ввод в поиске не должен считаться выбором темы
		render()
		box.scrollTop = 0
	})

	arrowKeys(panel, search, items, () => selected, pick)

	Object.defineProperty(wrap, 'value', {
		get: () => value,
		set: v => {
			if (v === value) return
			value = selected = v
			label()
			if (wrap.open) render()
		}
	})

	fetch('/shared/themes/index.json')
		.then(r => r.json())
		.then(data => {
			list = data
			label()
		})
		.catch(err => console.error(Locale.get('theme.loadFailed'), err))
	label()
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
	} else if (setting.type === 'font') {
		input = buildFontPicker()
		row.append(input)
	} else if (setting.options) {
		input = document.createElement('select')
		setting.options.forEach(o => input.add(new Option(o.label, o.id)))
		row.append(setting.label, input)
	} else if (setting.type === 'select') {
		input = buildThemePicker()
		const save = smallButton(Locale.get('theme.save'), () => openSaveDialog(id => {
			setting.write(id)
			refresh()
		}))

		const picker = Object.assign(document.createElement('input'), {type: 'file', accept: '.json,application/json', hidden: true})
		picker.addEventListener('input', e => e.stopPropagation()) // выбор файла не должен считаться выбором темы
		picker.addEventListener('change', e => {
			e.stopPropagation()
			if (picker.files[0]) importTheme(picker.files[0], id => {
				setting.write(id)
				refresh()
			})
			picker.value = ''
		})
		const files = document.createElement('div')
		files.className = 'st-theme-files'
		files.append(save,
			iconButton(Locale.get('theme.export'), ICON_EXPORT, exportTheme),
			iconButton(Locale.get('theme.import'), ICON_IMPORT, () => picker.click()),
			picker)
		row.append(input, files)
	} else {
		const head = document.createElement('div')
		head.className = 'st-label'
		head.innerHTML = `<span>${setting.label}</span><output></output><button type="button" class="st-small secondary st-icon-btn st-reset" title="${Locale.get('ui.reset')}" aria-label="${Locale.get('ui.reset')}">${RESET_ICON}</button>`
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

	// autoApply у настройки: размеры — по отпусканию (если включено), остальное — сразу
	wireApply(input, {
		autoApply: setting.autoApply,
		deferred: () => setting.type === 'range' && applyOnReleaseSetting.read(),
		preview: () => { if (output) output.textContent = input.value + setting.unit },
		apply: () => {
			setting.write(setting.type === 'checkbox' ? input.checked : input.value)
			refresh()
		}
	})

	controls.push({setting, input, output, resetBtn, numInput, unitEl})
	return row
}

function refresh() {
	if (limitsBtn) {
		const unlocked = limitsUnlocked()
		limitsBtn.textContent = unlocked ? Locale.get('limits.restoreButton') : Locale.get('limits.unlockButton')
	}
	if (snowSection) snowSection.style.display = animEnabled('snow') || document.body.hasAttribute('data-sandbox') ? '' : 'none'
	updateSnowVisibility()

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

function animateSection(det, beforeOpen) {
	const summary = det.querySelector('summary')
	let animation = null

	summary.addEventListener('click', e => {
		if (!det.open) beforeOpen?.()
		if (!root.classList.contains('anim-sections')) return
		e.preventDefault()

		const opening = !det.open || det.classList.contains('closing')
		const from = det.offsetHeight
		animation?.cancel()

		// замер со свёрнутой секцией сбивает прокрутку списка, поэтому запоминаем её
		const list = det.closest('.st-theme-list')
		const scroll = list?.scrollTop

		det.open = false
		const closed = det.offsetHeight
		det.open = true
		const opened = det.offsetHeight
		if (list) list.scrollTop = scroll
		det.classList.toggle('closing', !opening)

		animation = det.animate(
			{height: [from + 'px', (opening ? opened : closed) + 'px'], boxSizing: ['border-box', 'border-box'], overflow: ['hidden', 'hidden']},
			{duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)'}
		)
		animation.onfinish = () => {
			det.open = opening
			det.classList.remove('closing')
		}
	})
}

// ---------- Экспорт и импорт ----------
// Цвета и пресет не экспортируются. Настройки: всё остальное, что отличается от значений по умолчанию.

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
		alert(Locale.get('file.readFailed'))
		return null
	}
}

const isRgba = c => !!c && typeof c === 'object'
	&& ['r', 'g', 'b'].every(k => Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= 255)
	&& Number.isFinite(c.a) && c.a >= 0 && c.a <= 1

// Иконки экспорта и импорта, общие для настроек и тем
const ICON_EXPORT = 'M12 4v11M7 10l5 5 5-5M5 20h14'
const ICON_IMPORT = 'M12 15V4M7 9l5-5 5 5M5 20h14'

// Кнопка-иконка: подпись только в title и aria-label. extraClass добавляет класс, например st-icon
function iconButton(title, path, onClick, extraClass = '') {
	const btn = smallButton('', onClick)
	if (extraClass) btn.classList.add(extraClass)
	btn.title = title
	btn.setAttribute('aria-label', title)
	btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
	return btn
}

function smallButton(label, onClick) {
	const btn = document.createElement('button')
	btn.type = 'button'
	btn.className = 'st-small secondary'
	btn.textContent = label
	btn.addEventListener('click', onClick)
	return btn
}

// Проверка значения под тип настройки. Возвращает true, если значение можно записать.
function validSettingValue(s, v) {
	if (s instanceof ColorSetting) return isRgba(v)
	if (s.type === 'checkbox') return typeof v === 'boolean'
	if (s.type === 'range') return Number.isFinite(v)
	if (s.options) return typeof v === 'string' && s.options.some(o => o.id === v)
	return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
}

// ползунки хранят значение строкой ("90"), в файле и при проверке нужно число
function settingValue(s, v) {
	return s.type === 'range' && typeof v === 'string' && v.trim() ? Number(v) : v
}

function exportSettings() {
	const values = {}
	for (const s of allSettings()) {
		// только изменённое; «Все анимации» складывается из отдельных, поэтому не пишется
		if (COLOR_KEYS.includes(s.key) || s.key === 'theme' || s.key === 'language' || s.key === 'animAll' || !s.isChanged()) continue
		values[s.key] = s instanceof ColorSetting ? s.rgba() : settingValue(s, s.read())
	}
	downloadJson({format: 'attk-settings', version: 1, values}, 'attk-settings.json')
}

async function importSettings(file) {
	const data = await readJsonFile(file)
	if (!data) return
	if (data.format !== 'attk-settings' || data.version !== 1 || !data.values || typeof data.values !== 'object') {
		return alert(Locale.get('file.notSettings'))
	}
	const settings = allSettings().filter(s => !COLOR_KEYS.includes(s.key) && s.key !== 'theme' && s.key !== 'language')
	const known = new Map(settings.map(s => [s.key, s]))
	// неизвестные настройки (например, убранные с сайта) и негодные значения пропускаются, остальное загружается
	const values = {}
	const skipped = []
	for (const [key, raw] of Object.entries(data.values)) {
		if (!known.has(key)) continue
		const v = settingValue(known.get(key), raw)
		if (validSettingValue(known.get(key), v)) values[key] = v
		else skipped.push(key)
	}
	// Значения из файла заменяют текущие, остальные возвращаются к умолчанию.
	for (const s of settings) {
		// значение по умолчанию сбрасывается, а не записывается как ручная правка
		if (!(s.key in values) || (!(s instanceof ColorSetting) && String(values[s.key]) === String(s.defaultValue))) {
			s.clear()
			continue
		}
		const v = values[s.key]
		if (s instanceof ColorSetting) s.writeRgba(v)
		else s.write(v)
	}
	FontPicker.apply(themeStore.read().font || '')
	refresh()
	if (skipped.length) alert(Locale.get('settings.imported') + skipped.join(', '))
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

// Кнопки экспорта и импорта настроек в шапке окна, рядом с «Закрыть»
function buildTransferButtons() {
	const picker = makeFilePicker(importSettings)
	const wrap = document.createElement('div')
	wrap.className = 'st-head-actions'
	wrap.append(
		iconButton(Locale.get('settings.export'), ICON_EXPORT, () => exportSettings(), 'st-icon'),
		iconButton(Locale.get('settings.import'), ICON_IMPORT, () => picker.click(), 'st-icon'),
		picker
	)
	return wrap
}

// Раздел «Клавиши»: строка на каждое имя привязки. Клик — ввод новой клавиши,
// Esc — отмена, Backspace — снять привязку.
function buildKeybindSection() {
	const wrap = document.createElement('div')
	wrap.className = 'st-keybinds'

	const rows = new Map()
	const render = name => {
		const row = rows.get(name)
		const keys = KeyBinds.getNamed(name)
		row.btn.textContent = keys.length ? keys.map(keyLabel).join(' / ') : '—'
		row.btn.classList.remove('capturing')
		row.reset.disabled = keys.join('|') === (DEFAULT_BINDS[name] ?? []).join('|')
	}

	for (const name of KeyBinds.names()) {
		const row = document.createElement('div')
		row.className = 'st-row st-keybind'
		const label = document.createElement('span')
		label.textContent = bindLabel(name)

		const btn = document.createElement('button')
		btn.type = 'button'
		btn.className = 'st-small secondary st-keybind-key'
		btn.title = Locale.get('ui.keyHint')
		btn.addEventListener('click', async () => {
			btn.textContent = Locale.get('ui.pressKey')
			btn.classList.add('capturing')
			const key = await KeyBinds.capture()
			if (key === null) return render(name)
			KeyBinds.setNamed(name, key)
			render(name)
		})
		btn.addEventListener('keydown', e => {
			if (e.key !== 'Backspace' || btn.classList.contains('capturing')) return
			e.preventDefault()
			KeyBinds.setNamed(name, [])
			render(name)
		})

		// кнопка сброса клавиши справа, как у ползунков и цветов; неактивна, пока клавиша стандартная
		const reset = document.createElement('button')
		reset.type = 'button'
		reset.className = 'st-small secondary st-icon-btn st-reset'
		reset.title = Locale.get('ui.resetKey')
		reset.setAttribute('aria-label', Locale.get('ui.resetKey') + ' ' + bindLabel(name))
		reset.innerHTML = RESET_ICON
		reset.addEventListener('click', () => KeyBinds.resetNamed(name))

		const actions = document.createElement('div')
		actions.className = 'st-keybind-actions'
		actions.append(btn, reset)

		row.append(label, actions)
		wrap.appendChild(row)
		rows.set(name, {btn, reset})
		render(name)
	}

	KeyBinds.onChange(() => rows.forEach((_, name) => render(name)))
	return wrap
}

function buildModal() {
	const dialog = document.createElement('dialog')
	dialog.className = 'st-dialog'
	dialog.innerHTML = `
		<div class="st-head">
			<h2 class="accent-color">${Locale.get('ui.settings')}</h2>
			<button type="button" class="st-small secondary" data-close autofocus>${Locale.get('ui.close')}</button>
		</div>
		<div class="st-body" data-body></div>
		<div class="st-preview">
			<p class="muted-color" style="font-size:0.85em;text-transform:uppercase">${Locale.get('preview.sample')}</p>
			<h1 class="accent-color">${Locale.get('preview.h1')}</h1>
			<h2 class="accent-color">${Locale.get('preview.h2')}</h2>
			<p>${Locale.get('preview.text')}<span class="accent-color">${Locale.get('preview.accent')}</span>.</p>
			<div class="st-chip neutral">${Locale.get('preview.option')}</div>
			<div class="st-chip ok">${Locale.get('preview.correct')}</div>
			<div class="st-chip bad">${Locale.get('preview.wrong')}</div>
			<div class="st-chip unsure">${Locale.get('preview.duplicate')}</div>
			<button type="button">${Locale.get('preview.button')}</button>
		</div>
		<div class="st-foot" style="margin-top:1em">
			<button type="button" class="st-small secondary" data-reset-all>${Locale.get('ui.resetAll')}</button>
			<button type="button" class="st-small" data-close>${Locale.get('ui.done')}</button>
		</div>
	`

	const body = dialog.querySelector('[data-body]')

	CONFIG.forEach(group => {
		const det = document.createElement('details')
		det.className = 'st-sec'
		det.open = group.open
		det.innerHTML = `<summary>${group.title}</summary>`
		group.settings.forEach(s => {
			det.appendChild(buildField(s))
			if (s.key === STORAGE_KEYS.ANIM_PREFIX + 'snow') det.appendChild(snowSection = buildSnowSection())
		})
		if (group.title === Locale.get('group.other')) det.appendChild(buildLimitsRow())
		if (group.custom) det.appendChild(group.custom())
		det.querySelector('summary').append(sectionReset(group.title, group.reset ?? (() => group.settings.forEach(s => s.clear()))))
		animateSection(det)
		body.appendChild(det)
	})

	const actions = buildTransferButtons()
	actions.appendChild(dialog.querySelector('.st-head [data-close]'))
	dialog.querySelector('.st-head').appendChild(actions)

	dialog.querySelectorAll('[data-close]').forEach(b => {
		b.addEventListener('click', () => dialog.close())
	})
	dialog.querySelector('[data-reset-all]').addEventListener('click', async () => {
		if (await modal.confirm({message: Locale.get('ui.resetAllConfirm'), okText: Locale.get('ui.reset'), danger: true})) resetAll()
	})
	// dialog.addEventListener('click', e => {
	//	 if (e.target === dialog) dialog.close()
	// })

	document.body.appendChild(dialog)
	return dialog
}

// Кнопка «Сбросить {раздел}» в заголовке раздела, справа. Клик не сворачивает раздел.
function sectionReset(title, reset) {
	const btn = smallButton(Locale.get('ui.resetSection', {section: title.toLowerCase()}), e => {
		e.preventDefault()
		e.stopPropagation()
		reset()
		refresh()
	})
	btn.classList.add('st-section-reset')
	return btn
}

function resetAll() {
	allSettings().forEach(s => s.clear())
	;[STORAGE_KEYS.SETTINGS, STORAGE_KEYS.FAST_MODE].forEach(k => localStore.remove(k))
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
	Locale.apply()
	injectStyle()
	restoreTheme()
	// ручные цвета, заданные до появления временной темы, переносятся в неё
	const old = themeStore.read()
	if (COLOR_KEYS.some(k => k in old)) {
		const colors = snapshotColors()
		tempStore.write({type: themeType(colors), colors, base: {...colors}})
		clearOverrides()
		themeStore.write({...themeStore.read(), theme: 'temp'})
		showCss(themeCss(tempStore.read()))
	}
	document.querySelectorAll('main details').forEach(animateSection)

	const dialog = buildModal()
	refresh()

	document.querySelectorAll('[data-open-settings]').forEach(b => {
		b.classList.add('gear')
		b.setAttribute('aria-label', Locale.get('settings.title'))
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
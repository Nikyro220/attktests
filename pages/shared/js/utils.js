// Общие утилиты проекта.
// Перемешивание и случайные числа включают shuffle, randomSeed и mulberry32.
// Доступ к DOM и режимам анимации включает byId и animOn.
// Время и текст включают debounce, formatClock, formatDHMS, escapeHtml и highlight.
// Хранилище с защитой от ошибок включает readJSON, writeJSON, removeKey, isReload, Store, localStore и sessionStore.
// Перевод цветов между HEX, RGB и HSL включает hexToRgb, rgbToHex, rgbaToHex, rgbToHsl и hslToRgb.

import { MS, pad2 } from '/shared/js/shared.js'

export function shuffle(arr, rng = Math.random) {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
}

export function randomSeed() {
    return Math.floor(Math.random() * 1_000_000)
}

export function mulberry32(a) {
    return function () {
        a |= 0
        a = (a + 0x6D2B79F5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

export const byId = id => document.getElementById(id)

export const animOn = key => document.documentElement.classList.contains('anim-' + key)

export function debounce(fn, ms) {
    let t
    return (...args) => {
        clearTimeout(t)
        t = setTimeout(() => fn(...args), ms)
    }
}

export function formatClock(sec) {
    return [sec / 3600, (sec % 3600) / 60, sec % 60]
        .map(n => pad2(Math.floor(n)))
        .join(':')
}

export function formatDHMS(ms) {
    const d = Math.floor(ms / MS.DAY)
    const h = Math.floor((ms % MS.DAY) / MS.HOUR)
    const m = Math.floor((ms % MS.HOUR) / MS.MINUTE)
    const s = Math.floor((ms % MS.MINUTE) / MS.SECOND)
    return `${d}д ${h}ч ${m}м ${s}с`
}

const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => HTML_ESC[c])

function mergeRanges(ranges) {
    const sorted = [...ranges].sort((a, b) => a[0] - b[0])
    const merged = []
    for (const [s, e] of sorted) {
        const last = merged[merged.length - 1]
        if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e)
        else merged.push([s, e])
    }
    return merged
}

export function highlight(text, ranges) {
    if (!ranges?.length) return escapeHtml(text)
    let out = ''
    let pos = 0
    for (const [s, e] of mergeRanges(ranges)) {
        out += escapeHtml(text.slice(pos, s)) + `<mark>${escapeHtml(text.slice(s, e + 1))}</mark>`
        pos = e + 1
    }
    return out + escapeHtml(text.slice(pos))
}

export function readJSON(key, fallback = null, store = localStorage) {
    try {
        const raw = store.getItem(key)
        return raw == null ? fallback : JSON.parse(raw)
    } catch {
        return fallback
    }
}

export function writeJSON(key, value, store = localStorage) {
    try { store.setItem(key, JSON.stringify(value)) } catch {}
}

export function removeKey(key, store = localStorage) {
    try { store.removeItem(key) } catch {}
}

export function isReload() {
    const nav = performance.getEntriesByType?.('navigation')?.[0]
    if (nav) return nav.type === 'reload'
    return performance.navigation?.type === 1
}
export class Store {
	constructor(getBackend = () => localStorage) {
		this.getBackend = getBackend
	}

	get(key) {
		try {
			return this.getBackend().getItem(key)
		} catch {
			return null
		}
	}

	set(key, value) {
		try {
			this.getBackend().setItem(key, value)
		} catch {}
	}

	remove(key) {
		try {
			this.getBackend().removeItem(key)
		} catch {}
	}

	json(key, fallback = {}) {
		try {
			return JSON.parse(this.get(key)) ?? fallback
		} catch {
			return fallback
		}
	}

	setJson(key, value) {
		this.set(key, JSON.stringify(value))
	}
}

export const localStore = new Store(() => localStorage)
export const sessionStore = new Store(() => sessionStorage)

// ---------- Цвет: перевод между HEX, RGB и HSL ----------

export function hexToRgb(hex) {
	return {
		r: parseInt(hex.slice(1, 3), 16),
		g: parseInt(hex.slice(3, 5), 16),
		b: parseInt(hex.slice(5, 7), 16)
	}
}

export function rgbToHex({r, g, b}) {
	return '#' + [r, g, b].map(n => Math.round(n).toString(16).padStart(2, '0')).join('')
}

export function rgbaToHex({r, g, b, a}) {
	const alpha = a < 1 ? Math.round(clamp(a, 0, 1)*255).toString(16).padStart(2, '0') : ''
	return rgbToHex({r, g, b}) + alpha
}

export function rgbToHsl({r, g, b}) {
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

export function hslToRgb({h, s, l}) {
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

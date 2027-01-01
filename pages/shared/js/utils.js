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

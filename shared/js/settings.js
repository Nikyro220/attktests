(() => {
    const STORAGE_KEY = 'siteSettings'
    const root = document.documentElement

    const CONFIG = [
        { key: 'accent', label: 'Акцентный цвет', cssVar: '--accent-color', type: 'color' },
        { key: 'hue', label: 'Оттенок темы', cssVar: '--hue', type: 'range', min: 0, max: 360, step: 1, unit: '' },
        { key: 'accentSat', label: 'Насыщенность акцента', cssVar: '--accent-sat', type: 'range', min: 0, max: 100, step: 1, unit: '%', also: [{ cssVar: '--neutral-sat', factor: 0.4, unit: '%' }] },
        { key: 'accentL', label: 'Яркость акцента', cssVar: '--accent-l', type: 'range', min: 30, max: 85, step: 1, unit: '%' },
        { key: 'bgL', label: 'Яркость фона', cssVar: '--l-bg', type: 'range', min: 4, max: 40, step: 1, unit: '%' },
        { key: 'containerL', label: 'Яркость карточки', cssVar: '--l-container', type: 'range', min: 8, max: 45, step: 1, unit: '%' },
        { key: 'fontSize', label: 'Размер шрифта', cssVar: '--base-font-size', type: 'range', min: 0.8, max: 1.5, step: 0.05, unit: 'em' },
        { key: 'h1', label: 'Размер заголовка h1', cssVar: '--h1-size', type: 'range', min: 1.2, max: 3, step: 0.1, unit: 'em' },
        { key: 'h2', label: 'Размер заголовка h2', cssVar: '--h2-size', type: 'range', min: 1, max: 2.5, step: 0.1, unit: 'em' },
        { key: 'correctHue', label: 'Оттенок: правильно', cssVar: '--correct-hue', type: 'range', min: 0, max: 360, step: 1, unit: '' },
        { key: 'wrongHue', label: 'Оттенок: неправильно', cssVar: '--wrong-hue', type: 'range', min: 0, max: 360, step: 1, unit: '' },
        { key: 'unsureHue', label: 'Оттенок: одинаковые правильные ответы', cssVar: '--unsure-hue', type: 'range', min: 0, max: 360, step: 1, unit: '' }
    ]

    const THEME_KEYS = ['hue', 'accentSat', 'accentL']
    const accentCfg = CONFIG[0]
    const defaults = {}
    const controls = {}
    let saved = {}

    function byKey(k) {
        return CONFIG.find(c => c.key === k)
    }

    function rgbToHex(rgb) {
        const m = rgb.match(/[\d.]+/g)
        if (!m || m.length < 3) return '#8a7ad6'
        return '#'+m.slice(0, 3).map(n => Math.round(parseFloat(n)).toString(16).padStart(2, '0')).join('')
    }

    function hexToHsl(hex) {
        const r = parseInt(hex.slice(1, 3), 16)/255
        const g = parseInt(hex.slice(3, 5), 16)/255
        const b = parseInt(hex.slice(5, 7), 16)/255
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const l = (max+min)/2
        const d = max-min
        let h = 0
        let s = 0
        if (d) {
            s = d/(1-Math.abs(2*l-1))
            if (max === r) h = ((g-b)/d)%6
            else if (max === g) h = (b-r)/d+2
            else h = (r-g)/d+4
            h *= 60
            if (h < 0) h += 360
        }
        return { h: Math.round(h), s: Math.round(s*100), l: Math.round(l*100) }
    }

    function computedAccentHex() {
        const probe = document.createElement('div')
        probe.style.color = 'var(--accent-color)'
        probe.style.display = 'none'
        document.body.appendChild(probe)
        const rgb = getComputedStyle(probe).color
        probe.remove()
        return rgbToHex(rgb)
    }

    function clearVars(c) {
        root.style.removeProperty(c.cssVar)
        ;(c.also || []).forEach(a => root.style.removeProperty(a.cssVar))
    }

    function readDefaults() {
        CONFIG.forEach(clearVars)
        const accentHex = computedAccentHex()
        const cs = getComputedStyle(root)
        CONFIG.forEach(c => {
            defaults[c.key] = c.type === 'color' ? accentHex : String(parseFloat(cs.getPropertyValue(c.cssVar)))
        })
    }

    function load() {
        try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {} } catch (e) { saved = {} }
        delete saved[accentCfg.key]
    }

    function persist() {
        try {
            if (Object.keys(saved).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
            else localStorage.removeItem(STORAGE_KEY)
        } catch (e) {}
    }

    function apply(c) {
        if (c.type === 'color') return
        const has = c.key in saved
        if (has) root.style.setProperty(c.cssVar, saved[c.key] + c.unit)
        else root.style.removeProperty(c.cssVar)
        ;(c.also || []).forEach(a => {
            if (has) root.style.setProperty(a.cssVar, (parseFloat(saved[c.key])*a.factor).toFixed(1) + a.unit)
            else root.style.removeProperty(a.cssVar)
        })
    }

    function refreshControl(c) {
        const ctl = controls[c.key]
        if (c.type === 'color') {
            const hex = computedAccentHex()
            ctl.input.value = hex
            ctl.output.textContent = hex
            ctl.reset.disabled = !THEME_KEYS.some(k => k in saved)
            return
        }
        const value = c.key in saved ? saved[c.key] : defaults[c.key]
        ctl.input.value = value
        ctl.output.textContent = value + c.unit
        ctl.reset.disabled = !(c.key in saved)
    }

    function refreshAll() {
        CONFIG.forEach(refreshControl)
    }

    function setValue(c, value) {
        if (value === defaults[c.key]) delete saved[c.key]
        else saved[c.key] = value
        apply(c)
        refreshAll()
        persist()
    }

    function setAccentFromColor(hex) {
        const { h, s, l } = hexToHsl(hex)
        const values = { hue: h, accentSat: s, accentL: Math.min(85, Math.max(30, l)) }
        Object.entries(values).forEach(([k, v]) => {
            const str = String(v)
            if (str === defaults[k]) delete saved[k]
            else saved[k] = str
            apply(byKey(k))
        })
        CONFIG.forEach(c => { if (c.type !== 'color') refreshControl(c) })
        const ctl = controls[accentCfg.key]
        ctl.output.textContent = hex
        ctl.reset.disabled = !THEME_KEYS.some(k => k in saved)
        persist()
    }

    function resetOne(c) {
        if (c.type === 'color') THEME_KEYS.forEach(k => { delete saved[k]; apply(byKey(k)) })
        else { delete saved[c.key]; apply(c) }
        refreshAll()
        persist()
    }

    function resetAll() {
        saved = {}
        CONFIG.forEach(apply)
        refreshAll()
        persist()
    }

    function injectStyle() {
        const style = document.createElement('style')
        style.textContent = `
            .st-dialog {
                width: calc(100% - 2em); max-width: 480px; max-height: 90vh; overflow-y: auto;
                padding: 1.5em; box-sizing: border-box; border-radius: 2px;
                background-color: var(--container-color); color: var(--text-color);
                border: 1px solid var(--border-color); box-shadow: 0 10px 40px var(--shadow-color);
                font-family: inherit;
            }
            .st-dialog::backdrop { background: rgb(0 0 0 / 0.6); }
            .st-head, .st-label, .st-foot { display: flex; align-items: center; justify-content: space-between; gap: 0.8em; }
            .st-body { display: flex; flex-direction: column; gap: 1em; margin: 1em 0; }
            .st-row { display: flex; flex-direction: column; gap: 0.4em; }
            .st-label output { color: var(--text-muted-color); font-size: 0.85em; margin-left: auto; }
            .st-row input[type="range"] { width: 100%; accent-color: var(--accent-color); }
            .st-row input[type="color"] { width: 100%; height: 2.2em; padding: 0; background: none; border: 1px solid var(--border-color); cursor: pointer; }
            .st-small { width: auto; padding: 0.3em 0.8em; font-size: 0.85em; }
            .st-small:disabled { opacity: 0.4; cursor: default; }
            .st-preview { display: flex; flex-direction: column; gap: 0.6em; padding: 1em; background-color: var(--bg-color); border: 1px solid var(--border-color); }
            .st-preview > * { margin: 0; }
            .st-chip { padding: 0.4em 0.75em; border: 1px solid; border-radius: 2px; }
            .st-chip.ok { background-color: var(--correct-bg-color); border-color: var(--correct-border-color); color: var(--correct-text-color); }
            .st-chip.bad { background-color: var(--wrong-bg-color); border-color: var(--wrong-border-color); color: var(--wrong-text-color); }
            .st-chip.unsure { background-color: var(--unsure-bg-color); border-color: var(--unsure-border-color); color: var(--unsure-text-color); }
            .st-chip.neutral { background-color: var(--element-color); border-color: var(--border-color); }
        `
        document.head.appendChild(style)
    }

    function buildDialog() {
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
        CONFIG.forEach(c => {
            const row = document.createElement('div')
            row.className = 'st-row'
            row.innerHTML = `
                <div class="st-label">
                    <span>${c.label}</span>
                    <output></output>
                    <button type="button" class="st-small secondary">Сбросить</button>
                </div>
                <input type="${c.type}" ${c.type === 'range' ? `min="${c.min}" max="${c.max}" step="${c.step}"` : ''}>
            `
            const input = row.querySelector('input')
            const output = row.querySelector('output')
            const reset = row.querySelector('button')

            if (c.type === 'range') input.style.touchAction = 'pan-y'

            input.addEventListener('input', () => {
                if (c.type === 'color') setAccentFromColor(input.value)
                else setValue(c, input.value)
            })
            reset.addEventListener('click', () => resetOne(c))

            controls[c.key] = { input, output, reset }
            body.appendChild(row)
        })

        dialog.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => dialog.close()))
        dialog.querySelector('[data-reset-all]').addEventListener('click', resetAll)
        dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close() })

        document.body.appendChild(dialog)
        return dialog
    }

    function init() {
        readDefaults()
        load()
        injectStyle()
        CONFIG.forEach(apply)
        const dialog = buildDialog()
        refreshAll()

        window.openSettings = () => dialog.showModal()
        document.addEventListener('click', e => {
            const btn = e.target.closest('[data-open-settings]')
            if (btn) {
                e.preventDefault()
                // CHANGED: шестерёнка проворачивается перед открытием
                const still = matchMedia('(prefers-reduced-motion: reduce)').matches
                if (!still) btn.querySelector('svg')?.animate({ transform: ['rotate(0deg)', 'rotate(180deg)'] }, { duration: 450, easing: 'cubic-bezier(.34,1.56,.64,1)' })
                setTimeout(() => dialog.open || dialog.showModal(), still ? 0 : 280)
            }
        })
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
    else init()
})()
// CHANGED: фон, шрифт, скругление, таймер и секции настроек
(() => {
    const DEF = { bg: 'live', solid: '#080a1a', g1: '#59a5ff', g2: '#8b7bff', g3: '#ff5f9e', fx: true, speed: 18, radius: 2, font: 'onest' }
    const FONTS = { onest: "'Onest',system-ui,sans-serif", system: 'system-ui,sans-serif', serif: 'Georgia,serif', mono: 'ui-monospace,Consolas,monospace' }
    const get = k => { try { return localStorage.getItem(k) } catch (e) { return null } }
    const set = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} }
    const root = document.documentElement
    let s = { ...DEF }
    try { Object.assign(s, JSON.parse(get('siteLook'))) } catch (e) {}

    function apply() {
        Object.assign(root.dataset, { bg: s.bg, fx: s.fx ? 1 : 0, font: s.font })
        const vars = { solid: s.solid, g1: s.g1, g2: s.g2, g3: s.g3, speed: s.speed + 's', radius: s.radius + 'px', font: FONTS[s.font] }
        for (const k in vars) root.style.setProperty('--' + k, vars[k])
        if (s.bg === 'solid' && s.solid === DEF.solid) root.style.removeProperty('--solid')
    }
    if (!FONTS[s.font]) s.font = DEF.font
    apply()

    // CHANGED: кнопка-шестерёнка
    const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="url(#gg)" aria-hidden="true"><linearGradient id="gg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="24" y2="24"><stop style="stop-color:var(--g1)"/><stop offset="1" style="stop-color:var(--g3)"/></linearGradient><circle cx="12" cy="12" r="9" stroke-width="3.5" stroke-dasharray="3.53"/><circle cx="12" cy="12" r="6" stroke-width="3"/></svg>'

    function init() {
        document.querySelectorAll('[data-open-settings]').forEach(b => {
            b.innerHTML = GEAR
            b.classList.add('gear')
            b.setAttribute('aria-label', 'Настройки')
        })
        const body = document.querySelector('.st-body')
        if (!body) return
        const sec = (title, html, open) => {
            const d = document.createElement('details')
            d.className = 'st-sec'
            d.open = !!open
            d.innerHTML = `<summary>${title}</summary>${html}`
            return d
        }
        const color = (n, t) => `<label>${t}<input type="color" name="${n}"></label>`
        const look = sec('Фон и оформление', `
            <label>Фон<select name="bg"><option value="solid">Одноцветный</option><option value="static">Статичный градиент</option><option value="live">Анимированный</option></select></label>
            <div class="st-colors">${color('solid', 'Фон')}${color('g1', 'Цвет 1')}${color('g2', 'Цвет 2')}${color('g3', 'Цвет 3')}</div>
            <label><input type="checkbox" name="fx"> Переливы заголовков, кнопок и обводки</label>
            <label>Скорость фона (сек)<input type="range" name="speed" min="6" max="40"></label>
            <label>Шрифт<select name="font"><option value="onest">Onest (Starfall)</option><option value="system">Системный</option><option value="serif">С засечками</option><option value="mono">Моноширинный</option></select></label>
            <label>Скругление углов<input type="range" name="radius" min="0" max="24"></label>`, true)
        const colors = sec('Цвета и размеры', '')
        colors.append(...body.children, document.querySelector('.st-preview'))
        const num = (n, t, max) => `<label>${t}<input type="number" name="${n}" min="0" max="${max}" inputmode="numeric"></label>`
        const exam = sec('Экзамен и таймер', `
            <div class="st-time">${num('h', 'Часы', 99)}${num('m', 'Минуты', 59)}${num('sec', 'Секунды', 59)}</div>
            <label><input type="checkbox" name="inf"> inf — без ограничения времени</label>
            <p class="muted-color small">При 00:00:00 ответы блокируются и экзамен завершается. Новое время действует со следующей попытки. 00:00:00 в полях = 45 минут.</p>`)
        const other = sec('Прочее', '<label><input type="checkbox" name="fast"> Быстрее показывать новый вопрос</label>')
        body.append(look, exam, colors, other)

        const field = n => body.querySelector(`[name="${n}"]`)
        function fill() {
            for (const k in DEF) field(k)[k === 'fx' ? 'checked' : 'value'] = s[k]
            const t = parseInt(get('examTime')) || 2700
            field('h').value = Math.floor(t / 3600)
            field('m').value = Math.floor(t % 3600 / 60)
            field('sec').value = t % 60
            field('inf').checked = get('examInf') !== 'false'
            field('fast').checked = get('fastMode') === 'true'
        }
        fill()

        body.addEventListener('input', e => {
            const { name, value, checked } = e.target
            if (name in DEF) {
                s[name] = name === 'fx' ? checked : value
                set('siteLook', JSON.stringify(s))
                apply()
            } else if (['h', 'm', 'sec'].includes(name)) {
                const v = (n, max) => Math.min(max, Math.max(0, parseInt(field(n).value) || 0))
                set('examInf', false)
                field('inf').checked = false
                set('examTime', v('h', 99) * 3600 + v('m', 59) * 60 + v('sec', 59) || 2700)
            } else if (name === 'inf') set('examInf', checked)
            else if (name === 'fast') {
                set('fastMode', checked)
                const box = document.getElementById('fastMode')
                if (box) box.checked = checked
            }
        })
        document.addEventListener('click', e => { if (e.target.closest('[data-open-settings]')) fill() })
        document.querySelector('[data-reset-all]').addEventListener('click', () => {
            try { ['siteLook', 'examTime', 'examInf', 'fastMode'].forEach(k => localStorage.removeItem(k)) } catch (e) {}
            s = { ...DEF }
            apply()
            fill()
        })
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
    else init()
})()

// Выполняется синхронно в конце <head>, до первой отрисовки страницы (скрипт блокирует отрисовку).
// Применяет тему, размеры, шрифт и анимации из прошлого визита, чтобы не было вспышки стандартного вида.
// Обычный (не module) скрипт: модули выполняются уже после отрисовки.
// Ключи совпадают с settings.js (STORAGE_KEYS, themeStore, FontPicker, SIZES из themeRange).
(function () {
    var root = document.documentElement

    function raw(key) {
        try { return localStorage.getItem(key) } catch (e) { return null }
    }

    function stored(key) {
        try { return JSON.parse(raw(key)) || {} } catch (e) { return {} }
    }

    // Тема: готовый CSS с цветами. settings.js потом переиспользует этот же <style>.
    // <style id="theme-boot"> стоит в HTML после всех <link>, поэтому тема перекрывает colors.css и shared.css
    var css = raw('themeCss_v2')
    if (css) {
        var style = document.getElementById('theme-boot')
        if (!style) {
            style = document.createElement('style')
            style.id = 'theme-boot'
            document.head.appendChild(style)
        }
        style.textContent = css
    }

    // Размеры: [ключ в settings_v2, CSS-переменная, единица, значение по умолчанию].
    // Умолчания совпадают с вызовами sizeRange / themeRange в settings.js. Без них до загрузки
    // модуля страница показывала бы значения из CSS, а не те, что настройки вернут по умолчанию.
    var SIZES = [
        ['fontSize', '--base-font-size', 'em', 1],
        ['h1', '--h1-size', 'em', 1.8],
        ['h2', '--h2-size', 'em', 1.3],
        ['lineHeight', '--line-height', '', 1.2],
        ['cardWidth', '--card-width', 'px', 600],
        ['radius', '--radius', 'px', 2],
        ['borderWidth', '--border-width', 'px', 1],
        ['modalWidth', '--modal-width', '%', 35],
        ['dim', '--dim', '%', 35],
        ['animSpeed', '--anim-speed', '', 1],
        ['delay', '--answer-delay', 's', 3]
    ]
    var s = stored('settings_v2')
    SIZES.forEach(function (item) {
        var value = item[0] in s ? s[item[0]] : item[3]
        root.style.setProperty(item[1], Math.max(0, value) + item[2])
    })

    // Шрифт: встроенные и свои шрифты из ui.js. Свои загружаются позже, до этого будет запасной.
    var FONTS = { onest: "'Onest', sans-serif", unbounded: "'Unbounded', sans-serif" }
    var font = s.font || ''
    var family = FONTS[font] || (font.indexOf('custom:') === 0 ? "'" + font.slice(7) + "', sans-serif" : null)
    if (family) {
        root.style.setProperty('--font-main', family)
        root.classList.add('font-custom')
    }

    // Анимации: сохранены только отличия от умолчаний, поэтому классы on/off берём из anim2.*
    try {
        for (var i = 0; i < localStorage.length; i++) {
            var key = localStorage.key(i)
            if (key.indexOf('anim2.') !== 0) continue
            var name = key.slice(6)
            var on = localStorage.getItem(key) === 'on'
            root.classList.add(on ? 'anim-' + name : 'no-anim-' + name)
        }
    } catch (e) { /* localStorage недоступен: остаётся стандартный вид */ }
})()

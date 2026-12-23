import { QuestionModule } from '/shared/js/questions.js'
import { STORAGE, PATHS, INFINITE_COUNT, INFINITY_SYMBOL } from '/shared/js/shared.js'
import { byId, escapeHtml, readJSON, writeJSON } from '/shared/js/utils.js'

const ALL = 'all'
const id = new URLSearchParams(location.search).get('id')
const storageKey = STORAGE.SUBJECTS_PREFIX + id

const subjects = byId('subjects')
const countSelect = byId('countSelect')
const customCount = byId('customCount')
const timeSelect = byId('timeSelect')
const customTime = byId('customTime')
const form = byId('testForm')

const typeBoxes = () => [...document.querySelectorAll('input[name="types"]')]
const allBox = () => document.querySelector(`input[name="types"][value="${ALL}"]`)
const checkedTypes = () => typeBoxes().filter(cb => cb.checked).map(cb => cb.value)

function saveState() {
    writeJSON(storageKey, {
        checked: checkedTypes(),
        countVal: countSelect.value,
        customVal: customCount.value,
        timeVal: timeSelect.value,
        customTimeVal: customTime.value
    })
}

function bindCustom(select, custom) {
    const sync = focus => {
        custom.hidden = select.value !== 'custom'
        if (focus && !custom.hidden) custom.focus()
    }
    select.addEventListener('change', () => {
        sync(true)
        saveState()
    })
    custom.addEventListener('input', saveState)
    return sync
}

const syncCount = bindCustom(countSelect, customCount)
const syncTime = bindCustom(timeSelect, customTime)

function restoreSelects() {
    const saved = readJSON(storageKey)
    if (!saved) return

    if (saved.countVal) {
        countSelect.value = saved.countVal
        customCount.value = saved.customVal ?? customCount.value
    }
    if (saved.timeVal) {
        timeSelect.value = saved.timeVal
        customTime.value = saved.customTimeVal ?? customTime.value
    }
    syncCount(false)
    syncTime(false)
}

function renderSubjects(group) {
    subjects.insertAdjacentHTML('beforeend', group.types().map(({ type, count }) => `
        <div class="row clickable element-bg regular-border">
            <input type="checkbox" name="types" value="${escapeHtml(type)}">
            <span>${escapeHtml(type)} (${count} вопросов)</span>
        </div>`).join(''))
}

function initCheckboxes() {
    const allCb = allBox()
    const others = typeBoxes().filter(cb => cb.value !== ALL)

    const saved = readJSON(storageKey)
    if (saved?.checked) {
        const set = new Set(saved.checked)
        others.forEach(cb => { cb.checked = set.has(cb.value) })
    } else {
        others.forEach(cb => { cb.checked = true })
    }
    allCb.checked = others.every(cb => cb.checked)

    allCb.addEventListener('change', () => {
        others.forEach(cb => { cb.checked = allCb.checked })
        saveState()
    })

    others.forEach(cb => cb.addEventListener('change', () => {
        allCb.checked = others.every(c => c.checked)
        saveState()
    }))
}

// Клик по всей строке переключает чекбокс
subjects.addEventListener('click', e => {
    const row = e.target.closest('.row')
    if (!row || !subjects.contains(row) || e.target.type === 'checkbox') return

    const cb = row.querySelector('input[type="checkbox"]')
    cb.checked = !cb.checked
    cb.dispatchEvent(new Event('change', { bubbles: true }))
})

const resolveValue = (select, custom) => select.value === 'custom' ? custom.value : select.value

form.addEventListener('submit', e => {
    e.preventDefault()
    saveState()

    const themes = allBox().checked ? [ALL] : checkedTypes().filter(v => v !== ALL)

    const rawCount = resolveValue(countSelect, customCount)
    const count = rawCount === INFINITY_SYMBOL ? String(INFINITE_COUNT) : rawCount
    const time = resolveValue(timeSelect, customTime)

    const query = new URLSearchParams({ id, count, time })
    themes.forEach(t => query.append('themes', t))

    location.href = '/test/?' + query
})

byId('quitBtn').addEventListener('click', () => {
    location.href = '/'
})

restoreSelects()

new QuestionModule(id, { basePath: PATHS.JSON_ROOT }).load()
    .then(group => {
        renderSubjects(group)
        initCheckboxes()
    })
    .catch(err => console.error('Ошибка:', err))
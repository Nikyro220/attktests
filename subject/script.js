const params = new URLSearchParams(window.location.search);
const id = params.get('id');
const storageKey = 'subjects_' + id;

const subjects = document.getElementById('subjects');
const countSelect = document.getElementById('countSelect');
const customInput = document.getElementById('customCount');
const form = document.getElementById('testForm');

function getSaved() {
    return JSON.parse(localStorage.getItem(storageKey) || 'null');
}

function saveState() {
    const checked = Array.from(document.querySelectorAll('input[name="types"]:checked'))
        .map(cb => cb.value);
    localStorage.setItem(storageKey, JSON.stringify({
        checked,
        countVal: countSelect.value,
        customVal: customInput.value
    }));
}

function toggleRow(row, event) {
    if (event.target.type === 'checkbox') return;
    const cb = row.querySelector('input[type="checkbox"]');
    cb.checked = !cb.checked;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
}

function restoreCount() {
    const saved = getSaved();
    if (saved) {
        countSelect.value = saved.countVal;
        if (saved.countVal === 'custom') {
            customInput.hidden = false;
            customInput.value = saved.customVal;
        }
    }
}

function renderSubjects(json) {
    const unique = {};
    json.forEach(e => {
        unique[e.type] = unique[e.type] || { type: e.type, count: 0 };
        unique[e.type].count++;
    });

    subjects.insertAdjacentHTML('beforeend', Object.values(unique).map(el => `
        <div class="row clickable element-bg regular-border">
            <input type="checkbox" name="types" value="${el.type}">
            <span>${el.type} (${el.count} вопросов)</span>
        </div>`).join(''));
}

function initCheckboxes() {
    const allCheckbox = document.querySelector('input[name="types"][value="all"]');
    const others = Array.from(document.querySelectorAll('input[name="types"]:not([value="all"])'));

    const saved = getSaved();
    if (saved && saved.checked) {
        const savedSet = new Set(saved.checked);
        others.forEach(cb => cb.checked = savedSet.has(cb.value));
        allCheckbox.checked = others.every(cb => cb.checked);
    } else {
        allCheckbox.checked = true;
        others.forEach(cb => cb.checked = true);
    }

    allCheckbox.addEventListener('change', () => {
        others.forEach(cb => cb.checked = allCheckbox.checked);
        saveState();
    });

    others.forEach(cb => {
        cb.addEventListener('change', () => {
            allCheckbox.checked = others.every(ch => ch.checked);
            saveState();
        });
    });
}

subjects.addEventListener('click', e => {
    const row = e.target.closest('.row');
    if (row && subjects.contains(row)) toggleRow(row, e);
});

countSelect.addEventListener('change', () => {
    const isCustom = countSelect.value === 'custom';
    customInput.hidden = !isCustom;
    if (isCustom) customInput.focus();
    saveState();
});

customInput.addEventListener('input', saveState);

document.getElementById('quitBtn').addEventListener('click', () => {
    location.href = '../';
});

form.addEventListener('submit', e => {
    e.preventDefault();
    saveState();

    const allCheckbox = document.querySelector('input[name="types"][value="all"]');
    let themes = 'all';

    if (!allCheckbox.checked) {
        themes = Array.from(document.querySelectorAll('input[name="types"]:checked'))
            .map(cb => cb.value)
            .filter(v => v !== 'all')
            .join(',');
    }

    const count = countSelect.value === 'custom'
        ? customInput.value
        : (countSelect.value === '\u221e' ? '999999' : countSelect.value);

    location.href = '../test/?' + new URLSearchParams({ id, count, themes });
});

restoreCount();

fetch('../src/json/' + id + '.json')
    .then(r => r.json())
    .then(json => {
        renderSubjects(json);
        initCheckboxes();
    })
    .catch(err => console.error('Ошибка:', err));
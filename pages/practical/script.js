import {
    generateTables, buildDb, dumpSql, buildXlsx, runQueries, fileName,
} from './sample-db.js';

const DATA_URL = '/src/json/PM04ROPRAC.json';
let settings = {};

// Вкладки билета в одну строку. Задание — текст; остальные — формат файла:
// пояснение, ответ и кнопка скачивания.
const TABS = [
    { id: 'task', label: 'Задание', kind: 'task' },
    { id: 'access', label: 'Access', kind: 'file', ext: 'xlsx', howto: 'access' },
    { id: 'sqlite', label: 'SQLite', kind: 'file', ext: 'db', howto: 'sqlite' },
    { id: 'sql', label: 'SQL', kind: 'file', ext: 'sql', howto: 'sql' },
];

const MIME = {
    db: 'application/vnd.sqlite3',
    sql: 'application/sql',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

// Тяжёлые библиотеки подгружаются только при первом обращении к файлу.
let sqlPromise = null;
function loadSql() {
    if (!sqlPromise) {
        sqlPromise = window.initSqlJs({
            locateFile: (f) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${f}`,
        });
    }
    return sqlPromise;
}

function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
        s.onload = () => resolve(window.XLSX);
        s.onerror = () => reject(new Error('не удалось загрузить SheetJS'));
        document.head.append(s);
    });
}

function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'onclick') node.addEventListener('click', v);
        else node.setAttribute(k, v);
    }
    for (const child of children) node.append(child);
    return node;
}

function download(bytes, name, mime) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Таблицы, база и результаты билета считаются один раз и кэшируются.
const cache = new Map();
async function prepare(ticket) {
    if (cache.has(ticket.number)) return cache.get(ticket.number);
    const SQL = await loadSql();
    const tables = generateTables(ticket, settings);
    const db = buildDb(SQL, ticket, tables);
    const results = runQueries(db, ticket.queries);
    const prepared = { tables, db, results };
    cache.set(ticket.number, prepared);
    return prepared;
}

async function makeFile(ticket, ext) {
    if (ext === 'sql') {
        const { tables } = await prepare(ticket);
        return dumpSql(ticket, tables);
    }
    if (ext === 'xlsx') {
        const { tables } = await prepare(ticket);
        return buildXlsx(await loadXlsx(), tables);
    }
    const { db } = await prepare(ticket);
    return db.export();
}

function previewTable(q) {
    if (!q.rows_total) {
        return el('p', { class: 'muted-color', text: 'Запрос не вернул строк.' });
    }
    const thead = el('thead', {}, [el('tr', {}, q.columns.map(c => el('th', { text: c })))]);
    const tbody = el('tbody', {}, q.preview.map(row =>
        el('tr', {}, row.map(v => el('td', { text: v === null ? 'NULL' : String(v) })))
    ));
    const shown = q.rows_total > q.preview.length
        ? `Показаны первые ${q.preview.length} из ${q.rows_total} строк.`
        : `Строк: ${q.rows_total}.`;
    return el('div', { class: 'stack gap-sm' }, [
        el('div', { class: 'preview-wrap' }, [el('table', {}, [thead, tbody])]),
        el('p', { class: 'muted-color small', text: shown }),
    ]);
}

function taskPanel(ticket) {
    return el('div', { class: 'stack gap-sm' }, [
        el('p', { text: ticket.task }),
        el('p', { class: 'muted-color', text: ticket.tables_line }),
        el('ol', {}, ticket.queries_task.map(q => el('li', { text: q }))),
    ]);
}

// Ответ для формата: запросы в его синтаксисе и результаты. Результаты считаются при первом показе
// (запросы выполняются на той же базе, поэтому результаты одинаковы для всех форматов).
function answerBlock(ticket, format) {
    const holder = el('div', { class: 'stack gap-md' }, [el('p', { class: 'muted-color', text: 'Выполняем запросы…' })]);
    const queries = ticket.answers[format];
    const node = el('div', { class: 'stack gap-md' }, [
        ...(ticket.note ? [el('p', { class: 'note', text: ticket.note })] : []),
        el('h3', { class: 'accent-color', text: 'Ответ' }),
        ...queries.flatMap((q, i) => [
            el('p', { text: `Запрос ${i + 1}: ${q.task}` }),
            el('pre', {}, [el('code', { text: q.sql })]),
        ]),
        el('h3', { class: 'accent-color', text: 'Результаты' }),
        holder,
    ]);
    let loaded = false;
    const onShow = () => {
        if (loaded) return;
        loaded = true;
        prepare(ticket).then(({ results }) => {
            holder.replaceChildren(...results.flatMap((r, i) => [
                el('p', { text: `Запрос ${i + 1}` }),
                previewTable(r),
            ]));
        }).catch((err) => {
            holder.replaceChildren(el('p', { class: 'error', text: `Ошибка выполнения: ${err.message}` }));
            console.error(err);
        });
    };
    return { node, onShow };
}

// Панель формата: пояснение сверху, ответ посередине, кнопка скачивания внизу.
function filePanel(ticket, tab) {
    const steps = el('ol', { class: 'steps' }, ticket.howto[tab.howto].map(s => el('li', { text: s })));
    const answer = answerBlock(ticket, tab.howto);
    const button = el('button', {
        type: 'button',
        text: `Скачать .${tab.ext}`,
        onclick: async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
                const bytes = await makeFile(ticket, tab.ext);
                download(bytes, fileName(ticket, tab.ext), MIME[tab.ext]);
            } catch (err) {
                alert(`Не удалось создать файл: ${err.message}`);
                console.error(err);
            } finally {
                btn.disabled = false;
            }
        },
    });
    const node = el('div', { class: 'stack gap-md' }, [
        el('h3', { class: 'accent-color', text: 'Как выполнить задание' }),
        steps,
        answer.node,
        el('div', { class: 'downloads' }, [button]),
    ]);
    return { node, onShow: answer.onShow };
}

function renderTicket(ticket) {
    const title = `Билет ${ticket.number}. ${ticket.subject}`;
    const bar = el('div', { class: 'tabs', role: 'tablist' });
    const panels = el('div', { class: 'tab-panels' });
    const items = [];

    for (const tab of TABS) {
        const built = tab.kind === 'task' ? { node: taskPanel(ticket) } : filePanel(ticket, tab);
        const panel = el('div', { class: 'tab-panel', role: 'tabpanel', hidden: '' }, [built.node]);
        const button = el('button', { type: 'button', role: 'tab', 'aria-selected': 'false', class: 'tab', text: tab.label });
        items.push({ button, panel, onShow: built.onShow });
        panels.append(panel);
        bar.append(button);
    }

    const select = (index) => {
        items.forEach((item, i) => {
            const active = i === index;
            item.button.setAttribute('aria-selected', String(active));
            item.button.classList.toggle('active', active);
            item.panel.hidden = !active;
        });
        items[index].onShow?.();
    };
    items.forEach((item, i) => item.button.addEventListener('click', () => select(i)));
    select(0);

    return el('details', { class: 'element-bg regular-border' }, [
        el('summary', { text: title }),
        el('div', { class: 'ticket-body' }, [bar, panels]),
    ]);
}

async function main() {
    const status = document.getElementById('status');
    const list = document.getElementById('tickets');
    try {
        const res = await fetch(DATA_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        settings = data.generator ?? {};
        status.textContent = `Билетов: ${data.tickets.length}. ${data.subject}.`;
        list.replaceChildren(...data.tickets.map(renderTicket));
    } catch (err) {
        status.textContent = 'Не удалось загрузить задания. Обновите страницу.';
        status.classList.add('error');
        console.error(err);
    }
}

main();

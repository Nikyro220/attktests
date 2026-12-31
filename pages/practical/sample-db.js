// Генерация файлов практического билета из JSON на лету.
// Ничего не хранится: из описания билета строятся данные, база SQLite,
// SQL-дамп и книга Excel. Модуль не зависит от DOM и работает и в браузере, и в Node.

const CYR_LETTERS = 'АВЕКМНОРСТУХ';
const VIN_CHARS = '0123456789ABCDEFGHJKLMNPRSTUVWXYZ';

// Детерминированный генератор случайных чисел (mulberry32): один и тот же билет
// всегда даёт одни и те же данные.
export function makeRng(seed) {
    let a = seed >>> 0;
    const next = () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
        float: next,
        int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
        pick: (arr) => arr[Math.floor(next() * arr.length)],
    };
}

const pad2 = (n) => String(n).padStart(2, '0');

const GENERATORS = {
    plate: (i, r) => `${r.int(100, 999)}${r.pick(CYR_LETTERS)}${r.pick(CYR_LETTERS)}${r.int(10, 99)}`,
    vin: (i, r) => Array.from({ length: 17 }, () => r.pick(VIN_CHARS)).join(''),
    flight_no: (i) => `KC-${100 + i}`,
    phone: (i, r) => `+7701${r.int(1000000, 9999999)}`,
    email: (i) => `client${i}@mail.ru`,
    passport: (i, r) => String(r.int(10000000, 99999999)),
    address: (i, r) => `ул. Примерная, д. ${i}, кв. ${r.int(1, 120)}`,
    status: (i, r) => r.pick(['new', 'in_progress', 'done']),
    method: (i, r) => r.pick(['Карта', 'Наличные', 'Перевод']),
    specialty: (i, r) => r.pick(['Терапевт', 'Хирург', 'Кардиолог', 'Невролог']),
    country: (i, r) => r.pick(['Россия', 'США', 'Франция', 'Великобритания', 'Казахстан']),
};

function cellValue(table, col, i, r, counts) {
    if (col.references) return r.int(1, counts[col.references]);
    if (col.values) return col.values[(i - 1) % col.values.length];
    if (col.gen) return GENERATORS[col.gen](i, r);
    switch (col.type) {
        case 'TEXT': return `${table.name} ${i}`;
        case 'INT': return r.int(col.min ?? 1, col.max ?? 10);
        case 'REAL': return Math.round((col.min + r.float() * (col.max - col.min)) * 100) / 100;
        case 'DATE': {
            const start = Date.parse(col.min);
            const days = Math.round((Date.parse(col.max) - start) / 86400000);
            const d = new Date(start + r.int(0, days) * 86400000);
            return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
        }
        default: throw new Error(`неизвестный тип ${col.type} в ${table.name}.${col.name}`);
    }
}

// Из большого списка возможных значений выбирает k штук (k берётся из настроек и
// ограничивается длиной списка), чтобы в каждой таблице было немного разных значений.
function pickSubset(values, cfg, r) {
    const min = cfg?.min ?? 5;
    const max = cfg?.max ?? 9;
    const k = Math.min(values.length, r.int(min, max));
    const pool = [...values];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(r.float() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, k);
}

// Строит все строки билета. Возвращает [{ name, columns, rows }] в порядке из JSON.
// settings — объект generator из JSON: { values_per_column: { min, max } }.
export function generateTables(ticket, settings = {}) {
    const r = makeRng(ticket.number);
    const counts = {};
    return ticket.tables.map((table) => {
        const columns = table.columns.map((c) => c.name);
        const effective = table.columns.map((c) =>
            c.values ? { ...c, values: pickSubset(c.values, settings.values_per_column, r) } : c
        );
        const rows = [];
        for (let i = 1; i <= table.rows; i++) {
            rows.push(effective.map((c) => cellValue(table, c, i, r, counts)));
        }
        counts[table.name] = table.rows;
        return { name: table.name, columns, rows };
    });
}

function columnSql(col) {
    if (col.references) return `${col.name} INTEGER REFERENCES "${col.references}"(id)`;
    return `${col.name} ${col.type}`;
}

export function createSql(table) {
    const parts = ['id INTEGER PRIMARY KEY', ...table.columns.map(columnSql)];
    return `CREATE TABLE "${table.name}" (\n    ${parts.join(',\n    ')}\n);`;
}

function sqlLiteral(v) {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number') return String(v);
    return `'${String(v).replace(/'/g, "''")}'`;
}

// SQL-дамп (.sql): CREATE + INSERT для каждой таблицы, работает в SQLite, MySQL и PostgreSQL.
export function dumpSql(ticket, tables) {
    const out = ['BEGIN TRANSACTION;'];
    for (const table of ticket.tables) {
        out.push(createSql(table));
        const data = tables.find((t) => t.name === table.name);
        for (const row of data.rows) {
            out.push(`INSERT INTO "${table.name}" (${data.columns.join(', ')}) VALUES (${row.map(sqlLiteral).join(', ')});`);
        }
    }
    out.push('COMMIT;');
    return out.join('\n') + '\n';
}

// База SQLite (.db) в памяти через sql.js. SQL — объект из initSqlJs().
export function buildDb(SQL, ticket, tables) {
    const db = new SQL.Database();
    db.run('PRAGMA foreign_keys = ON;');
    for (const table of ticket.tables) db.run(createSql(table));
    for (const data of tables) {
        const placeholders = data.columns.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT INTO "${data.name}" (${data.columns.join(', ')}) VALUES (${placeholders});`);
        for (const row of data.rows) {
            stmt.run(row);
        }
        stmt.free();
    }
    return db;
}

// Выполняет запросы билета на базе и возвращает результаты для показа.
export function runQueries(db, queries) {
    return queries.map((sql) => {
        const res = db.exec(sql);
        if (!res.length) return { columns: [], preview: [], rows_total: 0 };
        const { columns, values } = res[0];
        return { columns, preview: values.slice(0, 6), rows_total: values.length };
    });
}

// Книга Excel: по листу на таблицу. XLSX — объект SheetJS (global XLSX в браузере).
export function buildXlsx(XLSX, tables) {
    const wb = XLSX.utils.book_new();
    for (const data of tables) {
        const ws = XLSX.utils.aoa_to_sheet([data.columns, ...data.rows]);
        XLSX.utils.book_append_sheet(wb, ws, data.name.slice(0, 31));
    }
    return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

export function fileName(ticket, ext) {
    return `ticket-${pad2(ticket.number)}.${ext}`;
}

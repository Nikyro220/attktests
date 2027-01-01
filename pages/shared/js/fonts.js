import { Locale } from '/shared/js/locales.js'
// Шрифты, которые пользователь загрузил сам. Файлы лежат в IndexedDB этого браузера.
// Название шрифта служит и ключом в базе, и частью имени семейства.
// addUserFont сохраняет шрифт и подключает его, removeUserFont удаляет.
// userFontNames возвращает имена загруженных шрифтов, userFontsReady становится готовым после загрузки.
// USER_PREFIX задаёт префикс идентификатора, userFamily возвращает имя семейства для CSS.

// Шрифты, которые пользователь загрузил сам. Файлы лежат в IndexedDB этого браузера.
// Название шрифта служит и ключом в базе, и частью имени семейства ('user-Название').

export const USER_PREFIX = 'user:'
export const userFamily = name => `'user-${name}', sans-serif`

const MAX_SIZE = 15 * 1024 * 1024
const faces = new Map() // название -> FontFace

const open = () => new Promise((resolve, reject) => {
    const req = indexedDB.open('userFonts', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('fonts', { keyPath: 'name' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
})

async function run(mode, action) {
    const db = await open()
    return new Promise((resolve, reject) => {
        const tx = db.transaction('fonts', mode)
        const req = action(tx.objectStore('fonts'))
        tx.oncomplete = () => { db.close(); resolve(req.result) }
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error) }
    })
}

// бросает ошибку, если это не файл шрифта
async function register(name, data) {
    const face = await new FontFace('user-' + name, data).load()
    document.fonts.add(face)
    faces.set(name, face)
}

export const userFontNames = () => [...faces.keys()].sort((a, b) => a.localeCompare(b))

export const userFontsReady = run('readonly', store => store.getAll())
    .then(list => Promise.all(list.map(f => register(f.name, f.data).catch(err => console.error(f.name, err)))))
    .catch(err => console.error(Locale.get('font.loadFailed'), err))

export async function addUserFont(file) {
    if (file.size > MAX_SIZE) throw new Error(Locale.get('font.tooBig'))
    await userFontsReady
    const base = file.name.replace(/\.[^.]+$/, '').replace(/[_'"\\;{}]+/g, ' ').trim().slice(0, 40) || 'Шрифт'
    let name = base
    for (let n = 2; faces.has(name); n++) name = `${base} (${n})`

    const data = await file.arrayBuffer()
    try {
        await register(name, data.slice(0))
    } catch {
        throw new Error(Locale.get('font.invalid'))
    }
    try {
        await run('readwrite', store => store.put({ name, data }))
    } catch {
        document.fonts.delete(faces.get(name))
        faces.delete(name)
        throw new Error(Locale.get('font.saveFailed'))
    }
    return name
}

export async function removeUserFont(name) {
    await run('readwrite', store => store.delete(name))
    document.fonts.delete(faces.get(name))
    faces.delete(name)
}

// Скачивает набор шрифтов под SIL OFL из репозитория Google Fonts вместе с лицензиями.
// Запуск: node scripts/get-fonts.mjs            весь набор
//         node scripts/get-fonts.mjs Lato Oswald  только названные
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const FONTS = [
    'Inter', 'Roboto', 'Open Sans', 'Montserrat', 'Nunito', 'Rubik', 'PT Sans',
    'PT Serif', 'Merriweather', 'Lora', 'Playfair Display', 'EB Garamond',
    'Caveat', 'Neucha', 'Pangolin', 'Bad Script', 'Marck Script',
    'Comfortaa', 'Lobster', 'Pacifico', 'Press Start 2P',
    'JetBrains Mono', 'Fira Code', 'Source Code Pro',
]

// запускать из корня репозитория
const root = process.cwd()
const custom = join(root, 'pages/shared/fonts/custom/')
if (!existsSync(join(root, 'scripts/fonts.mjs'))) {
    console.error('Запустите из корня репозитория attktests')
    process.exit(1)
}
const licenses = custom + 'licenses/'
mkdirSync(licenses, { recursive: true })

async function get(url) {
    const res = await fetch(url, { headers: { 'User-Agent': 'attktests' } })
    if (!res.ok) throw new Error(res.status === 403 ? 'GitHub временно ограничил запросы, повторите через час' : `ошибка ${res.status}`)
    return res
}

const failed = []
for (const name of process.argv.length > 2 ? process.argv.slice(2) : FONTS) {
    try {
        const folder = name.toLowerCase().replace(/[^a-z0-9]/g, '')
        const files = await (await get(`https://api.github.com/repos/google/fonts/contents/ofl/${folder}`)).json()
        const ttf = files.filter(f => f.name.endsWith('.ttf') && !f.name.includes('Italic'))
        // обычное начертание или вариативный файл со всеми толщинами сразу
        const font = ttf.find(f => f.name.endsWith('-Regular.ttf')) ?? ttf.find(f => f.name.includes('[')) ?? ttf[0]
        const license = files.find(f => f.name === 'OFL.txt')
        if (!font || !license) throw new Error('нет файла шрифта или лицензии')
        const save = async (file, path) => writeFileSync(path, Buffer.from(await (await get(file.download_url)).arrayBuffer()))
        await save(license, `${licenses}${name}.txt`)
        await save(font, `${custom}${name}.ttf`)
        console.log(`+ ${name}`)
    } catch (err) {
        failed.push(name)
        console.log(`- ${name}: ${err.message}`)
    }
}

spawnSync(process.execPath, ['scripts/fonts.mjs'], { cwd: root, stdio: 'inherit' })
if (failed.length) console.log('Не скачались: ' + failed.join(', '))

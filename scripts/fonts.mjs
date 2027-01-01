// Собирает список шрифтов из pages/shared/fonts/custom. Один файл = один шрифт, имя файла = название.
// Запуск: node scripts/fonts.mjs (при деплое запускается сам).
import { readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('../pages/shared/fonts/custom', import.meta.url))
const out = fileURLToPath(new URL('../pages/shared/js/font-list.js', import.meta.url))

const fonts = readdirSync(dir)
    .filter(file => /\.(woff2?|ttf|otf)$/i.test(file))
    .sort((a, b) => a.localeCompare(b))
    .map(file => ({ name: file.replace(/\.[^.]+$/, '').replace(/[_'"\\]+/g, ' ').trim(), file }))

writeFileSync(out, `// Генерируется scripts/fonts.mjs, не редактировать вручную\nexport const FONT_LIST = ${JSON.stringify(fonts, null, 4)}\n`)
console.log(`Шрифтов в списке: ${fonts.length}`)

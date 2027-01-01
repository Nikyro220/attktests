// Деплой: поднимает номер билда, записывает время и заливает pages/ в Cloudflare Pages.
// Запускается через обёртки ./deploy (Linux/macOS) или deploy.cmd (Windows).
import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const PROJECT = 'attktests'
const root = fileURLToPath(new URL('..', import.meta.url))
const infoFile = fileURLToPath(new URL('../pages/shared/js/build-info.js', import.meta.url))

// список шрифтов обновляется перед каждой выкладкой
if (spawnSync(process.execPath, ['scripts/fonts.mjs'], { cwd: root, stdio: 'inherit' }).status !== 0) process.exit(1)

const original = readFileSync(infoFile, 'utf8')
const build = Number(original.match(/export const BUILD = (\d+)/)?.[1])
if (!Number.isInteger(build)) {
    console.error('Не нашёл BUILD в pages/shared/js/build-info.js')
    process.exit(1)
}

const next = build + 1
const updatedAt = new Date().toISOString()
writeFileSync(infoFile, `// Генерируется scripts/deploy.mjs при деплое, не редактировать вручную\nexport const BUILD = ${next}\nexport const UPDATED_AT = '${updatedAt}'\n`)
console.log(`Билд b${next}, ${updatedAt}`)

const result = spawnSync(
    'npx',
    ['wrangler', 'pages', 'deploy', './pages/', `--project-name=${PROJECT}`, '--commit-dirty=true', '--branch main'],
    { cwd: root, stdio: 'inherit', shell: true }
)

if (result.status !== 0) {
    writeFileSync(infoFile, original)
    console.error('Деплой не удался, номер билда возвращён к прежнему')
    process.exit(result.status ?? 1)
}
console.log('Готово')

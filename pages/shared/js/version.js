import { BUILD, UPDATED_AT } from '/shared/js/build-info.js'
import { VERSION } from '/shared/js/shared.js'

const pad = n => String(n).padStart(2, '0')

// DD.MM.YY HH:MM, по местному времени посетителя
function formatUpdated(iso) {
    const d = new Date(iso)
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${pad(d.getFullYear() % 100)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const label = `v${VERSION}b${BUILD}` + (UPDATED_AT ? ` ${formatUpdated(UPDATED_AT)}` : '')

document.querySelectorAll('#versionBadge').forEach(el => {
    el.textContent = label
})

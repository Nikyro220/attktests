// Выводит версию и номер сборки в элементы с идентификатором versionBadge.

import { BUILD, UPDATED_AT } from '/shared/js/build-info.js'
import { VERSION, pad2 } from '/shared/js/shared.js'

function formatUpdated(iso) {
    const d = new Date(iso)
    return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${pad2(d.getFullYear() % 100)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

const label = `v${VERSION}b${BUILD}` + (UPDATED_AT ? ` ${formatUpdated(UPDATED_AT)}` : '')

document.querySelectorAll('#versionBadge').forEach(el => {
    el.textContent = label
})

import { VERSION, BUILD } from '/shared/js/shared.js'

document.querySelectorAll('#versionBadge').forEach(el => {
    el.textContent = `v${VERSION}b${BUILD}`
})
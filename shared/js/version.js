const VERSION = 3
const BUILD = 3

document.querySelectorAll('#versionBadge').forEach(el => {
    el.textContent = `v${VERSION}b${BUILD}`
})
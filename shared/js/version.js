const VERSION = 3
const BUILD = 7

document.querySelectorAll('#versionBadge').forEach(el => {
    el.textContent = `v${VERSION}b${BUILD}`
})
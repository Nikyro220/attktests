// Статистика ответов по вопросам, хранится в localStorage.
// recordAnswer учитывает ответ, loadStats возвращает все данные, resetStats удаляет статистику.

const KEY = 'stats_v1'

function read() {
    try {
        const raw = localStorage.getItem(KEY)
        return raw ? JSON.parse(raw) : { questions: {} }
    } catch (e) {
        return { questions: {} }
    }
}

function write(data) {
    try {
        localStorage.setItem(KEY, JSON.stringify(data))
    } catch (e) {}
}

export function recordAnswer(subjectId, question, isCorrect) {
    const data = read()
    const key = `${subjectId}:${question.id}`
    const rec = data.questions[key] ?? { s: subjectId, id: question.id, w: 0, l: 0 }

    rec.t = question.type || '—'
    rec.text = question.question
    if (isCorrect) rec.w++
    else rec.l++
    rec.last = isCorrect

    data.questions[key] = rec
    write(data)
}

export function loadStats() {
    return read()
}

export function resetStats() {
    write({ questions: {} })
}

// Загрузка вопросов из JSON и их представление.
// QuestionModule загружает вопросы через load, который возвращает QuestionGroup.
// QuestionGroup умеет getById, filterByTypes, types и shuffled.
// Question умеет isCorrect, shuffledAnswers и hasDuplicateCorrect.

import { shuffle } from '/shared/js/utils.js'
import { Locale } from '/shared/js/locales.js'

export class Question {
    constructor(raw, fallbackId = null) {
        this.id = raw.id ?? fallbackId
        this.type = raw.type ?? ''
        this.question = raw.question ?? ''
        this.answers = Array.isArray(raw.answers) ? [...raw.answers] : []
        this.correct = raw.correct || raw.answer || this.answers[0]
    }

    get wrongAnswers() {
        return this.answers.filter(a => a !== this.correct)
    }

    hasDuplicateCorrect() {
        return this.answers.filter(a => a === this.correct).length > 1
    }

    isCorrect(answer) {
        return answer === this.correct
    }

    shuffledAnswers(rng = Math.random) {
        return shuffle(this.answers, rng)
    }
}

export class QuestionGroup {
    constructor(name = '', questions = []) {
        this.name = name
        this.questions = questions
        this.byId = new Map(questions.map(q => [q.id, q]))
    }

    getById(id) {
        return this.byId.get(id) || null
    }

    filterByTypes(types) {
        if (!types || !types.length || types.includes('all')) return this
        const set = new Set(types)
        return new QuestionGroup(this.name, this.questions.filter(q => set.has(q.type)))
    }

    types() {
        const map = new Map()
        for (const q of this.questions) {
            if (!q.type) continue
            map.set(q.type, (map.get(q.type) || 0) + 1)
        }
        return [...map].map(([type, count]) => ({ type, count }))
    }

    shuffled(rng = Math.random) {
        return shuffle(this.questions, rng)
    }
}

export class QuestionModule {
    constructor(id, { basePath = '../src/json/', idBase = 0 } = {}) {
        this.id = id
        this.basePath = basePath
        this.idBase = idBase
    }

    async load() {
        const res = await fetch(this.basePath + this.id + '.json')
        if (!res.ok) throw new Error(Locale.get('question.loadError', {file: `${this.id}.json`, status: res.status}))
        const data = await res.json()
        const questions = data.map((raw, idx) => new Question(raw, idx + this.idBase))
        return new QuestionGroup(this.id, questions)
    }
}
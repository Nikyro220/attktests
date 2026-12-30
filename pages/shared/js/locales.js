export const ru = {
    common: {
        back: 'Назад',
        correct: 'Правильно',
        wrong: 'Неправильно',
        accuracy: 'Точность',
        noData: 'Пока нет данных',
        statsHeader: 'Статистика',
        statistics: 'Статистика'
    },
    stats: {
        title: 'Общая статистика',
        subject: 'Предмет:',
        total: 'Всего ответов',
        topics: 'По темам',
        questions: 'По вопросам',
        topic: 'Тема:',
        allTopics: 'Все темы',
        sort: 'Сортировка:',
        sortLosses: 'Больше ошибок',
        sortAccuracy: 'Низкая точность',
        sortAttempts: 'Больше ответов',
        sortNumber: 'По номеру',
        rule: 'Как определяются проблемные вопросы:',
        ruleWrongAtLeast: 'Неправильных не меньше',
        ruleAccuracyBelow: 'Точность ниже',
        thresholdWrong: 'Сколько неправильных:',
        thresholdAccuracy: 'Точность, %:',
        ruleMore: 'Больше ошибок, чем верных',
        ruleAny: 'Есть хотя бы одна ошибка',
        ruleLast: 'Последний ответ неправильный',
        empty: 'Пока нет ответов. Пройдите тест — статистика начнёт сохраняться.',
        reset: 'Сбросить статистику',
        resetConfirm: 'Удалить всю статистику?',
        repeatWrong: n => `Повторить проблемные вопросы (${n})`,
        repeatTopicWrong: n => `Повторить проблемные (${n})`,
        repeatVisible: n => `Повторить показанные вопросы (${n})`,
        line: (w, l, acc) => `Правильно ${w} · Неправильно ${l} · точность ${acc}`
    }
}

export function applyLocale(root = document) {
    root.querySelectorAll('[data-i18n]').forEach(el => {
        el.textContent = el.dataset.i18n.split('.').reduce((o, k) => o[k], ru)
    })
}

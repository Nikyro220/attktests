import json
import openpyxl

SRC = "src/raw/PM04RO04.xlsx"

TOPICS = [
    (56, "Основы баз данных и транзакции"),
    (100, "Типы данных SQL и Big Data"),
    (144, "Язык SQL"),
    (194, "Модели данных, СУБД и триггеры"),
    (231, "Визуализация, безопасность и архитектура данных"),
    (270, "Распределённые системы и обработка данных"),
    (300, "Мониторинг, безопасность и аналитика данных"),
]
OVERRIDE = {94: "Язык SQL", 130: "Основы баз данных и транзакции"}


def topic(n):
    return OVERRIDE.get(n) or next(name for end, name in TOPICS if n <= end)


rows = [str(r[0]).strip() for r in openpyxl.load_workbook(SRC).active.iter_rows(values_only=True) if r[0]]
data = [{"question": rows[i], "answers": rows[i+1:i+6], "type": topic(i//6+1)} for i in range(0, len(rows), 6)]

with open("src/json/PM04RO04.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=4)


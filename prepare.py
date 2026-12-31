import json
import openpyxl

RAW_DIR = "pages/src/raw"
OUT = "pages/src/json/PM04RO04TEST.json"

FILES = [
    "132 группа РО 4.1 75 вопросов.xlsx",
    "132 группа РО 4.2 75 вопросов.xlsx",
    "132 группа РО 4.3 75 вопросов.xlsx",
    "132 группа РО 4.4 75 вопросов.xlsx",
]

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


def load_rows(path):
    return [str(r[0]).strip() for r in openpyxl.load_workbook(path).active.iter_rows(values_only=True) if r[0]]


rows = []
for fname in FILES:
    r = load_rows(f"{RAW_DIR}/{fname}")
    assert len(r) == 450, f"{fname}: строк {len(r)}, ожидалось 450"
    rows.extend(r)

data = [
    {"question": rows[i], "answers": rows[i + 1:i + 6], "type": topic(i // 6 + 1)}
    for i in range(0, len(rows), 6)
]

assert len(data) == 300
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=4)
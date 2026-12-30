import json
import sys
from pathlib import Path

JSON_DIR = Path("src/json")


def analyze(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    longest = tied = total = 0

    for item in data:
        answers = item["answers"]
        correct = answers[0]
        max_len = max(len(a) for a in answers)
        correct_len = len(correct)

        total += 1
        if correct_len == max_len:
            if sum(len(a) == max_len for a in answers) == 1:
                longest += 1
            else:
                tied += 1

    return total, longest, tied


def main():
    files = [Path(p) for p in sys.argv[1:]] or sorted(JSON_DIR.glob("*.json"))

    for path in files:
        total, longest, tied = analyze(path)
        print(f"{path.name}: вопросов {total}")
        print(f"  правильный ответ самый длинный (единственный): {longest}")
        print(f"  правильный ответ делит первое место по длине: {tied}")
        print(f"  правильный ответ не самый длинный: {total - longest - tied}")


if __name__ == "__main__":
    main()
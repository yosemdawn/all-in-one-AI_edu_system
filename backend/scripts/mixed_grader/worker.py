"""Web adapter for the standalone grading engine. Credentials arrive only on stdin."""
import json
import sys
from grading import Model, configure, grade, read_card, total

def main():
    data = json.load(sys.stdin)
    model = Model(data["provider"], data["model"], data["key"], data.get("baseUrl"))
    action = sys.argv[1]
    if action == "configure":
        remark = data.get("remark", "")
        if not isinstance(remark, str) or len(remark) > 2000:
            raise ValueError("批阅备注最多 2000 字")
        return configure(model, data["layout"], data["answers"], remark.strip())
    if action == "recognize":
        name, answers = read_card(model, data["path"], data["questions"], data["mime"])
        return {"name": name, "answers": answers}
    details = grade(model, data["questions"], data["answers"])
    return {"details": details, "score": str(total(details))}

try:
    print(json.dumps({"result": main()}))
except Exception as exc:
    print(json.dumps({"error": str(exc)}))

"""Draft Traditional Chinese using only matched Simplified Chinese game tables and source text."""

from collections import Counter, defaultdict
from pathlib import Path
from opencc import OpenCC
import json
import re

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
convert = OpenCC("s2tw").convert


def read(name):
    return json.loads((DATA / f"{name}.json").read_text())


def clean(name):
    return (name or "").split("Replaces")[0].strip()


def main():
    records = {record["id"]: record for record in read("official-record-text")["text"]["zh-CN"].values()}
    stories = read("official-operator-story")["text"]["zh-CN"]
    voices = read("operator-voice-lines")["operators"]
    summons = read("operator-summons")
    sources = json.loads((ROOT / ".cache/operator-source.json").read_text())
    keys = {s for op in sources.values() for strings in op.values() for s in strings}
    translations = defaultdict(Counter)

    def add(en, cn):
        if en in keys and isinstance(cn, str) and cn.strip():
            translations[en][cn.replace("\\n", "\n")] += 1

    for p in sorted(DATA.glob("operators-*star/*.json")):
        op = json.loads(p.read_text())
        uid = op.get("internalName")
        if uid not in sources:
            continue
        rec = records.get(uid, {})
        story = stories.get(uid, {})
        add((op.get("review") or {}).get("official"), story.get("profile"))
        for name in ("basicInfo", "physicalExam"):
            info = op.get(name) or {}
            pairs = story.get(name, [])
            if len(info) == len(pairs):
                for (label, value), (cnlabel, cnvalue) in zip(info.items(), pairs):
                    add(label, cnlabel)
                    add(value, cnvalue)
        for f in op.get("files") or []:
            entry = story.get("files", {}).get(f["section"], {})
            add(f["section"], entry.get("title"))
            add(f.get("description"), entry.get("text"))
        voice = voices.get(uid, {})
        for lines in [voice, *voice.get("skinVoices", [])]:
            own = story.get("voices", {}).get(lines.get("id", uid), {})
            for line in lines.get("lines", []):
                cn = own.get(line["id"], {})
                add(line.get("title"), cn.get("title"))
                add(line.get("text"), cn.get("text"))
        trait = op.get("trait")
        if isinstance(trait, dict) and isinstance(rec.get("trait"), dict):
            for k, v in trait.items():
                add(v, rec["trait"].get(k))
        elif isinstance(trait, str):
            add(trait, rec.get("trait"))
        for level, cn in zip((op.get("potential") or {}).get("levels", []), rec.get("potentials", [])):
            add(level.get("benefit"), cn)
        skills = op.get("skills") or {}
        for skill, cn in zip(
            skills.get("skillList", []) if isinstance(skills, dict) else skills, rec.get("skills", [])
        ):
            if not cn:
                continue
            add(skill.get("name"), cn.get("name"))
            for level, desc in zip(skill["levels"], cn["levels"]):
                add(level.get("description"), desc)
        for talent, cn in zip(op.get("talents") or [], rec.get("talents", [])):
            if not cn:
                continue
            add(clean(talent.get("name")), cn["name"])
            for row, desc in zip(talent["rows"], cn["rows"]):
                add(row.get("description"), desc)
            for row, name in zip(talent["rows"], cn.get("rowNames", [])):
                add(clean(row.get("name")), name)
        for skill in op.get("baseSkills") or []:
            cn = rec.get("baseSkills", {}).get(skill.get("buffId"), {})
            add(clean(skill["name"]), cn.get("name"))
            add(skill.get("description"), cn.get("description"))
        for summon in summons.get(uid, []):
            cn = rec.get("summons", {}).get(summon.get("id"), {})
            for k in ("name", "description"):
                add(summon.get(k), cn.get(k))
        for mod in op.get("modules") or []:
            cn = rec.get("modules", {}).get(mod.get("moduleId"), {})
            add(mod.get("name"), cn.get("name"))
            for text, desc in zip((mod.get("mission") or {}).values(), cn.get("missions", [])):
                add(text, desc)
            for row, stage in zip(mod["stages"], cn.get("stages", [])):
                if not stage:
                    continue
                text = row.get("effectText") or ""
                labels = (row.get("effectLabel") or "").split(" · ")
                lines = text.split("\n")
                effects = stage.get("effects", [])
                if len(labels) > 1 and len(lines) == len(labels) == len(effects):
                    for line, effect in zip(lines, effects):
                        add(line, effect.get("text"))
                else:
                    add(text, "\n".join(effect["text"] for effect in effects))
    result = {}
    for key in sorted(keys):
        if key in translations:
            cn = translations[key].most_common(1)[0][0]
        elif re.search("[\u3400-\u9fff]", key):
            cn = key
        else:
            continue
        # Voice scripts address the player a different number of times in each client.
        if sorted(re.findall(r"\{[^{}]*\}", key.replace("{@nickname}", ""))) != sorted(
            re.findall(r"\{[^{}]*\}", cn.replace("{@nickname}", ""))
        ):
            continue
        text = convert(cn)
        if text != key:
            result[key] = text
    path = ROOT / "lib/i18n/operator-drafts/zh-TW.json"
    # Preserve corrections, including game terms and sites without aligned client text.
    if path.exists():
        result.update(json.loads(path.read_text()))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, ensure_ascii=False, sort_keys=True, indent=2) + "\n")
    print("zh-TW translated", len(result), "of", len(keys))


if __name__ == "__main__":
    main()

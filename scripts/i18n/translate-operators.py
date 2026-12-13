"""Fill missing operator drafts locally. Never overwrite accepted or corrected dictionary entries.

Run "node --import tsx scripts/i18n/operator-drafts.ts --extract" first. Optional, offline
editorial dependency only: CTranslate2, sentencepiece, and a converted M2M100-418M model
(https://huggingface.co/facebook/m2m100_418M, MIT). Put spm.model beside model.bin.
For zh-TW, install opencc-python-reimplemented and first run convert-operator-traditional.py.
Use --langs de --model /path/to/model, then audit with operator-drafts.ts --audit.
"""

import argparse
import json
import re
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache/operator-translation"
OUT = ROOT / "lib/i18n/operator-drafts"
LANGUAGES = "de es fr hi id it ms pt-BR pt-PT ru th vi zh-TW".split()
SKILL = dict(
    zip(
        LANGUAGES,
        "Skill habilidad compétence स्किल Skill abilità Skill habilidade habilidade навык สกิล kỹ_năng 技能".split(),
        strict=True,
    )
)
SKILLS = dict(
    zip(
        LANGUAGES,
        "Skills habilidades compétences स्किल Skill abilità Skill habilidades habilidades навыки สกิล kỹ_năng 技能".split(),
        strict=True,
    )
)
MODULE = dict(
    zip(
        LANGUAGES,
        "Module módulo module मॉड्यूल Module modulo Modul módulo módulo модуль โมดูล Module 模組".split(),
        strict=True,
    )
)
NARRATIVE = {"info", "files", "profile", "voices"}
NUMBERS = re.compile(r"[+−-]?\d+(?:[.,]\d+)*(?:%|‰)?")
VARIABLES = re.compile(r"\{[^{}\n]*\}|<[^<>\n]*>|\\n")
CN = re.compile(r"[\u3400-\u9fff]")
SLOT = re.compile(r"QX\s*(\d+)", re.I)
GAME_WORDS = """
Headhunting Permit|LMD|Module Data Block|Originite Prime|Orundum|Recruitment Permit|Sanity|Arts|Elite|Headhunting|Potential|Talent|Trust|Originium|ATK|DEF|RES|DP|SP|HP|Block|ASPD|DPS|Vanguard|Guard|Defender|Sniper|Caster|Medic|Supporter|Specialist|Control Center|Dormitory|Reception Room|Workshop|Office|Training Room|Trading Post|Factory|Power Plant|Mastery|Integrated Strategies|Rhodes Island|Oripathy|Main Theme
""".strip().split("|")


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def alternatives(words):
    return "|".join(re.escape(word) for word in sorted(set(words), key=lambda w: (-len(w), w)))


@lru_cache(maxsize=1)
def base_keywords():
    # The text marked up in a record may differ from the canonical tooltip title.
    return {
        label
        for path in sorted((ROOT / "data").glob("operators-*star/*.json"))
        for skill in read(path).get("baseSkills") or []
        for row in skill.get("keywords") or []
        for label in (row["name"], row["text"])
        if label and len(label) > 2
    }


def masks(lang):
    """Only match effects in mechanics. The word 'Cold' in a conversation is just a word."""
    terms = read(ROOT / "lib/i18n/operator-terms" / f"{lang}.json")
    effects = {
        row["text"]: terms[row["term"]]["name"]
        for row in read(ROOT / "data/combat-keywords.json")
        if row["term"] in terms
    }
    for variant, base in {
        "Slows": "Slow",
        "Slowing": "Slow",
        "Shields": "Shield",
        "Binding": "Bind",
        "Frightens": "Frighten",
        "Frightening": "Frighten",
        "Feared": "Fear",
        "Sleeping": "Sleep",
        "Moves": "Move",
        "Replenishes": "Replenish",
        "Negative Statuses": "Negative Status",
        "Steals": "Steal",
        "Lures": "Lure",
        "Binds": "Bind",
        "Stuns": "Stun",
        "Freezes": "Freeze",
        "Levitated": "Levitate",
        "Levitates": "Levitate",
        "Levitating": "Levitate",
        "Takes Off": "Take Off",
        "Taking Off": "Take Off",
        "Frightened": "Frighten",
        "Enfeebled": "Enfeeble",
    }.items():
        if base in effects:
            effects[variant] = effects[base]
    effects.update(
        {
            "Skill": SKILL[lang].replace("_", " "),
            "Skills": SKILLS[lang].replace("_", " "),
            "Module": MODULE[lang],
        }
    )
    names = read(ROOT / "data/official-names.json")["operators"]
    operators = [
        name
        for name in names
        if len(name) > 2
        and name
        not in {
            "Nothing",
            "April",
            "May",
            "Silence",
            "Sky",
            "Fire",
            "Watch",
            "Near",
            "Light",
            "Pure",
            "Ash",
            "Spot",
            "Rope",
            "Frost",
            "Castle",
            "Gravel",
            "Flame",
        }
    ]
    # Preserve the full glossary label ("Standardization Skill", etc.) ahead of
    # individual words. Combat terms like "Cold" would be misleading in a base skill.
    base = {label: label for label in base_keywords()}
    for key in ("Skill", "Skills", "Module"):
        base.setdefault(key, effects[key])
    common = alternatives(GAME_WORDS + operators)

    # Capitalized names only, abbreviations and signed stat strings always.
    def pattern(terms):
        keyword = f"{alternatives(terms)}|(?i:skills?)|" if terms else ""
        return re.compile(
            VARIABLES.pattern
            + r"|\b[A-Z]{2,4}-[A-Z]\b|[α-ωΑ-Ω]|(?<![A-Za-z])(?:"
            + keyword
            + "(?:"
            + common
            + r")(?:s|es)?)(?![A-Za-z])|"
            + NUMBERS.pattern
            + r"(?:s\b|x\b)?"
        )

    return (pattern(effects), effects), (pattern(base), base), (pattern({}), {})


def chunks(line):
    """Bound sequence length without truncating a voice line or archive paragraph."""
    limit = 100 if CN.search(line) else 240
    if len(line) <= limit:
        yield line
        return
    for sentence in re.split(r"(?<=[.!?。！？])(?=\s|[\u3400-\u9fff])", line):
        while len(sentence) > limit:
            cut = max(sentence.rfind(b, 0, limit) for b in (" ", "，", "、", "；", ";", ","))
            if cut < limit // 2:
                cut = limit
            yield sentence[:cut]
            sentence = sentence[cut:]
        yield sentence


def prepare(text, pattern, replacements):
    """Remember protected tokens separately. One translation works for all numeric levels."""
    for line in re.split(r"(\n)", text):
        for piece in chunks(line):
            if not piece.strip():
                yield piece, "", [], ""
                continue
            left = piece[: len(piece) - len(piece.lstrip())]
            right = piece[len(piece.rstrip()) :]
            tokens = []

            def mask(match):
                token = match[0]
                key = token.capitalize() if token.lower() in ("skill", "skills") else token
                tokens.append(replacements.get(key, token))
                return f"QX{len(tokens)}"

            template = pattern.sub(mask, piece.strip())
            yield left, template, tokens, right


def needs_model(template):
    return re.search("[a-zA-Z\u3400-\u9fff]", SLOT.sub("", template))


def restore(source, plan, translations, lang):
    result = []
    for left, template, slots, right in plan:
        target = translations.get(template) if needs_model(template) else template
        if not target and template:
            return None
        if sorted(map(int, SLOT.findall(target))) != list(range(1, len(slots) + 1)):
            return None
        rest = SLOT.sub("", target)
        if "qx" in rest.lower() or NUMBERS.search(rest) or VARIABLES.search(rest):
            return None
        if lang != "zh-TW" and CN.search(rest):
            return None
        if re.search(r"(.{6,})\1{2}", rest):
            return None
        result.append(left + SLOT.sub(lambda m: slots[int(m[1]) - 1], target) + right)
    value = "".join(result)
    if not value.strip():
        return None
    for token in [NUMBERS, VARIABLES]:
        if sorted(token.findall(value)) != sorted(token.findall(source)):
            return None
    return value


def translate(lang, items, model, vocabulary, batch_size):
    code = lang.split("-")[0]
    path = CACHE / f"{code}-drafts.jsonl"
    memo = {}
    if path.exists():
        with path.open(encoding="utf-8") as stream:
            for row in stream:
                if row.endswith("\n"):
                    key, value = json.loads(row)
                    memo[key] = value
                else:
                    raise ValueError(
                        f"Incomplete last checkpoint in {path}. Remove the incomplete line and resume."
                    )
    keys = sorted(
        {key for plan in items.values() for _, key, _, _ in plan if needs_model(key) and key not in memo}
    )
    if not keys:
        return memo
    inputs = {
        key: ["__zh__" if CN.search(key) else "__en__", *ids]
        for key, ids in zip(keys, vocabulary.encode(keys, out_type=str), strict=True)
    }
    keys.sort(key=lambda s: len(inputs[s]))
    with path.open("a", encoding="utf-8") as log:
        for i in range(0, len(keys), batch_size):
            batch = keys[i : i + batch_size]
            limit = min(512, 16 + int(2.1 * len(inputs[batch[-1]])))
            results = model.translate_batch(
                [inputs[k] for k in batch],
                target_prefix=[[f"__{code}__"]] * len(batch),
                beam_size=1,
                max_decoding_length=limit,
                no_repeat_ngram_size=5,
                disable_unk=True,
            )
            for key, r in zip(batch, results, strict=True):
                hyp = r.hypotheses[0]
                if len(hyp) >= limit:
                    continue
                value = vocabulary.decode(hyp[1:])
                memo[key] = value
                log.write(json.dumps([key, value], ensure_ascii=False) + "\n")
            log.flush()
            print(lang, i + len(batch), "/", len(keys), flush=True)
    return memo


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--device", choices=["cpu", "mps"], default="cpu")
    parser.add_argument("--langs", nargs="+", default=LANGUAGES, choices=LANGUAGES)
    parser.add_argument("--batch", type=int, default=128)
    parser.add_argument("--sections", nargs="+", help="Only fill these sections, e.g. skills modules")
    args = parser.parse_args()
    if args.batch < 1:
        parser.error("--batch must be positive")
    CACHE.mkdir(exist_ok=True, parents=True)
    OUT.mkdir(exist_ok=True, parents=True)
    records = read(ROOT / ".cache/operator-source.json")
    sources = {
        line: section
        for record in records.values()
        for section, lines in record.items()
        if not args.sections or section in args.sections
        for line in lines
    }

    @lru_cache(maxsize=1)
    def engine():
        import ctranslate2
        import sentencepiece

        return ctranslate2.Translator(
            str(args.model), device=args.device, compute_type="float16" if args.device == "mps" else "int8"
        ), sentencepiece.SentencePieceProcessor(model_file=str(args.model / "spm.model"))

    for lang in args.langs:
        path = OUT / f"{lang}.json"
        accepted = read(path) if path.exists() else {}
        combat, base, story = masks(lang)

        def for_section(section):
            if section in NARRATIVE:
                return story
            if section in ("baseSkills", "baseDefinitions"):
                return base
            return combat

        missing = {
            line: list(prepare(line, *for_section(section)))
            for line, section in sources.items()
            if line not in accepted
        }
        if not missing:
            continue
        memo = translate(lang, missing, *engine(), args.batch)
        if lang == "zh-TW":
            from opencc import OpenCC

            convert = OpenCC("s2tw").convert
        added = 0
        for source, plan in missing.items():
            text = restore(source, plan, memo, lang)
            if text:
                accepted[source] = convert(text) if lang == "zh-TW" else text
                added += 1
        if added:
            temp = path.with_suffix(".new")
            temp.write_text(
                json.dumps(accepted, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8"
            )
            temp.replace(path)
        print(lang, added, "added,", len(missing) - added, "rejected for review")


if __name__ == "__main__":
    main()

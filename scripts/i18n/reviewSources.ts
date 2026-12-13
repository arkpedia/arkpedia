import fs from 'node:fs';
import { RECORD_TEXT_LANGUAGES, recordTextFiles, type RecordTextTerm } from '../../lib/i18n/officialRecordText';
import { GAME_REFERENCE_DIR, draftKey, gameLocation, nativeKey, termFields, termKey, type GameSources, type GlossaryEntry, type OperatorIndexEntry } from '../../lib/i18n/review/game';
import { getOperatorVoiceData } from '../../lib/operators/operatorVoices';
import { baseSkillDisplayName, talentDisplayName } from '../../lib/operators/operatorIconPaths';
import { getSkillList, type BaseSkillKeyword, type Operator } from '../../lib/operators/operatorTypes';

/** Public source text only. This is one copy per operator, shared by all locales.
 * Admin reads the index first and then the selected record. The reader's packs
 * and the cold Worker bundle never need the English reference index. */
export function reviewSources(sources: Record<string, Record<string, string[]>>, synergySources: string[],
  operators: Iterable<Operator>, keywords: BaseSkillKeyword[]) {
  const root = 'public/' + GAME_REFERENCE_DIR;
  fs.mkdirSync(root, { recursive: true });
  const write = (file: string, data: unknown) => fs.writeFileSync(root + '/' + file + '.json', JSON.stringify(data));
  const index: OperatorIndexEntry[] = [];
  const terms = new Map(keywords.map(row => [row.term, row]));
  const summons: Record<string, { id: string; name: string; description?: string }[]> = JSON.parse(fs.readFileSync('data/operator-summons.json', 'utf8'));
  for (const op of operators) {
    const id = op.internalName;
    if (!id || !sources[id]) continue;
    const record: GameSources = { sections: sources[id], reference: {}, buffs: {} };
    const pair = (path: string, text: unknown, label?: string) => {
      if (typeof text !== 'string' || !text.trim()) return;
      const key = draftKey(text);
      record.reference[nativeKey(path)] = key;
      const title = label ?? gameLocation(path);
      if (title && !path.startsWith('potentials/')) ((record.locations ??= {})[key] ??= []).push(title);
    };
    pair('profile', op.review?.official);
    if (typeof op.trait === 'string') pair('trait', op.trait);
    else for (const [key, value] of Object.entries(op.trait ?? {})) pair('trait/' + key, value);
    for (const [i, potential] of (op.potential?.levels ?? []).entries()) pair('potentials/' + i, potential.benefit);
    for (const [i, skill] of getSkillList(op).entries()) {
      pair('skills/' + i + '/name', skill.name);
      skill.levels.forEach((rank, j) => pair('skills/' + i + '/levels/' + j, rank.description));
    }
    for (const [i, talent] of (op.talents ?? []).entries()) {
      pair('talents/' + i + '/name', talentDisplayName(talent.name));
      talent.rows.forEach((row, j) => {
        pair('talents/' + i + '/rows/' + j, row.description);
        pair('talents/' + i + '/rowNames/' + j, talentDisplayName(row.name));
      });
    }
    for (const skill of op.baseSkills ?? []) {
      if (skill.buffId) {
        pair('baseSkills/' + skill.buffId + '/name', baseSkillDisplayName(skill));
        pair('baseSkills/' + skill.buffId + '/description', skill.description);
        if (skill.description) (record.buffs[draftKey(skill.description)] ??= []).push(skill.buffId);
      }
      for (const term of skill.keywords ?? []) terms.set(term.term, term);
    }
    for (const mod of op.modules ?? []) {
      if (!mod.moduleId) continue;
      const path = 'modules/' + mod.moduleId;
      pair(path + '/name', mod.name);
      pair(path + '/missions/0', mod.mission?.requirement1);
      pair(path + '/missions/1', mod.mission?.requirement2);
      mod.stages.forEach((stage, index) => {
        if (!stage.effectText) return;
        const labels = (stage.effectLabel ?? '').split(' · ');
        const split = stage.effectText.split('\n');
        const lines = labels.length > 1 && split.length === labels.length ? split : [stage.effectText];
        lines.forEach((line, i) => pair(path + '/stages/' + index + '/effects/' + i + '/text', line));
      });
    }
    for (const summon of summons[id] ?? []) {
      pair('summons/' + summon.id + '/name', summon.name);
      pair('summons/' + summon.id + '/description', summon.description);
    }
    for (const block of ['basicInfo', 'physicalExam'] as const) {
      Object.entries(op[block] ?? {}).forEach(([label, value], i) => {
        pair(block + '/' + i + '/0', label);
        pair(block + '/' + i + '/1', value);
      });
    }
    for (const file of op.files ?? []) {
      pair('files/' + file.section + '/title', file.section);
      pair('files/' + file.section + '/text', file.description);
    }
    const voices = getOperatorVoiceData(id);
    if (voices) for (const [set, rows] of [[id, voices.lines] as const, ...(voices.skinVoices ?? []).map(voice => [voice.id, voice.lines] as const)]) {
      for (const line of rows) {
        const path = 'voices/' + set + '/' + line.id;
        pair(path + '/title', line.title);
        pair(path + '/text', line.text, line.title);
      }
    }
    write(id, record);
    index.push({ id, name: op.name });
  }
  write('index', index.sort((a, b) => a.name.localeCompare(b.name, 'en')));
  write('synergies', { sections: { synergies: synergySources }, reference: {}, buffs: {} } satisfies GameSources);

  function glossary(language: string) {
    const values = new Map<string, GlossaryEntry>();
    return {
      include(words?: Record<string, RecordTextTerm>) {
        termFields(words, row => {
          const english = terms.get(row.term);
          const reference = row.field === 'name' ? english?.name : row.field === 'description' ? english?.definition : undefined;
          values.set(termKey(row.term, row.field, row.value), { ...row, english: reference });
        });
      },
      write() { write('glossary-' + language, [...values.values()]); },
    };
  }
  if (fs.existsSync('data/official-record-text.json')) {
    const source = JSON.parse(fs.readFileSync('data/official-record-text.json', 'utf8'));
    for (const lang of RECORD_TEXT_LANGUAGES) {
      const current = glossary(lang);
      for (const file of recordTextFiles(source, lang).values()) current.include(file.terms);
      current.write();
    }
  }
  return glossary;
}

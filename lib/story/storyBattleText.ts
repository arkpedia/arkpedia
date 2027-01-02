import pin from '../../config/story-battle.json';
import { battleStages, type BattleStage } from './storyBattle';
import { battleBucket, validBattleRows, type BattleRow } from './storyBattleRows.mjs';
import { isStoryLanguage, type StoryLanguage } from './readerLanguage';
import { readStoryTextShard } from './storyTextShard';
import { doctorName, prepareRegionalDoctorText, displayRegionalDoctorLines } from './storyDoctor';

export function battleTextFile(stage:BattleStage, language:StoryLanguage) {
  if (!isStoryLanguage(language) || !battleStages(stage.chapter).some(entry => entry.id === stage.id)) return;
  const edition:{ missing?:string[]; digests:Record<string,string> } = pin.languages[language];
  if (edition.missing?.includes(stage.id)) return;
  const number = battleBucket(stage.id);
  const { digests } = edition;
  if (!digests[number]) return;
  return { url:'/story-reader-supplement/' + pin.revision + '/battle/' + language + '/' + number + '.json',
    hash:digests[number] };
}

async function readStage(stage:BattleStage, language:StoryLanguage, signal:AbortSignal, fetchImpl:typeof fetch) {
  const file = battleTextFile(stage, language);
  const payload = await readStoryTextShard(file, 128 * 1024, signal, fetchImpl) as {
    version?:number; revision?:string; language?:string; stages?:Record<string,{id?:string;rows?:unknown}>;
  } | undefined;
  const entry = payload?.stages?.[stage.id];
  if (payload?.version !== 1 || payload.revision !== pin.source || payload.language !== language ||
      entry?.id !== stage.chapter || !validBattleRows(entry.rows)) return;
  return entry.rows as BattleRow[];
}

/** Use one complete local-language shard, or the English source in full.
 * Neither failed requests nor a change of preference should mix languages. */
export async function loadBattleText(stage:BattleStage, language:StoryLanguage, signal:AbortSignal, fetchImpl = fetch) {
  if (!isStoryLanguage(language)) return;
  const languages:StoryLanguage[] = language === 'en' ? ['en'] : [language, 'en'];
  for (const candidate of languages) {
    const rows = await readStage(stage, candidate, signal, fetchImpl);
    if (signal.aborted) return;
    if (rows) return { language:candidate, rows };
  }
}

export function battleLine(text:string, language:StoryLanguage, rawName:string) {
  if (!text.includes('{@nickname}')) return text;
  const name = doctorName(rawName);
  if (language === 'en') return text.replace(/(?:Dr\.\s*)?\{@nickname\}/g, token =>
    !name ? 'Doctor' : token.startsWith('{') ? name : 'Dr. ' + name);
  return displayRegionalDoctorLines([{ kind:'narration', text:prepareRegionalDoctorText(text) }], language, rawName)[0].text;
}

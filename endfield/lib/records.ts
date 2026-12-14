import type { OperatorVoiceData, OperatorVoiceLine, OperatorVoicePack } from '@/lib/operators/operatorVoices';

const languages = { EN: 'English', JP: 'Japanese', CN: 'Chinese', KR: 'Korean' } as const;
export type Pack = keyof typeof languages;
export type TranslationPack = Exclude<Pack, 'EN'>;
export interface Captions { code: TranslationPack; lines: Record<string, string> }

export function actorPack(language: string) {
  return (Object.keys(languages) as Pack[]).find(code => languages[code] === language)?.toLowerCase();
}

interface VoiceLine {
  id: string;
  category: string;
  title: string;
  text: string;
  unlock: string;
  audio?: Partial<Record<Pack, string>>;
  translations?: Partial<Record<Exclude<Pack, 'EN'>, string>>;
}

export interface Rank {
  level: number;
  description: string;
  stats: { name: string; value: string }[];
}
export interface OperatorRecord {
  id: string;
  files: { id: string; title: string; text: string; unlock: string }[];
  lines: VoiceLine[];
  audioCredit?: { source: string };
  potentials: { level: number; name: string; description: string }[];
  talents: { level: number; name: string; description: string; unlock: string }[];
  skillRanks: Record<string, Rank[]>;
}

// Rank descriptions frequently stay unchanged as the numbers increase. Keep one copy
// of the common text and use standalone captions for the three optional transcript packs.
export function operatorPageRecord(record: OperatorRecord): OperatorRecord {
  const lines = record.lines.map(({ id, category, title, text, unlock, audio }) => ({
    id, category, title, text, unlock, ...(audio ? { audio } : {}),
  }));
  const skillRanks = Object.fromEntries(Object.entries(record.skillRanks).map(([id, ranks]) => [
    id, ranks.map((rank, i) => i > 0 && rank.description === ranks[0].description ? { ...rank, description: '' } : rank),
  ]));
  return { ...record, lines, skillRanks };
}

const audioBase = 'https://endfield.wiki.gg/images/';

function filename(line: VoiceLine, language: Pack) {
  const name = line.audio?.[language];
  return name && /^[\p{L}\d_.'()% -]+\.ogg(?:\?[a-f\d]+)?$/iu.test(name) ? name : null;
}

export function voiceCatalogue(lines: VoiceLine[], actors: Record<string, string>) {
  const names = new Map(lines.map(line => [line.id, line]));
  const locales = Object.keys(languages) as Pack[];
  const data: OperatorVoiceData = {
    textLocale: 'en',
    lines: lines.map((line, order) => ({
      id: line.id, title: line.title, text: line.text, status: 'current', order,
      category: line.category === 'Combat' ? 'combat' : line.category === 'Exploration' ? 'special' : 'profile',
      unlock: line.unlock || null,
      availablePacks: locales.filter(code => filename(line, code)).map(code => code.toLowerCase()),
    })),
    packs: locales.map(code => {
      const label = languages[code];
      return {
        id: code.toLowerCase(), label, actors: actors[label] ? [actors[label]] : [], status: 'current',
        audioTemplate: lines.some(line => filename(line, code)) ? audioBase : null,
      };
    }),
  };
  function recordingUrl(line: OperatorVoiceLine, pack: OperatorVoicePack) {
    const original = names.get(line.id);
    const name = original && filename(original, pack.id.toUpperCase() as Pack);
    return name ? audioBase + name : null;
  }
  const lineGroup = (line: OperatorVoiceLine) => names.get(line.id)?.category ?? line.category;
  return { data, recordingUrl, lineGroup };
}

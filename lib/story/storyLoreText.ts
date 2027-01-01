import pin from '../../config/story-lore.json';
import tutorials from '../../config/story-tutorials.json';
import { isStoryLanguage, type StoryLanguage } from './readerLanguage';
import { loreRoutes, loreTheme, tutorialTheme } from './storyLore';
import { validLore, validLoreRoutes, validTutorials, type LoreGroups, type LoreKind, type LoreEntry, type LoreLine } from './storyLoreRows.mjs';
import { readStoryTextShard } from './storyTextShard';

export function loreFile(id:string, language:StoryLanguage, route?:string) {
  if (!isStoryLanguage(language)) return;
  if (tutorialTheme(id) && route === undefined) {
    return { url:'/story-reader-supplement/' + tutorials.revision + '/tutorials/' + language + '.json',
      hash:tutorials.hashes[language], source:tutorials.source, metadata:undefined };
  }
  if (loreTheme(id) !== id) return;
  if (route !== undefined && (!loreRoutes(id).some(link => link.id === route) ||
      id === 'act1sandbox' && language === 'cn')) return;
  const hashes:Record<string,string> = pin.languages[language].hashes;
  const archives:Record<string,string> = pin.archived;
  if (!Object.hasOwn(hashes, id)) return;
  const source = ['en','jp','kr'].includes(language) && Object.hasOwn(archives, id) ? archives[id] : pin.source;
  const metadata = id === 'sandbox_2' && ['en','jp','kr'].includes(language) ? pin.v3Metadata : undefined;
  return { url:'/story-reader-supplement/' + pin.revision + '/lore/' + language + '/' + id + '.json',
    hash:hashes[id], source, metadata };
}

/** Never combine records or links across regions. A missing translation
 * or failed validation falls back to a complete English theme. */
export async function loadLore(id:string, language:StoryLanguage, signal:AbortSignal, fetchImpl = fetch, route?:string) {
  if (!isStoryLanguage(language)) return;
  const languages:StoryLanguage[] = language === 'en' ? ['en'] : [language, 'en'];
  const tutorial = tutorialTheme(id);
  for (const candidate of languages) {
    const file = loreFile(id, candidate, route);
    if (!file) continue;
    if (tutorial) {
      const data = await readStoryTextShard(file, 32 * 1024, signal, fetchImpl);
      if (signal.aborted) return;
      if (validTutorials(data, file.source, candidate)) {
        return { language:candidate, groups:data.chapters[tutorial], selected:undefined };
      }
      continue;
    }
    const data = await readStoryTextShard(file, 1024 * 1024, signal, fetchImpl) as {
      version?:number; source?:string; metadata?:string; language?:string; id?:string; groups?:unknown; routes?:unknown;
    } | undefined;
    if (signal.aborted) return;
    if (data?.version === 1 && data.source === file.source && data.metadata === file.metadata && data.id === id &&
        data.language === candidate && validLore(id, data.groups) && validLoreRoutes(id, data.groups, data.routes)) {
      const selected = data.routes?.find(link => link.id === route);
      if (route !== undefined && !selected) continue;
      return { language:candidate, groups:data.groups, selected };
    }
  }
}

export type LoreResult = { kind:LoreKind; entry:LoreEntry; variant?:string; search:string };
const normalized = (value:string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

function dialogueText(lines:LoreLine[]):string {
  return lines.map(line => 'text' in line ? [line.speaker, line.text].join(' ') :
    line.choices.map(choice => choice.label + ' ' + dialogueText(choice.lines)).join(' ')).join(' ');
}

export function loreIndex(groups:LoreGroups) {
  const kinds = Object.keys(groups) as LoreKind[];
  const rows:LoreResult[] = [];
  const targets = new Map<string,LoreResult>();
  for (const kind of kinds) {
    const entries = [...(groups[kind] ?? [])].sort((a,b) => Number(!!b.entrance) - Number(!!a.entrance));
    const totals = new Map<string,number>(), seen = new Map<string,number>();
    for (const { title } of entries) totals.set(title, (totals.get(title) ?? 0) + 1);
    for (const entry of entries) {
      const { title, text, detail } = entry;
      const current = (seen.get(title) ?? 0) + 1;
      seen.set(title, current);
      const total = totals.get(title)!;
      const variant = total > 1 ? current + '/' + total : undefined;
      const search = normalized([title, text, detail, entry.lines && dialogueText(entry.lines)].join(' '));
      const result = { kind, entry, variant, search };
      rows.push(result);
      targets.set(kind + '/' + entry.id, result);
    }
  }
  return { kinds, rows, targets };
}

export function loreResults(rows:LoreResult[], kind:string, query:string) {
  const needle = normalized(query);
  return rows.filter(row => (!kind || row.kind === kind) && (!needle || row.search.includes(needle)));
}

import type { LoreEntry, LoreLine } from './storyLoreRows.mjs';

type Utterance = Extract<LoreLine,{ text:string }>;
type Reply = Extract<LoreLine,{ choices:unknown }>;
type PathLine = Utterance | (Reply & { decision:number; answer?:number });

/** Follow explicit predicate bodies. A missing answer stops the route,
 * including subsequent conversations, until the reader chooses or jumps. */
export function lorePath(entries:LoreEntry[], answers:number[][], from = 0) {
  let paused = false;
  return entries.map((entry,index) => {
    if (index < from || paused) return;
    const path:PathLine[] = [];
    let cursor = 0;
    function visit(lines:LoreLine[]) {
      for (const line of lines) {
        if (paused) return;
        if ('text' in line) { path.push(line); continue; }
        const decision = cursor++;
        const choice = answers[index]?.[decision];
        const answer = Number.isInteger(choice) && line.choices[choice] ? choice : undefined;
        path.push({ ...line, decision, answer });
        if (answer === undefined) { paused = true; return; }
        visit(line.choices[answer].lines);
      }
    }
    visit(entry.lines ?? []);
    return path;
  });
}

/** A different answer can change the meaning of every later choice.
 * Keep only its prefix. Nothing is stored on disk or in shared progress. */
export function chooseLoreReply(answers:number[][], part:number, decision:number, choice:number) {
  if (answers[part]?.[decision] === choice) return answers;
  const before = Array.from({ length:part }, (_, n) => answers[n] ?? []);
  return [...before,[...(answers[part] ?? []).slice(0,decision),choice]];
}

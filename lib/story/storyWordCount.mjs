// Match the English compiler. The reader inserts "Choice: ..." summaries
// for display, and these would count the same reply a second time.
export function storyWords(lines) {
  let words = 0;
  for (const line of lines) {
    if (line.kind === 'choice' && line.text.startsWith('Choice: ')) continue;
    words += line.text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  }
  return words;
}

export const defaultWordsPerMinute = 220;
export const estimateMinutes = words => Math.max(1, Math.ceil(words / defaultWordsPerMinute));

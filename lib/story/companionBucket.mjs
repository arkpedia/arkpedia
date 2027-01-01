/** Stable grouping by chapter and bookmark. Never depend on list order. */
export function companionBucket(id, index) {
  let bucket = 0;
  for (const char of id + '/' + index) bucket = (31 * bucket + char.charCodeAt(0)) % 64;
  return bucket;
}

const fields = new Set(['kind', 'text', 'speaker', 'card', 'caption', 'decision', 'branch', 'join', 'stageText']);
const text = value => typeof value === 'string' && !!value.trim();
const stringList = values => Array.isArray(values) && values.length && values.every(text);

/** Only text and the structure required for alignment belong in a shard.
 * Never import regional frames, media, navigation, row IDs or account keys. */
export function companionTextRows(rows) {
  return Array.isArray(rows) && rows.length > 0 && rows.every((line, i) => {
    if (!line || !text(line.text) || Object.keys(line).some(key => !fields.has(key)) ||
      !['dialogue', 'narration', 'choice'].includes(line.kind) ||
      (line.speaker !== undefined && !text(line.speaker)) ||
      (line.caption !== undefined && !text(line.caption))) return false;
    if (line.card !== undefined && !['sticker', 'subtitle'].includes(line.card)) return false;
    if (line.decision !== undefined && (!Array.isArray(line.decision) || !line.decision.length ||
      !line.decision.every(reply => text(reply?.label) && text(reply.value)))) return false;
    if (line.branch !== undefined && (!Number.isInteger(line.branch?.decision) || line.branch.decision >= i ||
      !rows[line.branch.decision]?.decision || !stringList(line.branch.values))) return false;
    if (line.join !== undefined && !Number.isInteger(line.join)) return false;
    return line.stageText === undefined || (Array.isArray(line.stageText) && line.stageText.every(cue =>
      ['speech', 'subtitle', 'sticker', 'clear'].includes(cue?.kind) &&
      (cue.ink === undefined || (Array.isArray(cue.ink) && cue.ink.every(run =>
        Number.isInteger(run?.start) && Number.isInteger(run?.end) && run.start >= 0 && run.end > run.start)))));
  });
}

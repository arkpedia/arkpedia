/** A transcript is inert text with common-join responses. No images,
 * executable cues, People IDs or reader addresses can enter this format. */
export function battleBucket(stageId) {
  let hash = 0;
  for (const char of stageId) hash = (31 * hash + char.charCodeAt(0)) % 16;
  return hash;
}

const text = value => typeof value === 'string' && !!value.trim() && value.length <= 2048;
const only = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => fields.includes(key));
export function validBattleRows(rows) {
  return Array.isArray(rows) && rows.length > 0 && rows.length <= 512 && rows.every(row => {
    if (only(row, ['text', 'speaker'])) return text(row.text) && (row.speaker === undefined || text(row.speaker));
    return only(row, ['choices']) && Array.isArray(row.choices) && row.choices.length >= 1 && row.choices.length <= 2 &&
      row.choices.every((option, i) => only(option, ['label', 'value']) && text(option.label) && option.value === String(i + 1));
  });
}

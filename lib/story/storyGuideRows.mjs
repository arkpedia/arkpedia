const sequence = {
  first:[4,14,5,7], after:[1], restart:[3], second:[3,12,2,2,3,3,2,1,3],
};

const only = (value,keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => keys.includes(key));
const plain = value => typeof value === 'string' && value.length <= 512 && !/[<>\\]/.test(value);

/** Fixed, inert text. The two transitions are alternative explanations,
 * kept separate even when both fit on a single screen. */
export function validGuide(data, revision, language) {
  if (!only(data,['version','revision','language','groups']) || data.version !== 1 ||
      data.revision !== revision || data.language !== language || !only(data.groups,Object.keys(sequence))) return false;
  return Object.entries(sequence).every(([group,counts]) => {
    const parts = data.groups[group];
    if (!Array.isArray(parts) || parts.length !== counts.length) return false;
    return parts.every((part,i) => {
      const bridge = group === 'after' || group === 'restart';
      const path = bridge ? 'obt/guide/beg/1' + (group === 'after' ? 'a' : 'b') + '_guide_1to2' :
        'obt/tutorial/level/guide_0' + (group === 'first' ? 1 : 2) + '_' + 'abcdefghi'[i];
      return only(part,['path','oid','rows']) && part.path === path && /^[a-f0-9]{40}$/.test(part.oid) &&
        Array.isArray(part.rows) && part.rows.length === counts[i] && part.rows.every((r,n) =>
          only(r,['speaker','runs','instruction']) && plain(r.speaker) && r.speaker.trim() &&
          (r.instruction === undefined || !bridge && r.instruction === true) &&
          Array.isArray(r.runs) && [1,3,5].includes(r.runs.length) && r.runs.every(plain) && r.runs.join('').trim() &&
          r.runs.join('').includes('{@nickname}') === (group === 'restart' && n === 1));
    });
  });
}

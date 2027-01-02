// Shared by the offline compiler and browser. Only plain title rows can cross
// this boundary. English address numbers may be sparse and must never repeat.
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => record(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const title = value => typeof value === 'string' && value.length <= 180 && !!value.trim() &&
  !/[<>\\\r\n]/.test(value);

export function validLanguageTitles(data, revision, language) {
  if (!exact(data,['version','revision','language','groups']) || data.version !== 1 ||
    data.revision !== revision || data.language !== language || !record(data.groups) || !Object.keys(data.groups).length) return false;
  const stages = new Set();
  return Object.entries(data.groups).every(([id, group]) => {
    const keys = group?.battles ? ['title','sections','battles'] : ['title','sections'];
    if (!/^[a-z0-9_]{1,80}$/.test(id) || id in Object.prototype || !exact(group, keys) ||
      !title(group.title) || !Array.isArray(group.sections)) return false;
    if (group.battles) {
      if (!Array.isArray(group.battles) || !group.battles.length) return false;
      for (const row of group.battles) {
        if (!exact(row, ['stageId','code','original','title']) || typeof row.stageId !== 'string' ||
          !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(row.stageId) || row.stageId in Object.prototype || stages.has(row.stageId) ||
          !title(row.code) || !/^[a-z0-9-]+$/i.test(row.code) || !title(row.original) || !title(row.title)) return false;
        stages.add(row.stageId);
      }
    }
    const seen = new Set();
    return group.sections.every(row => {
      if (!exact(row, ['index','code','original','title']) || !Number.isSafeInteger(row.index) || row.index < 0 ||
        seen.has(row.index) || !(row.code === '' || title(row.code)) || !title(row.original) || !title(row.title)) return false;
      seen.add(row.index);
      return true;
    });
  });
}

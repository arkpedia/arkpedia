// A chapter stays in a single file, independent of catalogue ordering.
// English uses one small file for the additional archive summaries.
export function synopsisBucket(id, language) {
  if (language === 'en') return 0;
  let bucket = 0;
  for (const char of id) bucket = (bucket * 31 + char.charCodeAt(0)) % 16;
  return bucket;
}

const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export function validSynopsisFile(data, revision, language, bucket) {
  if (!object(data) || Object.keys(data).length !== 5 || data.version !== 1 || data.revision !== revision ||
      data.language !== language || data.bucket !== bucket || !object(data.rows) || !Object.keys(data.rows).length) return false;
  return Object.entries(data.rows).every(([key, row]) => {
    const id = key.split('/')[0];
    return /^[a-z0-9_]{1,80}\/(0|[1-9]\d{0,3})$/.test(key) && !(id in Object.prototype) &&
      synopsisBucket(id,language) === bucket && object(row) && Object.keys(row).length === 3 &&
      typeof row.path === 'string' && /^(activities|obt)(\/[a-z0-9_-]+)+$/.test(row.path) && hash(row.english) &&
      typeof row.text === 'string' && row.text === row.text.trim() && !!row.text && row.text.length <= 1024 &&
      !row.text.includes('\0') && !/[<>\uFFFD]/u.test(row.text);
  });
}

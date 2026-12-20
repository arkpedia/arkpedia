import { operatorBuildData, type PageRecords } from '@/endfield/lib/pageData';
import { loadRelease } from '@/lib/content/release';
import { packOperatorBuild } from './endfieldBuildRows';

/** The verified release object is stable only for this deployment and
 * revision. Keep completed game tables, never a request's promise, listing,
 * sponsor clock or other site settings. Local files have no immutable key. */
export function buildSnapshotReader(current: () => Promise<object | undefined>) {
  const prepared = new WeakMap<object, ReturnType<typeof packOperatorBuild>>();
  return async (records: PageRecords) => {
    let release = await current();
    for (let attempt = 0; ; attempt++) {
      const ready = release && prepared.get(release);
      if (ready) return ready;
      const source = await operatorBuildData(records, null);
      const after = release && await current();
      // If a cold read straddled a pointer change, read all inputs again.
      // Under continuous changes, serve the fresh read without retaining it.
      if (after !== release && attempt === 0) {
        release = after;
        continue;
      }
      if (!source) return null;
      const page = packOperatorBuild(source);
      if (release && after === release) prepared.set(release, page);
      return page;
    }
  };
}

export const operatorBuildSnapshot = buildSnapshotReader(loadRelease);

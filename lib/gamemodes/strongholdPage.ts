import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import type { StrongholdData, alliancesForPicker } from './stronghold';
import { packGuideRows, restoreGuideRows } from './strongholdGuideRows';

/** The release contains the same complete season for both readers. */
export interface StrongholdSource {
  data: StrongholdData;
  picker: ReturnType<typeof alliancesForPicker>;
}

/** Older seasons can lack an icon, stack, milestone or handbook slug. Preserve
 * absent fields as well as explicit nulls when selecting the reader's columns. */
function select<T extends object, K extends keyof T>(rows: T[], ...keys: K[]): Pick<T, K>[] {
  return rows.map(row => {
    const result = {} as Pick<T, K>;
    for (const key of keys) if (Object.hasOwn(row, key)) result[key] = row[key];
    return result;
  });
}

const operatorFields = [
  'operator', 'tier', 'alliances', 'base_attribute', 'promoted_attribute', 'stacks', 'stacks_promoted', 'icon',
] as const;
const pickerFields = ['alliance_type', 'alliance', 'effect', 'operators_to_activate', 'icon'] as const;

// The picker has the effect text. The companion consults the season's own
// alliance list (which can differ from the picker) for activation milestones.
function alliances(data: StrongholdData) {
  return select(data.alliances, 'alliance_type', 'alliance', 'milestones', 'noStack');
}

/** The guide also hosts the embedded and picture-in-picture companion. */
function guideView({ data, picker }: StrongholdSource) {
  return {
    data: {
      ...data,
      operators: select(data.operators, ...operatorFields, 'role', 'in_game_role'),
      alliances: alliances(data),
    },
    picker: select(picker, ...pickerFields, 'operators', 'warning'),
  };
}

/** The standalone page and its pop-out do not render the reference tabs. */
function companionView({ data, picker }: StrongholdSource) {
  return {
    data: {
      ...('season' in data ? { season: data.season } : {}),
      operators: select(data.operators, ...operatorFields),
      alliances: alliances(data),
      strategies: select(data.strategies, 'leader', 'effect', 'icon', 'alliances', 'inactive_modes'),
      items: select(data.items, 'name', 'icon', 'gameId', 'alliance', 'can_give_bond'),
      enemyGroups: select(data.enemyGroups, 'group', 'icon'),
      bosses: select(data.bosses, 'name', 'icon', 'hidden', 'hp', 'slug'),
      tiers: data.tiers,
    },
    picker: select(picker, ...pickerFields),
  };
}

export type StrongholdGuideProps = ReturnType<typeof guideView>;
export type StrongholdCompanionProps = ReturnType<typeof companionView>;
export type CompanionOperator = StrongholdCompanionProps['data']['operators'][number];

export function packStrongholdGuide(props: StrongholdSource) {
  const { data, picker } = guideView(props);
  return packPageProps({ ...props, data: packGuideRows(data), picker }, ['picker']);
}

/** The app restores the picker columns first. Keep the guide's additional
 * references out of the standalone companion and its pop-out. */
export function restoreStrongholdGuide(props: {
  data: StrongholdGuideProps['data'] | PackedPage;
  picker: StrongholdGuideProps['picker'];
}) {
  return { ...props, data: restoreGuideRows(props.data) };
}

export function packStrongholdCompanion(props: StrongholdSource) {
  const { data, picker } = companionView(props);
  return { ...props, data: packPageProps(data, ['operators', 'items', 'strategies']), picker };
}

export function restoreStrongholdPage<Data extends object, Picker>(props: { data: Data | PackedPage; picker: Picker }) {
  return { ...props, data: unpackPageProps<Data>(props.data) };
}

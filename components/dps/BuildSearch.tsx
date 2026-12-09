import { useMemo, useState } from 'react';
import SearchInput from '@/components/ui/SearchInput';
import { ContentImg } from '@/components/content/ContentImage';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import { getOperatorIconPath, OPERATOR_PORTRAIT_PLACEHOLDER } from '@/lib/operators/operatorIcon';
import { getBranchIconPath } from '@/lib/operators/classBranchIcons';
import type { Profile } from '@/lib/dps/calculator';
import { normalizeForSearch } from '@/lib/search/searchNormalize';
import { operatorSearchMatcher } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useDpsWords } from './words';
import css from './Dps.module.css';

export interface SearchChoice {
  id: string;
  name: string;
  detail?: string;
  code?: string | null;
  icon?: string | null;
  rarity?: number;
  subclass?: string;
  aliases?: string[];
}

export function operatorChoice(p: Profile): SearchChoice {
  return { id: p.id, name: p.name, detail: p.region === 'CN' ? 'CN' : undefined,
    icon: p.icon ?? getOperatorIconPath(p), rarity: p.rarity, subclass: p.subclass, aliases: p.aliases };
}
export default function BuildSearch({
  label,
  placeholder,
  choices,
  pick,
  operators = false,
}: {
  label: string;
  placeholder: string;
  choices: SearchChoice[];
  pick: (id: string) => void;
  operators?: boolean;
}) {
  const [query, setQuery] = useState('');
  const { t } = useDpsWords();
  const { branchName } = useOfficialRecordNames();
  const { aliases } = useOperatorSearchCatalogue(operators && !!query.trim());
  const index = useMemo(
    () =>
      operators ? [] : choices.map((choice) => ({
        choice,
        name: normalizeForSearch(choice.name),
        code: normalizeForSearch(choice.code || ''),
        aliases: (choice.aliases ?? []).map(normalizeForSearch),
      })),
    [choices, operators],
  );
  const matches = useMemo(() => {
    const term = normalizeForSearch(query.trim());
    if (!term) return choices.slice(0, 50);
    if (operators) {
      const rank = operatorSearchMatcher(query, aliases);
      return choices.filter(choice => Number.isFinite(rank(choice)))
        .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, 50);
    }
    return index
      .map(({ choice, name, code, aliases }) => ({
        choice,
        score:
          name === term || code === term || choice.id === term || aliases.includes(term)
            ? 0
            : name.startsWith(term) || code.startsWith(term) || aliases.some(alias => alias.startsWith(term))
              ? 1
              : name.includes(term) || choice.id.includes(term) || code.includes(term) || aliases.some(alias => alias.includes(term))
                ? 2
                : 3,
      }))
      .filter((row) => row.score < 3)
      .sort((a, b) => a.score - b.score)
      .slice(0, 50)
      .map((row) => row.choice);
  }, [choices, index, query, operators, aliases]);
  return (
    <SearchInput
      label={label}
      placeholder={placeholder}
      value={query}
      onChange={setQuery}
      suggestions={matches}
      suggestOnEmpty
      getKey={(item) => item.id}
      suggestLabel={t('search.results', { label })}
      emptyText={t('search.empty')}
      describeSuggestion={item => !item.rarity ? undefined : item.subclass
        ? t('search.describe.branch', { rarity: item.rarity, branch: branchName(item.subclass) }) : t('search.describe', { rarity: item.rarity })}
      renderSuggestion={(item) => {
        const branchIcon = getBranchIconPath(item.subclass);
        return <>
          <ContentImg className={css.searchIcon} src={item.icon ?? OPERATOR_PORTRAIT_PLACEHOLDER} width={30} height={30} alt="" />
          <span className={css.searchIdentity}>
            <span>{item.name}{item.detail && <> <small>{item.detail}</small></>}</span>
            {item.rarity && <small className={css.searchMeta} aria-hidden="true">
              <Rarity n={rarityLevel(item.rarity)} />
              {branchIcon && <OperatorGameIcon label={branchName(item.subclass!)} src={branchIcon} size={14} />}
              {item.subclass && branchName(item.subclass)}
            </small>}
          </span>
        </>;
      }}
      onPick={(item) => {
        pick(item.id);
        setQuery('');
      }}
    />
  );
}

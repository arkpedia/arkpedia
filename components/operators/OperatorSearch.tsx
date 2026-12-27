import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import Image from '@/components/content/ContentImage';
import SearchInput from '@/components/ui/SearchInput';
import { operatorHref, OperatorSection } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { portraitPath } from '@/lib/account/portraits';
import { searchTemporaryOperators, temporaryPageName } from '@/lib/operators/temporaryOperators';
import { getOperatorSearchResults } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import type { Operator } from '@/lib/operators/operatorTypes';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

/**
 * The operator page's jump-to-operator field, in the page header: the site's
 * SearchInput with suggestions (it was a hand-built listbox, and a second, dialog
 * version for a narrow artwork column the header no longer has). Enter opens the
 * highlighted match, or the first one when nothing is highlighted -- the field's
 * old behaviour, kept because it is how a reader who knows the name moves on.
 * The next operator opens at `section`, the one the reader is on (operatorHref).
 */
export default function OperatorSearch({ section }: { section: OperatorSection | null }) {
  const router = useRouter();
  const { operators, temporary, loading } = useOperatorSearchCatalogue(true);
  const [query, setQuery] = useState('');
  const text = useSiteText(OPERATOR_TEXT);
  const results = useMemo(() => {
    const standard = getOperatorSearchResults(operators, query).map(op => ({
      name: op.name, label: op.name, icon: getOperatorIconPath(op as Operator),
    }));
    if (!temporary?.length || !query.trim()) return standard;
    const recruits = searchTemporaryOperators(temporary, query).map(op => ({
      name: temporaryPageName(op), label: `${op.name} · ${op.mode}`, icon: portraitPath(op.id + '#1'),
    }));
    if (!recruits.length) return standard;
    // Preserve exact names ahead of substring and spelling suggestions in both lists.
    const key = query.toLowerCase().trim();
    const rank = (name: string) => name.toLowerCase() === key ? 0 : name.toLowerCase().startsWith(key) ? 1 : 2;
    return [...standard, ...recruits].sort((a, b) => rank(a.name) - rank(b.name)).slice(0, 8);
  }, [operators, temporary, query]);

  useEffect(() => { setQuery(''); }, [router.asPath]);

  function select(name: string) {
    setQuery('');
    void router.push(operatorHref(name, section));
  }

  return (
    <SearchInput
      label={text('roster.search')}
      name="operator-jump"
      placeholder={text('search.placeholder')}
      value={query}
      onChange={setQuery}
      suggestions={results}
      getKey={(operator) => operator.name}
      renderSuggestion={(operator) => <>
        <Image src={operator.icon} alt="" width={32} height={32} />
        <span>{operator.label}</span>
      </>}
      onPick={(operator) => select(operator.name)}
      suggestLabel={text('search.matching')}
      emptyText={loading ? text('roster.loading') : text('search.none')}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.defaultPrevented && results.length) {
          event.preventDefault();
          select(results[0].name);
        }
      }}
    />
  );
}

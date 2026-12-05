import { useEffect, useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorSearchResults } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import type { GuideDocument, GuideField, GuideValue } from '@/lib/dashboard/operatorGuide';
import type { SkillRecommendationEntry } from '@/lib/operators/operatorTypes';
import {
  dashboardErrorMessage,
  publicSiteOrigin,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import styles from './CampaignEditor.module.css';

const blankEntry: SkillRecommendationEntry = { mastery: 'm3', priority: 'main', order: null, explanation: null };
const ranks = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
const priorities = [{ value: 'main', label: 'Main' }, { value: 'sub', label: 'Sub' }, { value: '', label: 'Unranked' }] as const;

function MasteryFields({ entries, change }: { entries: SkillRecommendationEntry[]; change: (next: SkillRecommendationEntry[]) => void }) {
  function update(index: number, patch: Partial<SkillRecommendationEntry>) {
    change(entries.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  }
  function move(index: number, delta: -1 | 1) {
    const next = index + delta;
    if (next < 0 || next >= entries.length) return;
    const copy = [...entries];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    change(copy);
  }
  return (
    <>
      {!entries.length && (
        <p className="sub">No mastery recommendations yet. Add one below to set a priority and explanation.</p>
      )}
      {entries.map((entry, i) => (
        <fieldset className={styles.guideEntry} key={i}>
          <legend className="label-tag">Recommendation {i + 1}</legend>
          <div className={styles.guideControls}>
            <div>
              <span className="label-tag">Priority</span>
              <SegmentedControl
                label="Priority"
                options={priorities}
                value={String(entry.priority) === 'primary' ? 'main' : entry.priority ?? ''}
                onChange={value => update(i, { priority: value || null })}
              />
            </div>
            <label>
              Mastery level
              <StyledSelect
                label="Mastery level"
                value={entry.mastery ?? ''}
                onChange={level => update(i, { mastery: level || null })}
                options={['', 'm1', 'm2', 'm3'].map(value => ({ value, label: value.toUpperCase() || 'Unspecified' }))}
              />
            </label>
            <label>
              Order
              <StyledSelect
                label="Order"
                value={entry.order ?? ''}
                onChange={order => update(i, { order: order || null })}
                options={[...new Set([...ranks, entry.order ?? ''])].map(value => ({ value, label: value || 'Unspecified' }))}
              />
            </label>
          </div>
          <label>
            Explanation
            <textarea
              className="prose-input"
              rows={4}
              maxLength={5000}
              value={entry.explanation ?? ''}
              onChange={e => update(i, { explanation: e.target.value || null })}
            />
          </label>
          <div className={styles.entryActions}>
            {entries.length > 1 && (
              <>
                <button type="button" className="ghost btn-sm" disabled={i === 0} onClick={() => move(i, -1)}>
                  Move up
                </button>
                <button type="button" className="ghost btn-sm" disabled={i === entries.length - 1} onClick={() => move(i, 1)}>
                  Move down
                </button>
              </>
            )}
            <button
              className="ghost btn-sm"
              type="button"
              onClick={() => {
                if (window.confirm(`Remove recommendation ${i + 1}?`)) {
                  change(entries.filter((_, index) => i !== index));
                }
              }}
            >
              Remove recommendation
            </button>
          </div>
        </fieldset>
      ))}
      <button className="btn-sm" type="button" disabled={entries.length >= 12} onClick={() => change([...entries, { ...blankEntry }])}>
        Add recommendation
      </button>
    </>
  );
}

export default function OperatorGuides({ sample = false, onManageVideos }: { sample?: boolean; onManageVideos: (name: string) => void }) {
  const request = useDashboardRequest();
  const { operators, loading } = useOperatorSearchCatalogue(true);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [doc, setDoc] = useState<GuideDocument | null>(null);
  const [key, setKey] = useState('');
  const [draft, setDraft] = useState<GuideValue | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const preferredKeyRef = useRef('');

  const field = doc?.fields.find(row => row.key === key);
  const value = draft ?? field?.value;
  const restoring = !!field?.customized && draft === field.source;
  const dirty = restoring || (!!draft && JSON.stringify(draft) !== JSON.stringify(field?.value));
  const matches = getOperatorSearchResults(operators, query);
  const operator = operators.find(op => op.name === doc?.name);

  useUnsavedChangesGuard(dirty);

  useEffect(() => {
    if (!name) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await request(`/api/dashboard/operator-guides?operator=${encodeURIComponent(name)}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const result = await readDashboardJson<GuideDocument & { error?: string }>(response);
        if (!response.ok || !result || !Array.isArray(result.fields)) {
          throw new Error(dashboardErrorMessage(response, result, 'Could not load this operator’s guides.'));
        }
        if (controller.signal.aborted) return;
        setDoc(result);
        const preferred = preferredKeyRef.current
          ? result.fields.find(row => row.key === preferredKeyRef.current)
          : undefined;
        const target = preferred ?? result.fields.find(row => row.source.kind === 'mastery');
        setKey(target?.key ?? '');
        preferredKeyRef.current = '';
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && err.message || 'Could not load this operator’s guides.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [name, attempt, request]);

  function open(operatorName: string, preserveSelection = false) {
    preferredKeyRef.current = preserveSelection ? key : '';
    setQuery('');
    setName(operatorName);
    setAttempt(n => n + 1);
    setDoc(null);
    if (!preserveSelection) setKey('');
    setDraft(null);
    setMessage('');
    setError('');
  }

  function selectField(next: string) {
    setKey(next);
    setDraft(null);
    setError('');
    setMessage('');
  }

  async function publish(next: GuideValue | null) {
    if (!field || !doc || saving) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const response = await request(`/api/dashboard/operator-guides?operator=${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, revision: field.revision, source: field.source, value: next }),
      });
      const result = await readDashboardJson<GuideField & { refreshed?: boolean; error?: string }>(response);
      if (!response.ok || !result || !('key' in result)) {
        throw new Error(dashboardErrorMessage(response, result, 'Could not confirm publication.'));
      }
      setDoc({ ...doc, fields: doc.fields.map(row => (row.key === key ? (result as GuideField) : row)) });
      setDraft(null);
      setMessage(result.refreshed ? 'Published to the operator page.' : 'Saved. The operator page will update on its next refresh.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm publication.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.workspace} aria-label="Operator guides">
      <div className={styles.guideLayout}>
        <aside className={'panel ' + styles.guideSidebar}>
          <h2 className="section-title">Find operator</h2>
          <p className="sub">Edit mastery recommendations and video guides for individual operators. Published changes go live immediately.</p>
          {dirty && <p className={styles.guideLockHint}>Save or discard changes before switching.</p>}
          <fieldset disabled={saving || dirty} className={styles.guidePicker}>
            <SearchInput
              label="Search operators"
              placeholder="Search operators…"
              value={query}
              onChange={setQuery}
              suggestions={matches}
              getKey={op => op.name}
              renderSuggestion={op => (
                <>
                  <ContentImg src={getOperatorIconPath(op)} width={32} height={32} alt="" />
                  {op.name}
                </>
              )}
              onPick={op => open(op.name)}
              suggestLabel="Matching operators"
              emptyText={loading ? 'Loading operators…' : 'No operators found.'}
            />
            {doc && (
              <>
                <div className={styles.operatorIdentity}>
                  {operator && <ContentImg src={getOperatorIconPath(operator)} width={48} height={48} alt="" />}
                  <h3 className="entity-title">{doc.name}</h3>
                </div>
                <button className="ghost btn-sm" type="button" onClick={() => onManageVideos(name)}>Manage videos</button>
                <div className={styles.guideList}>
                  {doc.fields
                    .filter(row => row.source.kind === 'mastery')
                    .map(row => (
                      <button
                        type="button"
                        key={row.key}
                        className="filter-chip"
                        aria-label={row.title}
                        title={row.title}
                        aria-pressed={row.key === key}
                        onClick={() => selectField(row.key)}
                      >
                        {row.icon && <ContentImg src={row.icon} width={24} height={24} alt="" />}
                        <span>
                          {row.source.kind === 'mastery' ? (
                            <>
                              Skill {row.key.slice(1)}
                              <span className={styles.skillName}>{row.title.slice(('Skill ' + row.key.slice(1)).length)}</span>
                            </>
                          ) : (
                            row.title
                          )}
                        </span>
                        {row.customized && <span className={styles.guideItemBadge}>Edited</span>}
                      </button>
                    ))}
                </div>
              </>
            )}
          </fieldset>
        </aside>
        <section className={'panel ' + styles.guideBody}>
          {!field || !value || value.kind !== 'mastery' ? (
            <>
              {error ? (
                <p role="alert">
                  {error}{' '}
                  <button type="button" className="btn-sm" onClick={() => open(name, true)}>
                    Retry
                  </button>
                </p>
              ) : (
                <p role="status">
                  {!name
                    ? 'Choose an operator to manage mastery priorities or videos.'
                    : !doc
                      ? 'Loading guides…'
                      : 'This operator has no mastery recommendations.'}
                </p>
              )}
            </>
          ) : (
            <>
              <div className={styles.guideHeading}>
                <h2 className="section-title">{field.title}</h2>
                <a
                  className="ghost"
                  href={`${publicSiteOrigin(sample)}${operatorHref(name, 'mastery')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View operator ↗
                </a>
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  void publish(restoring ? null : value);
                }}
              >
                <fieldset className={styles.guideForm} disabled={saving}>
                  <MasteryFields entries={value.entries} change={entries => setDraft({ kind: 'mastery', entries })} />
                  <div className={styles.actions}>
                    <button type="submit" className="primary btn-sm" disabled={!dirty}>
                      {restoring ? 'Restore source version' : 'Publish changes'}
                    </button>
                    {dirty && (
                      <button type="button" className="ghost" onClick={() => { setDraft(null); setError(''); }}>
                        Discard edits
                      </button>
                    )}
                    {field.customized && !dirty && (
                      <button type="button" className="ghost" onClick={() => setDraft(field.source)}>
                        Preview source version
                      </button>
                    )}
                  </div>
                </fieldset>
              </form>
              {error && (
                <p role="alert">
                  {error}{' '}
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => {
                      if (!dirty || window.confirm('Discard your edits and reload this guide?')) open(name, true);
                    }}
                  >
                    Reload guide
                  </button>
                </p>
              )}
              {(saving || dirty || message) && (
                <p role="status">{saving ? 'Publishing…' : dirty ? 'Unpublished edits' : message}</p>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  );
}

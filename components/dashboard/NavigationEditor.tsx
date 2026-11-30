import { useEffect, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { completeNavigation, defaultNavigation, validNavigation, type NavigationSettings } from '@/lib/nav/navigationSettings';
import { useDashboardRequest } from './DashboardRequest';
import PageVisibility from './PageVisibility';
import styles from './NavigationEditor.module.css';

function move<T>(list: T[], index: number, next: number) {
  const items = [...list];
  [items[index], items[next]] = [items[next], items[index]];
  return items;
}

export default function NavigationEditor({ sample }: { sample: boolean }) {
  const request = useDashboardRequest();
  const [saved, setSaved] = useState<NavigationSettings | null>(null);
  const [draft, setDraft] = useState(defaultNavigation);
  const [group, setGroup] = useState(defaultNavigation.groups[0].id);
  const [href, setHref] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request('/api/dashboard/navigation', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json() as NavigationSettings;
      if (controller.signal.aborted) return;
      setSaved(data);
      setDraft(completeNavigation(data.layout));
      setConflict(false);
    }).catch(() => { if (!controller.signal.aborted) setNotice('Navigation settings could not be loaded.'); });
    return () => controller.abort();
  }, [attempt, request]);

  function reload() {
    setNotice('');
    setSaved(null);
    setAttempt(value => value + 1);
  }

  async function save() {
    if (!saved) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await request('/api/dashboard/navigation', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout: draft, revision: saved.revision }),
      });
      const result = await response.json();
      if (!response.ok) {
        setConflict(response.status === 409);
        throw Error(result.error ?? 'Navigation could not be saved.');
      }
      setSaved(result);
      setDraft(completeNavigation(result.layout));
      setNotice('Navigation saved.');
      window.dispatchEvent(new Event('arkpedia:navigation-saved'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Navigation could not be saved.');
    } finally { setBusy(false); }
  }

  if (!saved) return notice ? <p role="alert">{notice} <button type="button" className="ghost btn-sm" onClick={reload}>Retry</button></p>
    : <p role="status">Loading navigation…</p>;

  const groupIndex = draft.groups.findIndex(menu => menu.id === group);
  const menu = draft.groups[groupIndex];
  const options = draft.groups.map(menu => ({ value: menu.id, label: menu.label || defaultNavigation.groups.find(row => row.id === menu.id)!.label }));
  if (defaultNavigation.items.some(item => item.group === 'loose')) options.push({ value: 'loose', label: 'Direct links' });
  const items = draft.items.filter(item => item.group === group);
  const item = items.find(item => item.href === href);
  const itemIndex = item ? items.indexOf(item) : -1;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved.layout);
  const valid = validNavigation({ layout: draft, revision: saved.revision });

  return <section className={styles.editor} aria-label="Navigation menu">
    <fieldset className={styles.fields} disabled={busy}>
    <div className={styles.toolbar}>
      <label>Menu<StyledSelect label="Menu" value={group} options={options}
        onChange={value => { setGroup(value); setHref(''); }} /></label>
      {menu && <>
        <label>Menu label<input value={menu.label} maxLength={20} onChange={event => setDraft(current => ({ ...current,
          groups: current.groups.map(row => row.id === group ? { ...row, label: event.target.value } : row),
        }))} /></label>
        <button type="button" className="ghost btn-sm" disabled={groupIndex === 0}
          onClick={() => setDraft({ ...draft, groups: move(draft.groups, groupIndex, groupIndex - 1) })}>Move menu earlier</button>
        <button type="button" className="ghost btn-sm" disabled={groupIndex === draft.groups.length - 1}
          onClick={() => setDraft({ ...draft, groups: move(draft.groups, groupIndex, groupIndex + 1) })}>Move menu later</button>
      </>}
    </div>
    <div className={styles.layout}>
      <section aria-label="Pages in this menu">
        <h2 className="section-title">Pages</h2>
        {items.length ? <ul className={styles.items}>{items.map(row => <li key={row.href}>
          <button type="button" aria-pressed={href === row.href} className="pick-card btn-bare" onClick={() => setHref(row.href)}>
            {row.label || row.href}
          </button>
        </li>)}</ul> : <p className="sub">This menu has no pages.</p>}
      </section>
      {item && <div>
        <div className={styles.toolbar}>
          <label>Page label<input value={item.label} maxLength={52} onChange={event => setDraft(current => ({ ...current,
            items: current.items.map(row => row.href === href ? { ...row, label: event.target.value } : row),
          }))} /></label>
          <label>Move to menu<StyledSelect label="Move to menu" value={group}
            options={options.filter(option => option.value !== 'loose' || defaultNavigation.items.some(row => row.href === href && row.group === 'loose'))} onChange={value => {
            setDraft({ ...draft, items: [...draft.items.filter(row => row !== item), { ...item, group: value }] });
            setGroup(value);
          }} /></label>
          {[-1, 1].map(offset => <button key={offset} type="button" className="ghost btn-sm"
            disabled={!items[itemIndex + offset]} onClick={() => setDraft({ ...draft,
              items: move(draft.items, draft.items.indexOf(item), draft.items.indexOf(items[itemIndex + offset])),
            })}>{offset < 0 ? 'Move page up' : 'Move page down'}</button>)}
        </div>
        <PageVisibility href={href} sample={sample} />
      </div>}
    </div>
    </fieldset>
    <div className={styles.toolbar}>
      <button type="button" className="primary btn-sm" disabled={!changed || !valid || busy || conflict} onClick={() => void save()}>Save navigation</button>
      {changed && <button type="button" className="ghost btn-sm" disabled={busy} onClick={conflict ? reload : () => {
        const layout = completeNavigation(saved.layout);
        setDraft(layout);
        setGroup(layout.items.find(row => row.href === href)?.group ?? group);
        setNotice('');
      }}>
        {conflict ? 'Reload navigation' : 'Discard navigation edits'}
      </button>}
      {!valid && <span className="sub">Enter a label for every page and a distinct label for each menu.</span>}
      <span role="status">{notice}</span>
    </div>
  </section>;
}

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import { beneficiaries, combinations, teamPlan } from '@/lib/is-planner/teamPlan';
import { community } from '@/lib/is-planner/guideNotes';
import { EvidenceLine, guideContext } from './CommunityAdvice';
import { LiveAdvice, type AdviceProps } from './OfferComparison';
import MapIcon from './MapIcon';
import css from './FloorMap.module.css';

type Settings = { dock: 'left' | 'right'; size: number; opacity: number };
const prefs = 'arkpedia.is7.panel.v1';
function settings(): Settings {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(prefs) ?? 'null'); } catch { /* private tab */ }
  return { dock: saved?.dock === 'left' ? 'left' : 'right',
    size: [300, 340, 400].includes(saved?.size) ? saved.size : 340,
    opacity: Number.isInteger(saved?.opacity) && saved.opacity >= 60 && saved.opacity <= 100 ? saved.opacity : 100 };
}

function SquadPlan({ inventory, route, floor }: AdviceProps) {
  const { operators = [], recruited = [], artifacts, owned } = inventory;
  const context = guideContext(inventory, floor, route?.ending.id);
  const plan = teamPlan(operators, recruited, route?.ending.id, context);
  const team = operators.filter(op => recruited.includes(op.id));
  const relics = artifacts.filter(item => owned.includes(item.id));
  const held = [...relics, ...inventory.parts?.filter(item => inventory.materials?.[item.id]) ?? []];
  const links = held.flatMap((item, i) => combinations(item, held.slice(i + 1)).map(pair => ({ item, ...pair })));
  const buffs = relics.map(item => ({ item, targets: beneficiaries(item, team) })).filter(row => row.targets.length);
  const filled = plan.slots.filter(row => row.member).length;
  return <>
    <div className={css.planTitle}><h3>{route?.ending.name ?? 'Balanced'} team</h3><span>{filled} / {plan.slots.length}</span></div>
    <p>{plan.tip}</p>
    <div className={css.roles}>{plan.slots.map(({ role, member, options }) => {
      const first = member ?? options[0];
      if (!first) return null;
      const evidence = community(first.id, first.name, true, context);
      return <details key={role}>
        <summary>
          {first.icon && <ContentImg src={first.icon} width={36} height={36} alt="" />}
          <span><small>{role}</small><b>{first.name}</b></span>
          <span data-covered={!!member}>{member ? 'On team' : 'Target'}</span>
        </summary>
        <div className={css.backups}>
          <p>{first.profession} · {first.branch}</p>
          <EvidenceLine evidence={evidence} />
          {options.length > Number(!member) && <small>Alternatives</small>}
          {options.filter(op => op.id !== first.id).map(op => <div key={op.id}>
            {op.icon && <ContentImg src={op.icon} width={26} height={26} alt="" />}{op.name} · {op.profession}
          </div>)}
        </div>
      </details>;
    })}</div>
    <p className="hint">Arkpedia estimates roles. Expand for guide sources and substitutes.</p>
    {!!(relics.length || links.length) && <div className={css.pairings}>
      <h3>Item synergies</h3>
      {links.map(({ item, other, reason }) => <div key={item.id + other.id}>
        <b>{item.name} + {other.name}</b><p>{reason}</p>
      </div>)}
      <details><summary>Operator matches · {buffs.length}</summary>
        {buffs.length ? buffs.map(({ item, targets }) => <div key={item.id}>
          <b>{item.name}</b><p>{targets.map(op => op.name).join(', ')}</p>
        </div>) : <p>No matches in the current rules. Check the item effects in game.</p>}
      </details>
    </div>}
  </>;
}

type Pip = { requestWindow: (options: { width: number; height: number }) => Promise<Window> };

export function Companion(props: AdviceProps & { children: ReactNode; next: string; held: boolean }) {
  const [prefsState, setPrefs] = useState(settings);
  const [pop, setPop] = useState<Window>();
  const [floating, setFloating] = useState(false);
  const { dock, size, opacity } = prefsState;
  const compact = !!pop || floating;
  function update(values: Partial<Settings>) {
    const next = { ...prefsState, ...values };
    setPrefs(next);
    try { localStorage.setItem(prefs, JSON.stringify(next)); } catch { /* preferences remain in memory */ }
  }
  useEffect(() => {
    if (!pop) return;
    const close = () => setPop(undefined);
    pop.addEventListener('pagehide', close);
    return () => { pop.removeEventListener('pagehide', close); pop.close(); };
  }, [pop]);
  async function detach() {
    const api = (window as Window & { documentPictureInPicture?: Pip }).documentPictureInPicture;
    if (!api) return setFloating(true);
    try {
      const panel = await api.requestWindow({ width: size + 24, height: 630 });
      panel.document.title = 'IS7 companion';
      panel.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach(node => panel.document.head.append(node.cloneNode(true)));
      panel.document.body.style.cssText = 'margin:0;padding:8px;min-width:0;display:block';
      setPop(panel);
    } catch { setFloating(true); }
  }
  const cell = props.draft?.current;
  const shop = cell != null && ['BATTLE_SHOP', 'SCRAP_SHOP'].includes(props.draft?.nodes[cell] ?? '');
  const dimensions = { '--rail': size + 'px', '--opacity': opacity / 100 } as CSSProperties;
  const panel = <section className={css.companion} style={dimensions} aria-label="Run companion"
    data-floating={floating || undefined} data-dock={dock} data-pop={!!pop || undefined} data-offers={!!props.offers}>
    <div className={css.panelTools}>
      <strong><MapIcon name="squad" size={17} />F{props.floor} · {props.inventory.recruited?.length ?? 0} operators</strong>
      <button className="btn ghost btn-sm" onClick={compact ? () => { setPop(undefined); setFloating(false); } : detach}>
        {compact ? 'Dock' : 'Pop out'}</button>
    </div>
    <details className={css.tuning}>
      <summary>Panel settings</summary>
      <label>Position<select aria-label="Panel position" value={dock} onChange={e => update({ dock: e.target.value === 'left' ? 'left' : 'right' })}>
        <option value="left">Left</option><option value="right">Right</option></select></label>
      <label>Width<select aria-label="Panel width" value={size} onChange={e => {
        const width = Number(e.target.value);
        update({ size: width });
        if (pop) pop.resizeTo(width + 24, pop.outerHeight);
      }}>{[300, 340, 400].map(n => <option key={n} value={n}>{n} px</option>)}</select></label>
      <label>Opacity · {opacity}%<input type="range" min="60" max="100" step="5" value={opacity}
        onChange={e => update({ opacity: Number(e.target.value) })} /></label>
      <p>Opacity affects panel content. Drag a detached window to position it.</p>
    </details>
    {floating && <p>Always-on-top unavailable. Floating inside this tab.</p>}
    {compact && props.next && <div className={css.miniRoute}>
      <small>{props.held ? 'Last confirmed route' : 'Route'}</small><b>{props.next}</b>
    </div>}
    {shop && !props.offers && <div className={css.miniRoute}>
      <b>Trader · {props.draft?.nodes[cell] === 'SCRAP_SHOP' ? 'Check Part values' : 'Check Ingot prices'}</b>
      <p>Open the shop to compare visible items. Use Rewards &amp; shop to enter prices.</p>
    </div>}
    <div key={props.offers?.mode ?? 'team'}>
      {props.offers ? <LiveAdvice {...props} /> : <SquadPlan {...props} />}
    </div>
  </section>;
  return <div className={css.dashboard} data-compact={compact || undefined} data-dock={dock} style={dimensions}>
    <div className={css.workspace}>{props.children}</div>
    {pop ? createPortal(panel, pop.document.body) : panel}
    {compact && <button className={css.returnPanel} onClick={() => { setPop(undefined); setFloating(false); }}>Dock companion</button>}
  </div>;
}

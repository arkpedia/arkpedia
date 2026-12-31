import styles from './FarmingMethod.module.css';
import ActionPopover from '@/components/ui/ActionPopover';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import { usePlannerContent } from '@/lib/content/planner';
import type { FarmingIncoming, FarmingMethod as Method } from '@/lib/planner/farmingMethod';
import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { usePlannerText } from './usePlannerText';

/**
 * The Farming method: which events the plan counts on, up to a date, and whether it buys from
 * their shops (lib/planner/farmingMethod.ts). A pop-up under the "Still needed" panel's heading,
 * in the same family as the Goals filter beside it. A floating panel adds nothing to the page's
 * height; what it changes is the list under it, whose floor (ShortfallList's useHeightFloor)
 * keeps the reader where they are as materials leave it.
 */

const today = () => new Date().toISOString().slice(0, 10);

export default function FarmingMethodMenu({ method, onChange, farming, claimedModes }: {
  method: Method;
  onChange: (next: Method) => void;
  /** What the method counts right now, or null while it is off. */
  farming: FarmingIncoming | null;
  /** The modes the imported account has claim records for (lib/account/permanentClaims.ts). */
  claimedModes: ReadonlySet<string>;
}) {
  const { farmingEvents, permanentRewards } = usePlannerContent();
  const { t } = usePlannerText();
  const timingLabel = useTimingLabel();
  const modes = permanentRewards.modes;
  const readModes = modes.filter((mode) => claimedModes.has(mode.id)).map((mode) => mode.label);
  const togglePermanent = (id: string, on: boolean) => onChange({ ...method, permanent: on ? [...new Set([...method.permanent, id])] : method.permanent.filter((m) => m !== id) });
  const on = method.until.mode === 'banner' || method.until.mode === 'date';
  const active = method.until.mode !== 'off';
  const banners = farmingEvents.banners;
  const mode = method.until.mode;
  const counted = farming?.events.length ?? 0;

  return (
    <ActionPopover
      label={t('farming.label')}
      width={360}
      align="end"
      className={`ghost btn-sm planner-farming-trigger${active ? ' on' : ''}`}
      trigger={<><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M10 17V8M10 8c0-3 2-5 5-5 0 3-2 5-5 5ZM10 11c0-2.5-1.8-4-4.5-4 0 2.5 1.8 4 4.5 4Z" /></svg><span>{t('farming.label')}</span>{active && <b>{counted + (farming?.permanent.length ?? 0)}</b>}</>}
    >
      <div className="planner-farming-menu">
        <div className="planner-farming-head"><h3>{t('farming.heading')}</h3></div>
        <p className="hint plan-hint">{t('farming.lead')}</p>

        <SegmentedControl<'off' | 'permanent' | 'banner' | 'date'>
          className={styles.modes}
          label={t('farming.untilLabel')}
          value={mode}
          onChange={(next) => {
            if (next === 'off') onChange({ ...method, until: { mode: 'off' }, permanent: [] });
            else if (next === 'permanent') onChange({ ...method, until: { mode: 'permanent' } });
            else if (next === 'banner') onChange({ ...method, until: banners[0] ? { mode: 'banner', banner: banners[0].name } : { mode: 'off' } });
            else onChange({ ...method, until: { mode: 'date', date: today() } });
          }}
          options={[{ value: 'off', label: t('farming.off') }, { value: 'permanent', label: t('farming.permanentOnly') }, { value: 'banner', label: t('farming.byBanner'), disabled: banners.length === 0 }, { value: 'date', label: t('farming.byDate') }]}
        />

        {method.until.mode === 'banner' && (
          <StyledSelect label={t('farming.bannerLabel')} value={method.until.banner}
            onChange={(banner) => onChange({ ...method, until: { mode: 'banner', banner } })}
            options={banners.map((b) => ({ value: b.name, label: [t('farming.bannerOption', { banner: b.name, end: b.end }), timingLabel(b.releaseTiming)].filter(Boolean).join(' · ') }))} />
        )}
        {method.until.mode === 'date' && (
          <label className="planner-farming-date">{t('farming.dateLabel')}
            <input type="date" className="pulls-date" min={today()} max="2099-12-31" value={method.until.date}
              onChange={(event) => { if (event.target.value) onChange({ ...method, until: { mode: 'date', date: event.target.value } }); }} />
          </label>
        )}

        {on && (
          <p className="hint plan-hint planner-farming-summary" aria-live="polite">
            {farming === null ? t('farming.bannerGone')
              : counted === 0 ? t('farming.none')
                : t('farming.summary', { events: counted, materials: farming.events.reduce((n, event) => n + event.materials, 0).toLocaleString('en-US'), until: new Date((farming.until ?? 0) - 1).toISOString().slice(0, 10) })}
          </p>
        )}
        {farming && counted > 0 && (
          <ul className="planner-farming-events">
            {farming.events.map((event) => (
              <li key={event.name}><span>{event.name}</span><i>{event.start}{event.releaseTiming ?  ` · ${timingLabel(event.releaseTiming)}` : event.estimated ? ` ${t('farming.estimated')}` : ''}</i></li>
            ))}
          </ul>
        )}

        {on && <div className="planner-farming-options" role="group" aria-label={t('farming.shopsLabel')}>
          <label className="check"><input type="checkbox" checked={method.shop} disabled={!on}
            onChange={(event) => onChange({ ...method, shop: event.target.checked })} />{t('farming.shop')}</label>
          <label className="check"><input type="checkbox" checked={method.unlimitedShop} disabled={!on}
            onChange={(event) => onChange({ ...method, unlimitedShop: event.target.checked })} />{t('farming.unlimitedShop')}</label>
        </div>}
        {active && <p className="hint plan-hint">{t('farming.assumes')}</p>}

        {active && <details className="planner-farming-permanent" open={mode === 'permanent' ? true : undefined}>
          <summary>{t('farming.permanent')}</summary>
          <p className="hint plan-hint">{t('farming.permanentLead')}</p>
          <div className="planner-farming-options" role="group" aria-label={t('farming.permanent')}>
            {modes.map((mode) => {
              const on = method.permanent.includes(mode.id);
              const counted = farming?.permanent.find((m) => m.id === mode.id);
              return (
                <label key={mode.id} className="check planner-farming-mode">
                  <input type="checkbox" checked={on} disabled={!active} onChange={(event) => togglePermanent(mode.id, event.target.checked)} />
                  <span>{mode.label}</span>
                  {(!mode.global || mode.rewards.some((reward) => reward.cn)) && (
                    <i className="planner-farming-cn" title={t('farming.cnOnlyTitle')}>{mode.global ? t('farming.cnPart', { count: mode.rewards.filter((reward) => reward.cn).length }) : t('farming.cnOnly')}</i>
                  )}
                  {on && counted && <small>{t('farming.permanentRewards', { rewards: counted.rewards, materials: counted.materials.toLocaleString('en-US') })}</small>}
                </label>
              );
            })}
          </div>
          <p className="hint plan-hint">{readModes.length ? t('farming.claimsRead', { modes: readModes.join(', ') }) : t('farming.claimsNone')}</p>
          <p className="hint plan-hint">{t('farming.claimsUnchecked')}</p>
        </details>}
      </div>
    </ActionPopover>
  );
}

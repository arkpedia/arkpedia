import { usePlannerContent } from '@/lib/content/planner';
import { useMemo, useState } from 'react';
import type { Depot } from '@/lib/planner/depot';
import {
  type NeedRow,
  type Resolution,
} from '@/lib/planner/craft';
import type { Source, SourceKind } from '@/lib/planner/sources';
import { shortfallHint } from '@/lib/planner/shortfallHint';
import { MaterialIcon } from './MaterialIcon';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import SegmentedControl from '@/components/ui/SegmentedControl';
import FarmingMethodMenu from './FarmingMethod';
import SanityAmount from './SanityAmount';
import type { FarmingIncoming, FarmingMethod } from '@/lib/planner/farmingMethod';
import { slot, withSlots } from '@/components/pulls/withSlots';
import type { PlannerKey } from '@/lib/planner/phrase';
import { usePlannerText } from './usePlannerText';
import { DoneStamp, useStampArrival } from '@/components/ui/DoneStamp';
import ItemName from '@/components/content/ItemName';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

type PlannerT = ReturnType<typeof usePlannerText>['t'];
/** A material's name as the reader's client prints it (useOfficialRecordNames().itemName). */
type ItemNameOf = (name: string) => string;

/** A material's source on its card, and what a recipe row says of one with no other tag. */
const SOURCE_TAG: Record<SourceKind, PlannerKey> = {
  workshop: 'source.workshop', factory: 'source.factory', certificate: 'source.certificate', event: 'source.event', farm: 'source.farm', unknown: 'source.unknown',
};
const SOURCE_NOTE: Record<SourceKind, PlannerKey> = {
  workshop: 'source.noteBench', factory: 'source.noteBench', certificate: 'source.noteCertificate', event: 'source.noteEvent', farm: 'source.noteFarm', unknown: 'source.noteUnknown',
};

/**
 * What to get next.
 *
 * The first panel on the page, because it is the first question: not what the
 * plan costs -- which is never the number you act on -- but what is missing
 * from it. One card per material, and by default only the ones that are short,
 * because a list of twelve where eight say "have" buries the four that need an
 * afternoon.
 *
 * The resolution arrives from the page rather than being computed here, and it
 * has to: the header's totals, the per-operator meters, the depot strip's amber
 * numbers and these cards are one answer read four ways, and four components
 * each resolving the plan for themselves is four answers that can disagree.
 *
 * Three crafting surfaces over that one result, which is the design's whole
 * argument: a whole-bill switch for whether the workbench counts at all, a
 * per-item declaration that pushes one material's requirement down a tier, and
 * the recipe itself on the card. The third exists because a material can be
 * craftable and still not completable -- Manganese Trihydrate is two Manganese
 * Ore, a Polyester Pack and a Loxic Kohl, and holding only the Kohl a green
 * tick would be a lie.
 */

/**
 * What to DO about a material, beyond naming the bench.
 *
 * Empty for the Workshop and the Factory, because the card already prints the
 * room in its own sub-label and "no stage runs needed" underneath it is the
 * same fact said twice, in a chip, in the space where a stage code would have
 * told the reader where to go.
 */
function sourceTags(name: string, short: number, lookup: (name: string) => Source, t: PlannerT, itemName: ItemNameOf): { text: string }[] {
  const source = lookup(name);
  if (source.kind === 'farm') return source.stages.slice(0, 3).map((code) => ({ text: code }));
  if (source.buy) {
    return [{
      /* The total for the shortfall, not the unit price: "90 each" is a fact
         about the shop, and "180 Purchase Certificates" is the thing you have
         to go and get. */
      text: source.buy.price && short > 0
        ? t('source.buyTotal', { count: (source.buy.price * short).toLocaleString(), currency: itemName(source.buy.currency) })
        : t('source.buyCurrency', { currency: itemName(source.buy.currency) }),
    }];
  }
  if (source.kind === 'workshop' || source.kind === 'factory') return [];
  return [{ text: t(SOURCE_NOTE[source.kind]) }];
}

/** The same, for a row that has no other place to say where a material comes
 *  from -- so it never comes back empty. */
function whereChips(name: string, short: number, lookup: (name: string) => Source, t: PlannerT, itemName: ItemNameOf): { text: string }[] {
  const tags = sourceTags(name, short, lookup, t, itemName);
  return tags.length ? tags : [{ text: t(SOURCE_TAG[lookup(name).kind]) }];
}

/**
 * One level of a recipe, recursing into an ingredient the reader opens.
 *
 * The numbers are against the depot AS IT STANDS, not against what is left
 * after the rest of the plan has been served -- said out loud in the head,
 * because two recipes can both point at the same Loxic Kohl. Turning the craft
 * on moves the requirement into the answer proper, where the resolver settles
 * that contention highest-tier-first.
 */
/** How many of a material you hold, with a step either side: the depot grid's stepper
 *  (DepotGrid), so a count can be corrected where it is read rather than in the depot below. */
function HaveStepper({ name, have, onChange }: { name: string; have: number; onChange: (name: string, next: number) => void }) {
  const { t } = usePlannerText();
  const shown = useOfficialRecordNames().itemName(name);
  return (
    <span className="depot-stepper recipe-stepper">
      <button type="button" aria-label={t('recipe.fewer', { name: shown })} disabled={have <= 0} onClick={() => onChange(name, have - 1)}>&minus;</button>
      <input type="number" min={0} inputMode="numeric" value={have || ''} placeholder="0" aria-label={t('recipe.have', { name: shown })}
        onChange={(event) => onChange(name, Math.max(0, Math.floor(Number(event.target.value) || 0)))} />
      <button type="button" aria-label={t('recipe.more', { name: shown })} onClick={() => onChange(name, have + 1)}>+</button>
    </span>
  );
}

function RecipeTree({
  name,
  want,
  depot,
  crafting,
  onCraftingToggle,
  onDepotChange,
  onClose,
  depth = 0,
}: {
  name: string;
  /** How many of `name` this level has to produce. */
  want: number;
  depot: Depot;
  crafting: ReadonlySet<string>;
  onCraftingToggle: (name: string) => void;
  /** Sets how many of a material the depot holds. */
  onDepotChange: (name: string, next: number) => void;
  onClose?: () => void;
  depth?: number;
}) {
  const [openIngredient, setOpenIngredient] = useState<string | null>(null);
  const { formulaFor, isDeclarable, sourceFor } = usePlannerContent();
  const { t } = usePlannerText();
  const { itemName } = useOfficialRecordNames();
  const recipe = formulaFor(name);
  if (!recipe) return null;

  const runs = Math.max(1, Math.ceil(want / Math.max(1, recipe.count)));

  /* LMD twice over, because the data keeps it in two places: `lmd` is the
     bench fee and a Factory recipe can also name it as an ingredient. Both are
     the same money, so they land on one line. */
  const lmdPerRun = recipe.lmd + (recipe.costs.find((c) => c.name === 'LMD')?.count ?? 0);
  const rows = recipe.costs
    .filter((c) => c.name !== 'LMD')
    .map((c) => {
      const need = c.count * runs;
      const have = depot[c.name] || 0;
      return { name: c.name, per: c.count, need, have, short: Math.max(0, need - have) };
    });

  const shortRows = rows.filter((r) => r.short > 0);
  /* Only worth offering for something the resolver may actually descend into.
     The chip trades are F_ASC -- three Sniper Chips make a Caster Chip and
     three Caster Chips make a Sniper Chip, because those are class trades and
     not a ladder -- so "craft your Caster Chips" would send a reader round in
     a circle. */
  const offerable = shortRows.filter((r) => isDeclarable(r.name) && !crafting.has(r.name));

  return (
    <div className="recipe">
      <div className="recipe-head">
        <span>
          {t(lmdPerRun > 0 ? 'recipe.headFee' : 'recipe.head', { runs, room: t(recipe.room === 'FACTORY' ? 'source.factory' : 'source.workshop'), count: recipe.count, lmd: (lmdPerRun * runs).toLocaleString() })}
        </span>
        <span className="why">
          {/* A class trade is not a tier step. Three Supporter Chips become two
              Vanguard Chips and three Vanguard Chips become two of something
              else -- a cycle, which is why the resolver will not walk it and
              why this says so instead of offering to. */}
          {!isDeclarable(name)
            ? recipe.type === 'F_ASC'
              ? t('recipe.classTrade')
              : t('recipe.chipTrades')
            : shortRows.length === 0
              ? t('recipe.covered')
              : t('recipe.short', { short: shortRows.length, count: rows.length })}
        </span>
      </div>

      <div className="recipe-rows">
        {rows.map((r) => {
          const craftable = isDeclarable(r.name);
          const open = openIngredient === r.name;
          return (
            <div key={r.name}>
              <div className={`recipe-row${r.short > 0 ? ' short' : ''}`}>
                <MaterialIcon name={r.name} size={24} />
                <span className="name">
                  {craftable && depth < 2 ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenIngredient(open ? null : r.name)}
                    >
                      <ItemName name={r.name} />
                    </button>
                  ) : <ItemName name={r.name} />}
                  <span className="per">{t('recipe.each', { count: r.per })}</span>
                </span>
                <span className="where">
                  {whereChips(r.name, r.short, sourceFor, t, itemName).map((tag) => <em key={tag.text}>{tag.text}</em>)}
                </span>
                <span className="have"><HaveStepper name={r.name} have={r.have} onChange={onDepotChange} /> <span>/ {r.need}</span></span>
                {r.short > 0
                  ? <span className="gap">{t('recipe.shortCount', { count: r.short })}</span>
                  : <span className="status-ok"><i>&#10003;</i>{t('recipe.ok')}</span>}
              </div>
              {open && (
                <RecipeTree
                  name={r.name}
                  want={r.short || r.need}
                  depot={depot}
                  crafting={crafting}
                  onCraftingToggle={onCraftingToggle}
                  onDepotChange={onDepotChange}
                  onClose={() => setOpenIngredient(null)}
                  depth={depth + 1}
                />
              )}
            </div>
          );
        })}
        {lmdPerRun > 0 && (
          <div className="recipe-row">
            <MaterialIcon name="LMD" size={24} />
            <span className="name">
              {t('bill.lmd')}
              <span className="per">{t('recipe.each', { count: lmdPerRun.toLocaleString() })}</span>
            </span>
            <span className="where"><em>{t('recipe.benchFee')}</em></span>
            <span className="have"><span>{t('recipe.total', { count: (lmdPerRun * runs).toLocaleString() })}</span></span>
            <span className="status-ok"><i>&#10003;</i>{t('recipe.inLmd')}</span>
          </div>
        )}
      </div>

      <div className="recipe-foot">
        <p className="hint plan-hint">{t('recipe.foot')}</p>
        <span className="recipe-foot-acts">
          {offerable.slice(0, 2).map((r) => (
            <button key={r.name} type="button" className="ghost btn-sm" onClick={() => onCraftingToggle(r.name)}>
              {t('recipe.craftToo', { name: itemName(r.name) })}
            </button>
          ))}
          {onClose && (
            <button type="button" className="ghost btn-sm" onClick={onClose}>{t('recipe.hide')}</button>
          )}
        </span>
      </div>
    </div>
  );
}

/** The store price a source carries, if it has one. */
const storePriceOf = (source: Source) => source.buy;

/** One material: what the plan wants, what is covered, and what to do about it. */
function NeedCard({
  row,
  crafting,
  buying,
  open,
  onOpen,
  onCraftingToggle,
  onBuyingToggle,
}: {
  row: NeedRow;
  depot: Depot;
  crafting: ReadonlySet<string>;
  buying: ReadonlySet<string>;
  open: boolean;
  onOpen: () => void;
  onCraftingToggle: (name: string) => void;
  onBuyingToggle: (name: string) => void;
}) {
  const { formulaFor, isDeclarable, sourceFor, unitSanity } = usePlannerContent();
  const { t } = usePlannerText();
  const { itemName } = useOfficialRecordNames();
  const shown = itemName(row.name);
  const recipe = formulaFor(row.name);
  const sanityEach = unitSanity(row.name);
  const declared = crafting.has(row.name);
  /* Being crafted, the material is no longer something to get: the count is how many the
     bench will make, and its ingredients are in the list as rows of their own. Its tally is
     what you hold of it, not what the craft will cover. */
  const crafted = declared && row.coverage === 'crafting';
  /* Bought, the same way: the certificates it costs are a card of their own, and what it
     counts here is what you hold. Offered only where the store sells it for a known price. */
  const bought = row.coverage === 'buying';
  /* Covered by what events and shops will give: not in the depot yet, and said so. */
  const incomingCovered = row.coverage === 'incoming';
  const storePrice = storePriceOf(sourceFor(row.name));
  const covered = crafted || bought ? row.fromDepot : row.need - row.short;
  const pct = row.need > 0 ? Math.round((covered / row.need) * 100) : 100;
  const source = sourceFor(row.name);
  const head = (
    <>
      <MaterialIcon name={row.name} size={34} />
      <span className="need-card-who">
        <b><ItemName name={row.name} /></b>
        <i>{t(SOURCE_TAG[source.kind])}</i>
      </span>
      <span className="need-card-count">
        <b>{(row.short > 0 ? row.short : crafted ? row.fromCrafting : bought ? row.fromBuying ?? 0 : incomingCovered ? row.fromIncoming ?? 0 : covered).toLocaleString()}</b>
        {/* The word, not just the colour: a bare number in amber is one
            carrier doing the whole job. */}
        <i>{t(row.short > 0 ? 'need.short' : crafted ? 'need.toCraft' : bought ? 'need.toBuy' : incomingCovered ? 'farming.toCollect' : 'need.have')}</i>
      </span>
    </>
  );
  /* What the count is FOR, wherever that is not simply "the upgrades": a material a craft
     draws on says how much goes to which craft, and how much the upgrades ask for besides. */
  const crafts = Object.entries(row.forCrafts ?? {});
  const buys = Object.entries(row.forBuys ?? {});

  return (
    <div className={`need-card${open ? ' open' : ''}${row.short === 0 ? ' met' : ''}`}>
      {/* The whole head opens the recipe, not just the name. */}
      {recipe
        ? <button type="button" className="btn-bare need-card-top need-card-open" aria-expanded={open} aria-label={t(open ? 'need.hideRecipe' : 'need.showRecipe', { name: shown })} onClick={onOpen}>{head}</button>
        : <div className="need-card-top">{head}</div>}

      <div className="need-card-bar">
        <span className="meter">
          <span className="meter-fill" style={{ width: `${pct}%` }} />
        </span>
        <span className="need-card-tally">{covered.toLocaleString()}/{row.need.toLocaleString()}</span>
      </div>

      {(crafts.length > 0 || buys.length > 0 || crafted || bought || (row.fromIncoming ?? 0) > 0) && (
        <ul className="need-card-for">
          {(row.fromIncoming ?? 0) > 0 && (
            <li className="is-craft">
              {t((row.fromUnlimited ?? 0) > 0 ? 'farming.fromEventsUnlimited' : 'farming.fromEvents', { count: ((row.fromIncoming ?? 0) - (row.fromUnlimited ?? 0)).toLocaleString('en-US'), unlimited: (row.fromUnlimited ?? 0).toLocaleString('en-US') })}
              {row.readyBy && <> <b>{t('farming.by', { date: row.readyBy })}</b></>}
            </li>
          )}
          {bought && <li className="is-craft">{t('need.buying', { count: (row.fromBuying ?? 0).toLocaleString(), currency: storePrice ? itemName(storePrice.currency) : t('need.certificate') })}</li>}
          {crafted && <li className="is-craft">{t('need.crafting', { count: row.fromCrafting.toLocaleString() })}</li>}
          {(crafts.length > 0 || buys.length > 0) && row.direct > 0 && <li>{withSlots(t('need.forUpgrades', { count: slot('count') }), { count: <b>{row.direct.toLocaleString()}</b> })}</li>}
          {crafts.map(([product, count]) => <li key={product} className="is-craft">{withSlots(t('need.forCrafting', { count: slot('count'), product: itemName(product) }), { count: <b>{count.toLocaleString()}</b> })}</li>)}
          {buys.map(([product, count]) => <li key={product} className="is-craft">{withSlots(t('need.forBuying', { count: slot('count'), product: itemName(product) }), { count: <b>{count.toLocaleString()}</b> })}</li>)}
        </ul>
      )}

      <div className="need-card-tags">
        {sourceTags(row.name, row.short, sourceFor, t, itemName).map((tag) => <em key={tag.text}>{tag.text}</em>)}
        {row.short > 0 && sanityEach && (
          /* An estimate, and said so in the title as well as the tilde. */
          <em className="need-card-sanity" title={t(sanityEach.via === 'farm' ? 'need.sanityFarm' : sanityEach.via === 'convert' ? 'need.sanityConvert' : 'need.sanityCraft', { sanity: sanityEach.sanity.toLocaleString(), stage: sanityEach.stage ?? '' })}>
            &asymp;<SanityAmount amount={Math.round(sanityEach.sanity * row.short)} />
          </em>
        )}
        {recipe && isDeclarable(row.name) ? (
          /* Whether to craft this one is on or off, so it is a checkbox (DESIGN.md
             rule 3): it was a button drawing its own tick box, in a --line border
             beside the stage codes. Named for its material, since every card has one. */
          <label
            className="check need-card-craft"
            title={declared
              ? t('need.craftOn', { name: shown })
              : t('need.craftOff', { name: shown, recipe: recipe.costs.filter((c) => c.name !== 'LMD').map((c) => t('need.recipePart', { count: c.count, name: itemName(c.name) })).join(' + ') })}
          >
            <input type="checkbox" checked={declared} aria-label={t('need.craftLabel', { name: shown })} onChange={() => onCraftingToggle(row.name)} />
            {t('need.craft')}
          </label>
        ) : null}
        {storePrice?.price !== undefined && (
          /* The Craft box's twin: a certificate-store purchase, its price in the title. */
          <label
            className="check need-card-craft"
            title={bought
              ? t('need.buyOn', { name: shown })
              : t('need.buyOff', { name: shown, price: storePrice.price, currency: itemName(storePrice.currency) })}
          >
            <input type="checkbox" checked={buying.has(row.name)} aria-label={t('need.buyLabel', { name: shown })} onChange={() => onBuyingToggle(row.name)} />
            {t('need.buy')}
          </label>
        )}
        {!(recipe && isDeclarable(row.name)) && recipe ? (
          /* A formula exists but the resolver will not walk it, and the two
             reasons are different things: F_ASC is a cycle of class swaps --
             three Supporter Chips for two Vanguard Chips and back again -- which
             a player can do and a planner must not plan. A Dualchip's recipe is
             a straight step at the Factory; it is left out of the walk because
             its ingredients lead down into that cycle. Calling both "class
             trade" was wrong about the Dualchip, whose recipe is real. */
          <em>{t(recipe.type === 'F_ASC' ? 'need.classTrade' : 'need.factoryRecipe')}</em>
        ) : null}
      </div>
    </div>
  );
}

/** LMD and EXP: counted rather than held, and both measured against the depot. */
function CurrencyCard({
  kind,
  need,
  held,
  records,
}: {
  kind: 'LMD' | 'EXP';
  need: number;
  held: number;
  records: { name: string; count: number }[];
}) {
  const { t } = usePlannerText();
  const short = Math.max(0, need - held);
  const pct = need > 0 ? Math.round((Math.min(held, need) / need) * 100) : 100;
  return (
    <div className={`need-card${short === 0 ? ' met' : ''}`}>
      <div className="need-card-top">
        <MaterialIcon name={kind === 'LMD' ? 'LMD' : 'Drill Battle Record'} size={34} />
        <span className="need-card-who">
          <b>{kind === 'LMD' ? <ItemName name="LMD" /> : kind}</b>
          <i>{t(kind === 'LMD' ? 'need.currency' : 'need.battleRecords')}</i>
        </span>
        <span className="need-card-count">
          <b>{short > 0 ? short.toLocaleString() : held.toLocaleString()}</b>
          <i>{t(short > 0 ? 'need.short' : 'need.covered')}</i>
        </span>
      </div>
      <div className="need-card-bar">
        <span className="meter"><span className="meter-fill" style={{ width: `${pct}%` }} /></span>
        <span className="need-card-tally">{Math.min(held, need).toLocaleString()}/{need.toLocaleString()}</span>
      </div>
      <div className="need-card-tags">
        {/* EXP is not a thing you can go and get; records are. */}
        <em>
          {kind === 'EXP'
            ? short > 0
              ? t('need.records', { count: records.reduce((n, r) => n + r.count, 0) })
              : t('need.expHeld', { count: held.toLocaleString() })
            : t('need.held', { count: held.toLocaleString() })}
        </em>
      </div>
    </div>
  );
}

export function ShortfallList({
  resolution,
  depot,
  crafting,
  onCraftingToggle,
  buying,
  onBuyingToggle,
  farmingMethod,
  onFarmingMethod,
  farming,
  claimedModes,
  onDepotChange,
  showAll,
  onShowAll,
  exp,
  lmd,
  goalCount,
  loading,
}: {
  resolution: Resolution;
  depot: Depot;
  crafting: ReadonlySet<string>;
  onCraftingToggle: (name: string) => void;
  /** The materials the reader will buy at the certificate store (lib/planner/buying.ts). */
  buying: ReadonlySet<string>;
  onBuyingToggle: (name: string) => void;
  /** The Farming method and what it counts now (null while it is off). */
  farmingMethod: FarmingMethod;
  onFarmingMethod: (next: FarmingMethod) => void;
  farming: FarmingIncoming | null;
  /** The permanent modes the imported account has claim records for. */
  claimedModes: ReadonlySet<string>;
  /** Sets how many of a material the depot holds (the open recipe's steppers). */
  onDepotChange: (name: string, next: number) => void;
  /** Whether the covered materials are shown alongside the short ones. */
  showAll: boolean;
  onShowAll: (next: boolean) => void;
  /** The plan's EXP and LMD, the LMD already including the bench fees. */
  exp: number;
  lmd: number;
  goalCount: number;
  /** True while an operator in the plan still has no build data. */
  loading: boolean;
}) {
  const { t, say } = usePlannerText();
  const [openName, setOpenName] = useState<string | null>(null);
  const [routeOpen, setRouteOpen] = useState(false);
  /* Reset on the plan's own shape, not on a toggle: All-materials, the open
     recipe and the farming route all shorten this panel. */
  const floor = useHeightFloor(resolution.rows.length);

  const rows = resolution.rows;
  const shortRows = useMemo(() => rows.filter((r) => r.short > 0), [rows]);
  /* Missing shows what is short and what the reader set to craft: a crafted material is no
     longer short (its ingredients carry the shortfall), and dropping its card would take its
     Craft box away from the one view the reader ticked it in. */
  const missingRows = useMemo(() => rows.filter((r) => r.short > 0 || r.coverage === 'crafting' || r.coverage === 'buying' || r.coverage === 'incoming'), [rows]);
  const shown = showAll ? rows : missingRows;

  /* EXP is not held, records are: priced at the values in item_table.expItems,
     which is the same table the greedy split spends. */
  const { BATTLE_RECORDS, expToBattleRecords, stagesToRun, isDeclarable, formulaFor, sourceFor, sanityFor, sanityTable } = usePlannerContent();
  const money = useMemo(() => {
    const heldExp = BATTLE_RECORDS.reduce((n, r) => n + (depot[r.name] || 0) * r.exp, 0);
    return { heldExp, heldLmd: depot.LMD || 0, expShort: Math.max(0, exp - heldExp) };
  }, [depot, exp, BATTLE_RECORDS]);
  const records = useMemo(() => expToBattleRecords(money.expShort), [money.expShort, expToBattleRecords]);
  const lmdShort = Math.max(0, lmd - money.heldLmd);

  const run = useMemo(() => stagesToRun(shortRows.map((r) => r.name)), [shortRows, stagesToRun]);
  const sanity = useMemo(() => sanityFor(shortRows), [shortRows, sanityFor]);

  const moneyShort = (money.expShort > 0 ? 1 : 0) + (lmdShort > 0 ? 1 : 0);
  const moneyWords = moneyShort === 2 ? 'LMD and EXP' : money.expShort > 0 ? 'EXP' : lmdShort > 0 ? 'LMD' : null;
  /* Covered: the plan asks for something and the depot (with what the Workshop can make of
     it) has all of it. Its stamp lands when an edit of the depot finishes the plan; the
     subject is what the plan asks for, so removing the last short goal changes the subject
     and only shows it. */
  const covered = !loading && goalCount > 0 && missingRows.length === 0 && moneyShort === 0;
  const stamp = useStampArrival(covered, `${goalCount}|${rows.length}|${exp}|${lmd}`);
  /* The sentence under the cards, derived from them (lib/planner/shortfallHint.ts). */
  const footHint = shortfallHint(shortRows, depot, moneyWords, { isDeclarable, formulaFor, sourceFor });

  return (
    <>
      <div className="plan-panel-head">
        <span className="plan-panel-lead">
          <span className="label-pair">
            <span className="label-tag plan-panel-tag">{t('need.tag')}</span>
            <h2 className="section-title">{t('need.title')}</h2>
          </span>
          {/* Derived from what renders, so the two cannot disagree. The leading dot is
              .plan-sep, which the lead hides where the count wraps under the title. */}
          <span className="hint plan-hint">
            <span className="plan-sep" aria-hidden="true">&middot;</span>{t(goalCount > 0 ? 'need.countShortGoals' : 'need.countShort', { short: shortRows.length, count: rows.length, goals: goalCount })}
            {/* One unbreakable clause from the dot on, so a wrapped line never ends on
                the dot or an "and" (at 390 it read "...across 34 goals ·" over "and LMD
                and EXP"). */}
            {moneyWords ? `\u00a0·\u00a0${t(moneyWords === 'LMD and EXP' ? 'need.andLmdExp' : moneyWords === 'EXP' ? 'need.andExp' : 'need.andLmd')}`.replace(/ /g, '\u00a0') : ''}
          </span>
        </span>
        <span className="plan-panel-acts planner-need-acts">
          <FarmingMethodMenu method={farmingMethod} onChange={onFarmingMethod} farming={farming} claimedModes={claimedModes} />
          {/* Two views of one answer (2026-10-03): what is still missing, and everything the plan
              asks for. The list counts raw materials only; the Workshop enters it one material
              at a time, through that material's Craft, which adds what it is made of. */}
          {rows.length > 0 && (
            <SegmentedControl<'missing' | 'all'>
              label={t('need.view')}
              className="planner-need-mode"
              value={showAll ? 'all' : 'missing'}
              onChange={(view) => onShowAll(view === 'all')}
              options={[{ value: 'missing', label: t('need.missing'), count: missingRows.length }, { value: 'all', label: t('need.all'), count: rows.length }]}
            />
          )}
        </span>
      </div>

      <div className="plan-panel-body" ref={floor.ref}>
        {/* What is being counted that the depot does not hold, so a short list is never mistaken for a full one. */}
        {farming && farming.until !== null && farming.events.length > 0 && (
          <p className="hint plan-hint planner-farming-note">
            {t('farming.counting', { materials: farming.events.reduce((n, event) => n + event.materials, 0).toLocaleString('en-US'), events: farming.events.length, until: new Date(farming.until - 1).toISOString().slice(0, 10) })}
          </p>
        )}
        {farming && farming.permanent.some((mode) => mode.materials > 0) && (
          <p className="hint plan-hint planner-farming-note">
            {t('farming.countingPermanent', { modes: farming.permanent.filter((mode) => mode.materials > 0).map((mode) => mode.label).join(', '), materials: farming.permanent.reduce((n, mode) => n + mode.materials, 0).toLocaleString('en-US') })}
          </p>
        )}
        {!rows.length && !exp && !lmd ? (
          <p className="hint plan-hint">
            {t(loading ? 'need.working' : 'need.noGoals')}
          </p>
        ) : shown.length === 0 && moneyShort === 0 ? (
          <p className="hint plan-hint planner-covered"><DoneStamp ref={stamp}>{t('need.stamp')}</DoneStamp>{t('need.nothingShort')}</p>
        ) : (
          <div className="need-cards">
            {lmd > 0 && (showAll || lmdShort > 0) && (
              <CurrencyCard kind="LMD" need={lmd} held={money.heldLmd} records={[]} />
            )}
            {exp > 0 && (showAll || money.expShort > 0) && (
              <CurrencyCard kind="EXP" need={exp} held={money.heldExp} records={records} />
            )}
            {shown.map((row) => (
              <NeedCard
                key={row.name}
                row={row}
                depot={depot}
                crafting={crafting}
                buying={buying}
                open={openName === row.name}
                onOpen={() => setOpenName(openName === row.name ? null : row.name)}
                onCraftingToggle={onCraftingToggle}
                onBuyingToggle={onBuyingToggle}
              />
            ))}
          </div>
        )}

        {/* The open recipe sits under the grid rather than inside a card: it is
            five columns wide and a card is one, and at four cards across the
            reader would be reading a table through a letterbox. */}
        {openName && (
          <RecipeTree
            name={openName}
            want={rows.find((r) => r.name === openName)?.short || 1}
            depot={depot}
            crafting={crafting}
            onCraftingToggle={onCraftingToggle}
            onDepotChange={onDepotChange}
            onClose={() => setOpenName(null)}
          />
        )}

        {routeOpen && run.codes.length > 0 && (
          <div className="planner-need-stages">
            <span className="label-tag">{t('need.stagesToRun')}</span>
            <span className="planner-need-stagelist">
              {run.codes.map((code) => <em key={code} className="planner-need-stage">{code}</em>)}
            </span>
            {/* A cover, not a union: one stage usually drops several of these,
                which is the whole reason to show it. */}
            <span className="hint plan-hint">
              {t('need.stagesCover', { count: run.codes.length, covers: run.covers })}
            </span>
          </div>
        )}

        {/* Nothing short means this whole row is carrying nothing: its sentence
            repeated the body's ("Nothing is short..." above, "Nothing short --
            the plan is covered by what you hold" here, stacked, neither aware of
            the other) and its only control is a farming route with no stages to
            plan. Gone in that state rather than reworded. */}
        {(shortRows.length > 0 || moneyShort > 0) && (
          <div className="plan-panel-foot">
            <p className="hint plan-hint">{say(footHint)}</p>
            {/* Only when a short material drops from a stage: with none (a Dualchip,
                a shop item, only LMD and EXP left) the route has nothing to plan, and
                it sat here disabled with no reason given. Gone in that state, as Show
                all is with nothing to show. */}
            {run.codes.length > 0 && (
              <button
                type="button"
                className="filter-chip"
                aria-pressed={routeOpen}
                onClick={() => setRouteOpen((v) => !v)}
              >
                {t(routeOpen ? 'need.routeHide' : 'need.route')}
              </button>
            )}
          </div>
        )}
        {/* An estimate of the materials only: LMD and EXP are not counted, and a material with no
            estimate (a Dualchip, a Chip Catalyst, the store's certificates) is named, so the number is
            never a quiet undercount. */}
        {sanity.byMaterial.size > 0 && (shortRows.length > 0 || moneyShort > 0) && (
          <div className="planner-sanity-strip">
            <span className="planner-sanity-figure">
              <SanityAmount amount={sanity.total} size="large" />
              <span className="planner-sanity-lead">{t('farming.sanityLead')}</span>
            </span>
            <span className="hint planner-sanity-source">
              <i className="planner-sanity-tag" title={t('farming.sanityScope')}>{t('farming.sanityEstimate')}</i>
              <span>{withSlots(t('farming.sanityFrom', { source: slot('source') }), { source: <a href={sanityTable.source.url} target="_blank" rel="noreferrer">{sanityTable.source.name}</a> })}</span>
            </span>
            {sanity.uncounted.length > 0 && (
              <span className="planner-sanity-uncounted">
                <span>{t('farming.sanityUncounted')}</span>
                {sanity.uncounted.map((name) => <em key={name}><ItemName name={name} /></em>)}
              </span>
            )}
          </div>
        )}
        {floor.spacer}
      </div>
    </>
  );
}

/**
 * What one operator's own build costs, against the page's one resolution.
 *
 * Deliberately not a second ShortfallList. Resolving this operator's bill on
 * its own would spend the same Orirock Cube here and in the summary above, and
 * with four operators planned that is four claims on one cube -- so this reads
 * the shares the page already computed and states which of them are short.
 */
export function OperatorBill({
  bill,
  shares,
}: {
  bill: { name: string; quantity: number | string }[];
  shares: Map<string, number>;
  depot: Depot;
}) {
  /* The release's lookup, like every other card here. This one used to fall back to
     the module-level sourceFor, which answered from the deploy's bundled tables. */
  const { sourceFor } = usePlannerContent();
  const { t } = usePlannerText();
  const { itemName } = useOfficialRecordNames();
  const rows = useMemo(() => {
    const out: { name: string; need: number; short: number }[] = [];
    for (const item of bill) {
      if (item.name === 'EXP' || item.name === 'LMD') continue;
      const need = Math.ceil(Number(item.quantity) || 0);
      if (need <= 0) continue;
      out.push({ name: item.name, need, short: Math.round(need * (shares.get(item.name) ?? 0)) });
    }
    return out;
  }, [bill, shares]);

  const exp = bill.find((i) => i.name === 'EXP');
  const lmd = bill.find((i) => i.name === 'LMD');
  const short = rows.filter((r) => r.short > 0);

  if (!rows.length && !exp && !lmd) {
    return <p className="hint plan-hint">{t('bill.nothing')}</p>;
  }

  return (
    <>
      <div className="planner-need-head">
        <span className="planner-need-headline">
          <span className="label-tag planner-depot-grouptag">{t('bill.tag')}</span>
          <span className="planner-need-headcount">
            {t('need.countShort', { short: short.length, count: rows.length })}
          </span>
          <span className="hint plan-hint">{t('bill.against')}</span>
        </span>
      </div>
      <div className="short-list">
        {(lmd || exp) && (
          <div className="short-row">
            <div className="short-row-main">
              <MaterialIcon name="LMD" size={30} />
              <span className="name">{t('bill.levels')}</span>
              <span className="where" />
              <span className="have">
                {lmd ? <b>{Math.ceil(Number(lmd.quantity)).toLocaleString()}</b> : null}
                <span> {t('bill.lmd')}</span>
              </span>
              <span className="gap">
                {exp ? t('bill.exp', { count: Math.ceil(Number(exp.quantity)).toLocaleString() }) : ''}
              </span>
              <span className="craft-none" aria-hidden="true">&mdash;</span>
            </div>
          </div>
        )}
        {rows.map((r) => (
          <div key={r.name} className="short-row">
            <div className="short-row-main">
              <MaterialIcon name={r.name} size={30} />
              <span className="name"><ItemName name={r.name} /></span>
              <span className="where">
                {whereChips(r.name, r.short, sourceFor, t, itemName).map((tag) => <em key={tag.text}>{tag.text}</em>)}
              </span>
              <span className="have">
                <b>{(r.need - r.short).toLocaleString()}</b><span> / {r.need.toLocaleString()}</span>
              </span>
              {r.short > 0
                ? <span className="gap">{t('recipe.shortCount', { count: r.short.toLocaleString() })}</span>
                : <span className="status-ok"><i>&#10003;</i>{t('bill.have')}</span>}
              <span className="craft-none" aria-hidden="true">&mdash;</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

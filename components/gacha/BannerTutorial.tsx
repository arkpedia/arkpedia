import type { JSX } from 'react';
import Image from '@/components/content/ContentImage';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BannerConfig, BannerType } from '@/lib/gacha/gachaTypes';
import { ratesAtPull } from '@/lib/gacha/gachaEngine';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import type { TextParams } from '@/lib/i18n/siteText';
import { GACHA_TEXT } from './strings';

type GachaKey = keyof typeof GACHA_TEXT.messages & string;
/** A page of the guide: its picture, and its sentence by message key (pages/gacha-simulator.tsx
 *  words it). */
export interface TutorialPage { Visual: () => JSX.Element; text: GachaKey; params?: TextParams }
/** A banner type as the pity pictures name it (`type.*`). */
type TypeName = 'featured' | 'standard' | 'joint' | 'orienteering' | 'trio' | 'kernel' | 'kernelLocating' | 'limited' | 'crossover' | 'celebration';

// Draws `count` star icons in a row -- used throughout the FAQ modal
// so "6★" reads as six drawn stars rather than a number-plus-glyph.
function Stars({ count }: { count: number }) {
  const say = useSiteText(GACHA_TEXT);
  return (
    <span className="gacha-stars-icons" aria-label={say('tutorial.stars', { count })} role="img">
      {Array.from({ length: count }).map((_, i) => (
        <svg key={i} viewBox="0 0 20 20" width="13" height="13" fill="currentColor" aria-hidden="true">
          <path d="M10 1 L12.7 7.6 L19.8 8.3 L14.4 13 L16 20 L10 16.3 L4 20 L5.6 13 L0.2 8.3 L7.3 7.6 Z" />
        </svg>
      ))}
    </span>
  );
}

function TutorialRarityRow({ items }: { items: { n: number; content: JSX.Element }[] }) {
  return (
    <div className="gacha-tutorial-rarity-row">
      {items.map((item) => (
        <div key={item.n} className="gacha-tutorial-rarity-col">
          <Stars count={item.n} />
          {item.content}
        </div>
      ))}
    </div>
  );
}

function BasicsPageRarities() {
  return (
    <TutorialRarityRow
      items={[
        { n: 6, content: <span className="gacha-tutorial-pct">2%</span> },
        { n: 5, content: <span className="gacha-tutorial-pct">8%</span> },
        { n: 4, content: <span className="gacha-tutorial-pct">50%</span> },
        { n: 3, content: <span className="gacha-tutorial-pct">40%</span> },
      ]}
    />
  );
}

function BasicsPageFeaturedSplits() {
  const say = useSiteText(GACHA_TEXT);
  const splits: Record<number, number[][]> = {
    6: [[50, 50], [35, 35, 30], [25, 25, 25, 25]],
    5: [[50, 50], [25, 25, 50], [16.7, 16.7, 16.7, 50]],
    4: [[50, 50]],
  };
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => s + 1), 2200);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="gacha-tutorial-splits">
      <div className="gacha-tutorial-splits-row">
        {[6, 5, 4].map((n) => {
          const variants = splits[n];
          const row = variants[step % variants.length];
          return (
            <div key={n} className="gacha-tutorial-rarity-col">
              <Stars count={n} />
              <div className="gacha-tutorial-split-row">
                {row.map((v, i) => (
                  <span key={i} className={`gacha-tutorial-split-chip${i === row.length - 1 ? ' off-banner' : ''}`}>
                    {v}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="gacha-tutorial-footnote">{say('tutorial.splitFootnote')}</p>
    </div>
  );
}

function BasicsPageRampUp() {
  const say = useSiteText(GACHA_TEXT);
  const [pull, setPull] = useState(48);
  useEffect(() => {
    const id = setInterval(() => setPull((p) => (p >= 65 ? 48 : p + 1)), 1100);
    return () => clearInterval(id);
  }, []);
  const rates = ratesAtPull(pull);
  const isRamping = pull > 50;
  return (
    <div className="gacha-tutorial-ramp">
      <div className={`gacha-tutorial-ramp-pull${isRamping ? ' ramping' : ''}`}>
        {say(isRamping ? 'tutorial.softPity' : 'pull.number', { number: pull })}
      </div>
      <TutorialRarityRow
        items={[
          { n: 6, content: <span className="gacha-tutorial-pct">{(rates.six * 100).toFixed(isRamping ? 2 : 0)}%</span> },
          { n: 5, content: <span className="gacha-tutorial-pct">{(rates.five * 100).toFixed(isRamping ? 2 : 0)}%</span> },
          { n: 4, content: <span className="gacha-tutorial-pct">{(rates.four * 100).toFixed(isRamping ? 2 : 0)}%</span> },
          { n: 3, content: <span className="gacha-tutorial-pct">{(rates.three * 100).toFixed(isRamping ? 2 : 0)}%</span> },
        ]}
      />
    </div>
  );
}

// Two scenarios -- a low and a high starting pull count -- each doing
// the same build-up -> reset-to-0 -> count-up -> fade-out cycle, so
// it's clear the reset happens no matter how high the counter climbed
// first, not just for small numbers.
const RESET_SEQUENCES: { label: GachaKey; values: number[] }[] = [
  { label: 'tutorial.resetLow', values: [4, 5, 6, 7, 0, 1, 2, 3] },
  { label: 'tutorial.resetHigh', values: [45, 46, 47, 48, 0, 1, 2, 3] },
];
const RESET_HOLD_STEPS = 2; // extra steps to hold the fade-out before switching scenario

function BasicsPageReset() {
  const say = useSiteText(GACHA_TEXT);
  const cycleLength = RESET_SEQUENCES[0].values.length + RESET_HOLD_STEPS;
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % (cycleLength * RESET_SEQUENCES.length)), 550);
    return () => clearInterval(id);
  }, []);
  const scenarioIndex = Math.floor(step / cycleLength) % RESET_SEQUENCES.length;
  const localStep = step % cycleLength;
  const seq = RESET_SEQUENCES[scenarioIndex];
  const inSequence = localStep < seq.values.length;
  const isFading = !inSequence;
  const isResetMoment = localStep === 4;
  const count = inSequence ? seq.values[localStep] : seq.values[seq.values.length - 1];
  return (
    <div className={`gacha-tutorial-reset${isResetMoment ? ' hit' : ''}${isFading ? ' fading' : ''}`}>
      <span className="gacha-tutorial-reset-sublabel">{say(seq.label)}</span>
      {isResetMoment ? (
        <>
          <Stars count={6} />
          <span className="gacha-tutorial-reset-label">{say('tutorial.resetHit')}</span>
        </>
      ) : (
        <span className="gacha-tutorial-reset-label">{say('tutorial.sinceSix', { count })}</span>
      )}
    </div>
  );
}

// Measures the actual horizontal center of each of `count` box
// elements relative to their shared container, so a floating chip can
// be positioned exactly above whichever box it's "at" -- guessing a
// fixed percentage (e.g. 25%/75%) breaks as soon as the row isn't
// perfectly symmetric, which it usually isn't once separators like
// "‹ shared ›" (much wider than "✕") are in the mix.
function useBoxCenters(count: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const boxRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [centers, setCenters] = useState<number[] | null>(null);
  useLayoutEffect(() => {
    function measure() {
      const container = containerRef.current;
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      setCenters(
        boxRefs.current.map((el) => {
          if (!el) return 0;
          const rect = el.getBoundingClientRect();
          return rect.left - containerRect.left + rect.width / 2;
        })
      );
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [count]);
  const setBoxRef = (i: number) => (el: HTMLDivElement | null) => {
    boxRefs.current[i] = el;
  };
  return { containerRef, setBoxRef, centers };
}

// Slide 0 of BasicsPageCarryover (and reused by Kernel/Standard/
// Orienteering/Joint's own carryover pages) -- concrete pity-counter
// demo showing carryover actually succeeding (counter keeps climbing
// and lands a 6★), the mirror image of the isolated-pity flow's
// rejection. Pass fromLabel/toLabel directly for a genuine
// cross-category link (e.g. Standard -> Orienteering); repeatLabel is
// a shorthand for the same-category case (e.g. Featured -> Next
// Featured).
function CarryoverPityDemo({ repeatLabel, fromLabel, toLabel }: { repeatLabel?: TypeName; fromLabel?: TypeName; toLabel?: TypeName }) {
  const say = useSiteText(GACHA_TEXT);
  const left = say(`type.${fromLabel ?? repeatLabel ?? 'featured'}`);
  const right = toLabel ? say(`type.${toLabel}`) : say('tutorial.nextBanner', { banner: say(`type.${repeatLabel ?? 'featured'}`) });
  const frames = [
    { pos: 0, value: 48, obtained: false },
    { pos: 0, value: 48, obtained: false },
    { pos: 1, value: 48, obtained: false },
    { pos: 1, value: 50, obtained: false },
    { pos: 1, value: 53, obtained: false },
    { pos: 1, value: 53, obtained: true },
    { pos: 1, value: 53, obtained: true },
  ];
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % frames.length), 1200);
    return () => clearInterval(id);
  }, []);
  const frame = frames[step];
  const { containerRef, setBoxRef, centers } = useBoxCenters(2);
  return (
    <div className="gacha-tutorial-pity-flow" ref={containerRef}>
      <div className={`gacha-tutorial-pity-chip${frame.obtained ? ' obtained' : ''}`} style={{ left: centers ? centers[frame.pos] : 0, opacity: centers ? 1 : 0 }}>
        {frame.obtained ? say('tutorial.obtainedSix') : say('tutorial.pityCount', { count: frame.value })}
      </div>
      <div className="gacha-tutorial-pity-flow-row two">
        <div ref={setBoxRef(0)} className="gacha-tutorial-pity-flow-box linked">
          {left}
        </div>
        <span className="gacha-tutorial-carryover-link">{say('tutorial.shared')}</span>
        <div ref={setBoxRef(1)} className="gacha-tutorial-pity-flow-box linked">
          {right}
        </div>
      </div>
    </div>
  );
}

// Slide 1 of TwoSlideCarryoverDemo -- a chip that bounces from the
// first banner type to the second and back once, showing pity is
// genuinely shared both ways rather than a one-time transfer, then
// holds in place for the rest of this slide's display time. Remounts
// fresh (and so re-plays) each time TwoSlideCarryoverDemo cycles back
// to this slide.
const CARRYOVER_BOUNCE_POSITIONS = [0, 1, 0];

function CarryoverBouncingPair({ pairLeft, pairRight }: { pairLeft: TypeName; pairRight: TypeName }) {
  const say = useSiteText(GACHA_TEXT);
  const { containerRef, setBoxRef, centers } = useBoxCenters(2);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step >= CARRYOVER_BOUNCE_POSITIONS.length - 1) return;
    const id = setTimeout(() => setStep((s) => s + 1), 900);
    return () => clearTimeout(id);
  }, [step]);
  const pos = CARRYOVER_BOUNCE_POSITIONS[step];
  return (
    <div className="gacha-tutorial-pity-flow" ref={containerRef}>
      <div className="gacha-tutorial-pity-chip obtained" style={{ left: centers ? centers[pos] : 0, opacity: centers ? 1 : 0 }}>
        {say('tutorial.pity')}
      </div>
      <div className="gacha-tutorial-pity-flow-row two">
        <div ref={setBoxRef(0)} className="gacha-tutorial-pity-flow-box linked">
          {say(`type.${pairLeft}`)}
        </div>
        <span className="gacha-tutorial-carryover-link">{say('tutorial.shared')}</span>
        <div ref={setBoxRef(1)} className="gacha-tutorial-pity-flow-box linked">
          {say(`type.${pairRight}`)}
        </div>
      </div>
    </div>
  );
}

// A simpler 2-slide version of the carryover demo (pity demo, then a
// bouncing chip over the static shared pair) for banner types that
// don't need a third "isolated" slide -- currently Kernel, Standard,
// Orienteering, and Joint Operation. demoFromLabel/demoToLabel let the
// pity-demo slide show a genuine cross-category link (e.g. Standard ->
// Orienteering) instead of the same-category repeatLabel shorthand.
function TwoSlideCarryoverDemo({
  repeatLabel,
  pairLeft,
  pairRight,
  demoFromLabel,
  demoToLabel,
}: {
  repeatLabel?: TypeName;
  pairLeft: TypeName;
  pairRight: TypeName;
  demoFromLabel?: TypeName;
  demoToLabel?: TypeName;
}) {
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSlide((s) => (s + 1) % 2), 5700);
    return () => clearInterval(id);
  }, []);
  if (slide === 1) {
    return <CarryoverBouncingPair pairLeft={pairLeft} pairRight={pairRight} />;
  }
  return <CarryoverPityDemo repeatLabel={repeatLabel} fromLabel={demoFromLabel} toLabel={demoToLabel} />;
}

function BasicsPageCarryover() {
  const say = useSiteText(GACHA_TEXT);
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSlide((s) => (s + 1) % 3), 5700);
    return () => clearInterval(id);
  }, []);

  if (slide === 1) {
    return (
      <div className="gacha-tutorial-carryover">
        <div className="gacha-tutorial-carryover-shared-label">{say('tutorial.sharePity')}</div>
        <div className="gacha-tutorial-carryover-isolated-row">
          {(['featured', 'standard', 'joint', 'orienteering', 'trio'] as const).map((type) => (
            <div key={type} className="gacha-tutorial-carryover-box shared">
              {say(`type.${type}`)}
            </div>
          ))}
        </div>
        <div className="gacha-tutorial-carryover-pair">
          <div className="gacha-tutorial-carryover-box">{say('type.kernel')}</div>
          <span className="gacha-tutorial-carryover-link">{say('tutorial.shared')}</span>
          <div className="gacha-tutorial-carryover-box">{say('type.kernelLocating')}</div>
        </div>
      </div>
    );
  }
  if (slide === 2) {
    return (
      <div className="gacha-tutorial-carryover">
        <div className="gacha-tutorial-carryover-isolated-label">{say('tutorial.noCarryover')}</div>
        <div className="gacha-tutorial-carryover-isolated-row">
          {(['limited', 'crossover', 'celebration'] as const).map((type) => (
            <div key={type} className="gacha-tutorial-carryover-box isolated">
              {say(`type.${type}`)}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return <CarryoverPityDemo />;
}

// A single mini pull-result card, reusing the real simulator's own
// slide-in-and-glow animation classes so this preview actually looks
// like a Pull x10 reveal -- just with a rarity label instead of an
// operator portrait, and no reliance on any specific operator's icon.
function TutorialPullCard({ rarity, index }: { rarity: 5 | 6 | 4 | 3; index: number }) {
  const slideDirection = index % 2 === 0 ? 'gacha-pull-slide-bottom' : 'gacha-pull-slide-top';
  const isHighlight = rarity === 5 || rarity === 6;
  return (
    <div key={index} className={`gacha-tutorial-pull-card${isHighlight ? ' highlight' : ''} ${slideDirection}`}>
      {isHighlight ? (
        <>
          <Stars count={1} />
          <span className="gacha-tutorial-pull-card-label">{rarity}★</span>
        </>
      ) : (
        <span className="gacha-tutorial-pull-card-label dim">{rarity}★</span>
      )}
    </div>
  );
}

// Four illustrative Pull x10 outcomes, all satisfying "at least one
// 5★-or-higher in the first 10" in different ways -- cycles through
// them on a loop, replaying the slide-in reveal each time.
const FIRST_TEN_SCENARIOS: (5 | 6 | 4 | 3)[][] = [
  [3, 4, 3, 4, 5, 4, 3, 4, 3, 4],
  [4, 5, 3, 4, 5, 3, 4, 5, 4, 3],
  [3, 4, 3, 3, 4, 6, 4, 3, 4, 3],
  [4, 3, 5, 4, 3, 4, 6, 3, 4, 3],
];

function BasicsPageFirstTen() {
  const say = useSiteText(GACHA_TEXT);
  const [scenario, setScenario] = useState(0);
  useEffect(() => {
    // Changing every card's key at once is enough to force React to
    // unmount and remount all 10 in the same render, replaying the
    // slide-in animation together -- no need to briefly empty the grid
    // first, which was causing it to collapse and re-center each cycle.
    const id = setInterval(() => setScenario((s) => (s + 1) % FIRST_TEN_SCENARIOS.length), 2200);
    return () => clearInterval(id);
  }, []);
  const results = FIRST_TEN_SCENARIOS[scenario];
  return (
    <div className="gacha-tutorial-first-ten">
      <div className="gacha-tutorial-first-ten-title">{say('tutorial.firstTen')}</div>
      <div className="gacha-tutorial-pull-grid">
        {results.map((rarity, i) => <TutorialPullCard key={`${scenario}-${i}`} rarity={rarity} index={i} />)}
      </div>
    </div>
  );
}

function BasicsPageSixStarGuarantee() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-guarantee-examples">
      <span className="gacha-tutorial-guarantee-chip">{say('tutorial.guaranteeSelection')}</span>
      <span className="gacha-tutorial-guarantee-chip">{say('tutorial.guaranteeFeatured')}</span>
      <span className="gacha-tutorial-guarantee-chip">{say('tutorial.guaranteeLimited')}</span>
      <span className="gacha-tutorial-guarantee-chip">{say('tutorial.guaranteeCrossover')}</span>
    </div>
  );
}

// Fixed closing celebration image. Lazy, as every image but a page's hero: it is
// put in with the guide's last page and is on screen then, so it loads at once.
const BASICS_DONE_OPERATOR = "Wiš'adel";
const BASICS_DONE_IMAGE = `/six-star-skins/${BASICS_DONE_OPERATOR} - I am ${BASICS_DONE_OPERATOR}.webp`;

function BasicsPageDone() {
  const officialNames = useOfficialRecordNames();
  return (
    <div className="gacha-tutorial-done-row">
      <Image src={BASICS_DONE_IMAGE} alt={officialNames.operatorName(BASICS_DONE_OPERATOR)} width={120} height={120} className="gacha-tutorial-done-image" />
      <span className="gacha-tutorial-done-thumb">👍</span>
    </div>
  );
}

export const BASICS_PAGES: TutorialPage[] = [
  { Visual: BasicsPageRarities, text: 'basics.rarities' },
  { Visual: BasicsPageFeaturedSplits, text: 'basics.splits' },
  {
    Visual: BasicsPageRampUp,
    text: 'basics.rampUp',
  },
  { Visual: BasicsPageReset, text: 'basics.reset' },
  {
    Visual: BasicsPageCarryover,
    text: 'basics.carryover',
  },
  { Visual: BasicsPageFirstTen, text: 'basics.firstTen' },
  {
    Visual: BasicsPageSixStarGuarantee,
    text: 'basics.guarantees',
  },
  { Visual: BasicsPageDone, text: 'basics.done' },
];

// Same six-star roster used by Celebration's tutorial, reused here so
// Orienteering has real referenceable operators too instead of Greek
// letters standing in for nothing in particular.
const SIX_STAR_SHOWCASE_OPERATORS = ['Bagpipe', 'Aak', 'Nightingale', 'Passenger', 'Saria', 'Surtr'];
const ORIENTEERING_FIVE_OPERATORS = ['Blue Poison', 'Lappland', 'Specter', 'Platinum', 'Mayer', 'Glaucus'];
const ORIENTEERING_SIX_PICKED = [0, 2, 4];
const ORIENTEERING_FIVE_PICKED = [1, 3, 5];

function sixStarIconPath(name: string): string {
  return `/six-star-icons/${name} - Base.webp`;
}
function fiveStarIconPath(name: string): string {
  return `/five-star-icons/${name} - Base.webp`;
}

function OrienteeringPageSixSelection() {
  const totalSteps = 4; // 3 reveals + 1 hold, then loop
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s >= totalSteps ? 0 : s + 1)), 650);
    return () => clearInterval(id);
  }, []);
  const revealed = Math.min(step, 3);
  const showResult = step >= 3;
  return (
    <div className="gacha-tutorial-orienteering-row">
      {SIX_STAR_SHOWCASE_OPERATORS.map((name, i) => {
        const order = ORIENTEERING_SIX_PICKED.indexOf(i);
        const picked = order !== -1 && order < revealed;
        return (
          <div key={i} className={`gacha-tutorial-pick-slot${picked ? ' picked' : ''}`}>
            <Image src={sixStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
            <span className="gacha-tutorial-pick-label small">{name}</span>
            {showResult && picked && <span className="gacha-tutorial-pick-pct">33.3%</span>}
          </div>
        );
      })}
    </div>
  );
}

// Unlike six-stars, the 3 NOT chosen still stay pullable here -- just
// at reduced weight -- so this animates two distinct reveal groups:
// the 3 chosen (60% shared, "picked") and the 3 remaining (40% shared,
// "included" -- a lighter highlight showing they're still live, just
// not preferred).
function OrienteeringPageFiveSelection() {
  const totalSteps = 7; // 3 chosen reveals + 3 remaining reveals + 1 hold, then loop
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s >= totalSteps ? 0 : s + 1)), 650);
    return () => clearInterval(id);
  }, []);
  const chosenRevealed = Math.min(step, 3);
  const remainingRevealed = Math.max(0, Math.min(step - 3, 3));
  const showResult = step >= 6;
  const remainingIndices = ORIENTEERING_FIVE_OPERATORS.map((_, i) => i).filter((i) => !ORIENTEERING_FIVE_PICKED.includes(i));
  return (
    <div className="gacha-tutorial-orienteering-row">
      {ORIENTEERING_FIVE_OPERATORS.map((name, i) => {
        const isChosen = ORIENTEERING_FIVE_PICKED.includes(i);
        const chosenOrder = ORIENTEERING_FIVE_PICKED.indexOf(i);
        const chosenShown = isChosen && chosenOrder < chosenRevealed;
        const remainingOrder = remainingIndices.indexOf(i);
        const remainingShown = !isChosen && remainingOrder !== -1 && remainingOrder < remainingRevealed;
        return (
          <div key={i} className={`gacha-tutorial-pick-slot${chosenShown ? ' picked' : remainingShown ? ' included' : ''}`}>
            <Image src={fiveStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
            <span className="gacha-tutorial-pick-label small">{name}</span>
            {showResult && chosenShown && <span className="gacha-tutorial-pick-pct">20%</span>}
            {showResult && remainingShown && <span className="gacha-tutorial-pick-pct dim">13.3%</span>}
          </div>
        );
      })}
    </div>
  );
}

const ORIENTEERING_PAGES: TutorialPage[] = [
  {
    Visual: OrienteeringPageSixSelection,
    text: 'orienteering.six',
  },
  {
    Visual: OrienteeringPageFiveSelection,
    text: 'orienteering.five',
  },
  {
    Visual: () => <TwoSlideCarryoverDemo pairLeft="standard" pairRight="orienteering" demoFromLabel="standard" demoToLabel="orienteering" />,
    text: 'shared.carryover',
  },
];

// A left-facing shopping trolley -- marks which of the selected
// six-star/five-star picks the player chose to make shop-buyable.
function TrolleyIcon() {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" className="gacha-tutorial-trolley-icon" style={{ transform: 'scaleX(-1)' }}>
      <path d="M2 3h2l1.5 9h9L17 6H6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="8" cy="16" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="14" cy="16" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

// Kernel Locating shows the same 6 showcase operators per rarity as
// Orienteering, plus a "+6" marker since there are actually 12
// candidates of each rarity -- drawing all 12 would be excessive for
// an illustrative example. One picked six-star and one picked
// five-star show the trolley icon, marking them as the ones chosen to
// also be shop-buyable.
function KernelLocatingPageSelection() {
  const totalSteps = 7;
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s >= totalSteps ? 0 : s + 1)), 650);
    return () => clearInterval(id);
  }, []);
  const sixRevealed = Math.min(step, 3);
  const fiveRevealed = Math.max(0, Math.min(step - 3, 3));
  return (
    <div className="gacha-tutorial-orienteering">
      <div className="gacha-tutorial-orienteering-row">
        {SIX_STAR_SHOWCASE_OPERATORS.map((name, i) => {
          const order = ORIENTEERING_SIX_PICKED.indexOf(i);
          const picked = order !== -1 && order < sixRevealed;
          const isShopPick = order === 0 && picked;
          return (
            <div key={i} className={`gacha-tutorial-pick-slot${picked ? ' picked' : ''}`}>
              <Image src={sixStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
              <span className="gacha-tutorial-pick-label small">{name}</span>
              {isShopPick && <TrolleyIcon />}
            </div>
          );
        })}
        <div className="gacha-tutorial-pick-slot more">
          <span className="gacha-tutorial-pick-more">+6</span>
        </div>
      </div>
      <div className="gacha-tutorial-orienteering-row">
        {ORIENTEERING_FIVE_OPERATORS.map((name, i) => {
          const order = ORIENTEERING_FIVE_PICKED.indexOf(i);
          const picked = order !== -1 && order < fiveRevealed;
          const isShopPick = order === 0 && picked;
          return (
            <div key={i} className={`gacha-tutorial-pick-slot${picked ? ' picked' : ''}`}>
              <Image src={fiveStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
              <span className="gacha-tutorial-pick-label small">{name}</span>
              {isShopPick && <TrolleyIcon />}
            </div>
          );
        })}
        <div className="gacha-tutorial-pick-slot more">
          <span className="gacha-tutorial-pick-more">+6</span>
        </div>
      </div>
    </div>
  );
}

const KERNEL_LOCATING_PAGES: TutorialPage[] = [
  {
    Visual: KernelLocatingPageSelection,
    text: 'kernelLocating.choose',
  },
  {
    Visual: KernelPageSplit,
    text: 'kernelLocating.split',
  },
  { Visual: KernelPageAdvisory, text: 'kernel.advice' },
  { Visual: KernelPageCarryover, text: 'kernel.carryover' },
];

function JointPageFeatured() {
  const sixOps = SIX_STAR_SHOWCASE_OPERATORS.slice(0, 4);
  const fiveOps = ORIENTEERING_FIVE_OPERATORS;
  return (
    <div className="gacha-tutorial-orienteering">
      <div className="gacha-tutorial-orienteering-row">
        {sixOps.map((name) => (
          <div key={name} className="gacha-tutorial-pick-slot picked">
            <Image src={sixStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
            <span className="gacha-tutorial-pick-label small">{name}</span>
            <span className="gacha-tutorial-pick-pct">25%</span>
          </div>
        ))}
      </div>
      <div className="gacha-tutorial-orienteering-row">
        {fiveOps.map((name) => (
          <div key={name} className="gacha-tutorial-pick-slot picked">
            <Image src={fiveStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
            <span className="gacha-tutorial-pick-label small">{name}</span>
            <span className="gacha-tutorial-pick-pct">16.7%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const JOINT_PAGES: TutorialPage[] = [
  {
    Visual: JointPageFeatured,
    text: 'joint.featured',
  },
  {
    Visual: () => <TwoSlideCarryoverDemo pairLeft="standard" pairRight="joint" demoFromLabel="standard" demoToLabel="joint" />,
    text: 'shared.carryover',
  },
];

const CELEBRATION_INITIALLY_OWNED = [0, 3];

function CelebrationPagePool() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-orienteering-row">
      {SIX_STAR_SHOWCASE_OPERATORS.map((name, i) => {
        const owned = CELEBRATION_INITIALLY_OWNED.includes(i);
        return (
          <div key={i} className={`gacha-tutorial-pick-slot${owned ? ' owned' : ' picked'}`}>
            <Image src={sixStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
            <span className="gacha-tutorial-pick-label small">{name}</span>
            <span className="gacha-tutorial-pick-status">{owned ? say('tutorial.owned') : say('tutorial.available')}</span>
          </div>
        );
      })}
    </div>
  );
}

function CelebrationPageBlowOpen() {
  const say = useSiteText(GACHA_TEXT);
  const [phase, setPhase] = useState(0); // 0 = before, 1 = obtaining, 2 = after
  useEffect(() => {
    const id = setInterval(() => setPhase((p) => (p + 1) % 3), 2300);
    return () => clearInterval(id);
  }, []);
  const justObtained = 2;
  return (
    <div className="gacha-tutorial-celebration-pool">
      <div className="gacha-tutorial-orienteering-row">
        {SIX_STAR_SHOWCASE_OPERATORS.map((name, i) => {
          let cls = 'picked';
          let status: GachaKey = 'tutorial.available';
          if (phase === 0) {
            if (CELEBRATION_INITIALLY_OWNED.includes(i)) {
              cls = 'owned';
              status = 'tutorial.owned';
            }
          } else if (phase === 1) {
            if (i === justObtained) {
              cls = 'just-obtained';
              status = 'tutorial.obtained';
            } else if (CELEBRATION_INITIALLY_OWNED.includes(i)) {
              cls = 'owned';
              status = 'tutorial.owned';
            }
          }
          // phase 2 ("after"): every slot -- including the one just
          // obtained -- goes back to Available. Nothing stays excluded,
          // which is exactly why pulling further risks a duplicate.
          return (
            <div key={i} className={`gacha-tutorial-pick-slot ${cls}`}>
              <Image src={sixStarIconPath(name)} alt={name} width={36} height={36} className="gacha-tutorial-pick-icon" />
              <span className="gacha-tutorial-pick-label small">{name}</span>
              <span className="gacha-tutorial-pick-status">{say(status)}</span>
            </div>
          );
        })}
      </div>
      <p className="gacha-tutorial-footnote">
        {say(phase === 0 ? 'tutorial.celebrationBefore' : phase === 1 ? 'tutorial.celebrationObtain' : 'tutorial.celebrationAfter')}
      </p>
    </div>
  );
}

function IsolatedPityFlowDemo({ type }: { type: TypeName }) {
  const say = useSiteText(GACHA_TEXT);
  // Two independent chips: "a" is the original 30-pity counter that
  // gets rejected and settles back at Previous Banner for good --
  // never moving again -- while "b" is a brand new counter that fades
  // in fresh at the current banner afterward and does the rest of the
  // journey on its own. Using one chip for both halves made it look
  // like the same counter was physically traveling back and forth.
  const steps: {
    a: { pos: number; value: number; shake: boolean };
    b: { pos: number; value: number; shake: boolean; visible: boolean; fizzling: boolean };
  }[] = [
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 1, value: 0, shake: false, visible: false, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 1, value: 0, shake: false, visible: false, fizzling: false } },
    { a: { pos: 1, value: 30, shake: false }, b: { pos: 1, value: 0, shake: false, visible: false, fizzling: false } },
    { a: { pos: 1, value: 30, shake: true }, b: { pos: 1, value: 0, shake: false, visible: false, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 1, value: 0, shake: false, visible: false, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 1, value: 0, shake: false, visible: true, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 1, value: 3, shake: false, visible: true, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 1, value: 5, shake: false, visible: true, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 1, value: 8, shake: false, visible: true, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 2, value: 8, shake: false, visible: true, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 2, value: 8, shake: true, visible: true, fizzling: false } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 2, value: 8, shake: false, visible: true, fizzling: true } },
    { a: { pos: 0, value: 30, shake: false }, b: { pos: 2, value: 8, shake: false, visible: false, fizzling: false } },
  ];
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % steps.length), 1200);
    return () => clearInterval(id);
  }, []);
  const frame = steps[step];
  const { containerRef, setBoxRef, centers } = useBoxCenters(3);
  return (
    <div className="gacha-tutorial-pity-flow" ref={containerRef}>
      <div className={`gacha-tutorial-pity-chip${frame.a.shake ? ' shake' : ''}`} style={{ left: centers ? centers[frame.a.pos] : 0, opacity: centers ? 1 : 0 }}>
        {say('tutorial.pityCount', { count: frame.a.value })}
      </div>
      <div
        className={`gacha-tutorial-pity-chip${frame.b.shake ? ' shake' : ''}${frame.b.fizzling ? ' fizzling' : ''}`}
        style={{ left: centers ? centers[frame.b.pos] : 0, opacity: centers && frame.b.visible ? 1 : 0 }}
      >
        {say('tutorial.pityCount', { count: frame.b.value })}
      </div>
      <div className="gacha-tutorial-pity-flow-row">
        <div ref={setBoxRef(0)} className="gacha-tutorial-pity-flow-box">
          {say('tutorial.previousBanner')}
        </div>
        <span className="gacha-tutorial-pity-flow-x">✕</span>
        <div ref={setBoxRef(1)} className="gacha-tutorial-pity-flow-box celebration">
          {say(`type.${type}`)}
        </div>
        <span className="gacha-tutorial-pity-flow-x">✕</span>
        <div ref={setBoxRef(2)} className="gacha-tutorial-pity-flow-box">
          {say('tutorial.futureBanner')}
        </div>
      </div>
    </div>
  );
}

const CELEBRATION_PAGES: TutorialPage[] = [
  { Visual: CelebrationPagePool, text: 'celebration.pool' },
  {
    Visual: CelebrationPageBlowOpen,
    text: 'celebration.reopen',
  },
  {
    Visual: () => <IsolatedPityFlowDemo type="celebration" />,
    text: 'celebration.isolated',
  },
];

function KernelPageSplit() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <TutorialRarityRow
      items={[
        {
          n: 6,
          content: (
            <div className="gacha-tutorial-split-list">
              <div className="gacha-tutorial-split-row">
                <span className="gacha-tutorial-split-chip">25%</span>
                <span className="gacha-tutorial-split-chip">25%</span>
              </div>
              <span className="gacha-tutorial-footnote">{say('tutorial.twoFeatured')}</span>
            </div>
          ),
        },
        {
          n: 5,
          content: (
            <div className="gacha-tutorial-split-list">
              <div className="gacha-tutorial-split-row">
                <span className="gacha-tutorial-split-chip">16.7%</span>
                <span className="gacha-tutorial-split-chip">16.7%</span>
                <span className="gacha-tutorial-split-chip">16.7%</span>
              </div>
              <span className="gacha-tutorial-footnote">{say('tutorial.threeFeatured')}</span>
            </div>
          ),
        },
      ]}
    />
  );
}

// Fixed illustrative example -- deliberately NOT derived from the
// currently-selected banner, so this tutorial page keeps showing the
// same reference image regardless of which/how many kernel banners
// get added later.
// Fixed illustrative example -- deliberately NOT derived from the
// currently-selected banner, so this tutorial page keeps showing the
// same reference image regardless of which/how many banners of this
// type get added later.
const KERNEL_EXAMPLE_IMAGE = '/headhunting-banner-images/Kernel 57 (Global).webp';
const STANDARD_EXAMPLE_IMAGE = '/headhunting-banner-images/Standard Pool 171 (Global).webp';

function KernelPageShopOperator() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-kernel-shop">
      <div className="gacha-tutorial-kernel-shop-image-wrap">
        <Image src={KERNEL_EXAMPLE_IMAGE} alt={say('tutorial.kernelExample')} width={280} height={140} style={{ objectFit: 'cover', width: '100%', height: 'auto' }} />
      </div>
      <div className="gacha-tutorial-kernel-shop-legend">
        <p>
          <Stars count={6} /> {say('tutorial.kernelShopSix')}
        </p>
        <p>
          <Stars count={5} /> {say('tutorial.kernelShopFive')}
        </p>
      </div>
    </div>
  );
}

function KernelPageAdvisory() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-advisory-row">
      <span className="gacha-tutorial-advisory-bad">{say('tutorial.adviceBad')}</span>
      <span className="gacha-tutorial-advisory-good">{say('tutorial.adviceGood')}</span>
    </div>
  );
}

function KernelPageCarryover() {
  return <TwoSlideCarryoverDemo repeatLabel="kernel" pairLeft="kernelLocating" pairRight="kernel" />;
}

const KERNEL_PAGES: TutorialPage[] = [
  { Visual: KernelPageSplit, text: 'kernel.split' },
  {
    Visual: KernelPageShopOperator,
    text: 'kernel.shop',
  },
  { Visual: KernelPageAdvisory, text: 'kernel.advice' },
  { Visual: KernelPageCarryover, text: 'kernel.carryover' },
];

// Standard's tutorial mimics Kernel's own page structure entirely --
// its own split (page 1) and advisory (page 3) pages are literally the
// same components Kernel uses, since the underlying mechanics are the
// same shape; only the shop-operator page (2) and carryover page (4)
// have Standard-specific content.
function StandardPageShopOperator() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-kernel-shop">
      <div className="gacha-tutorial-kernel-shop-image-wrap">
        <Image src={STANDARD_EXAMPLE_IMAGE} alt={say('tutorial.standardExample')} width={280} height={140} style={{ objectFit: 'cover', width: '100%', height: 'auto' }} />
      </div>
      <div className="gacha-tutorial-kernel-shop-legend">
        <p>
          <Stars count={6} /> {say('tutorial.standardShopSix')}
        </p>
        <p>
          <Stars count={5} /> {say('tutorial.standardShopFive')}
        </p>
      </div>
    </div>
  );
}

function StandardPageCarryover() {
  return <TwoSlideCarryoverDemo repeatLabel="standard" pairLeft="featured" pairRight="standard" />;
}

const STANDARD_PAGES: TutorialPage[] = [
  { Visual: KernelPageSplit, text: 'kernel.split' },
  {
    Visual: StandardPageShopOperator,
    text: 'standard.shop',
  },
  { Visual: KernelPageAdvisory, text: 'kernel.advice' },
  { Visual: StandardPageCarryover, text: 'standard.carryover' },
];

// Featured only ever has a single featured six-star (always 50/50 with
// off-banner), but the five-star slot varies banner to banner between
// exactly 1 or exactly 2 featured five-stars -- cycles between those
// two real shapes rather than showing an invented average.
function FeaturedPageSplit() {
  const say = useSiteText(GACHA_TEXT);
  const fiveVariants = [[50, 50], [25, 25, 50]];
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => s + 1), 2200);
    return () => clearInterval(id);
  }, []);
  const fiveRow = fiveVariants[step % fiveVariants.length];
  return (
    <div className="gacha-tutorial-splits">
      <div className="gacha-tutorial-splits-row">
        <div className="gacha-tutorial-rarity-col">
          <Stars count={6} />
          <div className="gacha-tutorial-split-row">
            <span className="gacha-tutorial-split-chip">50</span>
            <span className="gacha-tutorial-split-chip off-banner">50</span>
          </div>
        </div>
        <div className="gacha-tutorial-rarity-col">
          <Stars count={5} />
          <div className="gacha-tutorial-split-row">
            {fiveRow.map((v, i) => (
              <span key={i} className={`gacha-tutorial-split-chip${i === fiveRow.length - 1 ? ' off-banner' : ''}`}>
                {v}
              </span>
            ))}
          </div>
        </div>
        <div className="gacha-tutorial-rarity-col">
          <Stars count={4} />
          <div className="gacha-tutorial-split-row">
            <span className="gacha-tutorial-split-chip">50</span>
            <span className="gacha-tutorial-split-chip off-banner">50</span>
          </div>
        </div>
      </div>
      <p className="gacha-tutorial-footnote">{say('tutorial.splitFootnote')}</p>
    </div>
  );
}

// Pulls 141-150 land no six-star at all -- protection is now active,
// but the next batch shows the guarantee only kicks in whenever the
// next six-star actually lands (here pull 155), not forced exactly at
// 150, and that six-star is automatically the featured one.
const FEATURED_150_FILLER: (5 | 6 | 4 | 3)[] = [3, 4, 3, 4, 3, 4, 3, 4, 4, 3];
const FEATURED_AFTER_150: (5 | 6 | 4 | 3)[] = [4, 3, 4, 3, 6];

function FeaturedPageProtection() {
  const say = useSiteText(GACHA_TEXT);
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setPhase((p) => (p + 1) % 2), 2400);
    return () => clearInterval(id);
  }, []);

  if (phase === 1) {
    return (
      <div className="gacha-tutorial-first-ten">
        <div className="gacha-tutorial-first-ten-title">
          {say('tutorial.pullRange', { from: 151, to: 155 })} <span className="gacha-tutorial-pity-inline">{say('tutorial.protectionActive')}</span>
        </div>
        <div className="gacha-tutorial-pull-grid">
          {FEATURED_AFTER_150.map((rarity, i) => (
            <TutorialPullCard key={`p1-${i}`} rarity={rarity} index={i} />
          ))}
        </div>
        <span className="gacha-tutorial-guarantee-label triggered">{say('tutorial.guaranteedFeatured')}</span>
      </div>
    );
  }
  return (
    <div className="gacha-tutorial-first-ten">
      <div className="gacha-tutorial-first-ten-title">
        {say('tutorial.pullRange', { from: 141, to: 150 })} <span className="gacha-tutorial-pity-inline">{say('tutorial.pullCount', { count: 150 })}</span>
      </div>
      <div className="gacha-tutorial-pull-grid">
        {FEATURED_150_FILLER.map((rarity, i) => (
          <TutorialPullCard key={`p0-${i}`} rarity={rarity} index={i} />
        ))}
      </div>
    </div>
  );
}

const FEATURED_PAGES: TutorialPage[] = [
  {
    Visual: FeaturedPageSplit,
    text: 'featured.split',
  },
  {
    Visual: FeaturedPageProtection,
    text: 'featured.protection',
  },
  { Visual: StandardPageCarryover, text: 'standard.carryover' },
];

function LimitedPageFeaturedSplit() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-limited-cards">
      <div className="gacha-tutorial-pick-slot picked">
        <Stars count={6} />
        <span className="gacha-tutorial-pick-pct">35%</span>
      </div>
      <div className="gacha-tutorial-pick-slot picked">
        <Stars count={6} />
        <span className="gacha-limited-tag">{say('tag.limited')}</span>
        <span className="gacha-tutorial-pick-pct">35%</span>
      </div>
      <div className="gacha-tutorial-pick-slot picked">
        <Stars count={5} />
        <span className="gacha-tutorial-pick-pct">50%</span>
      </div>
    </div>
  );
}

// Animates the off-banner card's bar at a baseline height while the 3
// rate-up cards' bars grow to 5x that height and back, looping, to
// make the multiplier visually obvious rather than just stating "5x".
function LimitedPageRateUps() {
  const say = useSiteText(GACHA_TEXT);
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setGrown((g) => !g), 1400);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="gacha-tutorial-rateup-demo">
      <div className="gacha-tutorial-rateup-col">
        <div className="gacha-tutorial-rateup-bar" style={{ height: 16 }} />
        <Stars count={6} />
        <span className="gacha-tutorial-pick-status">{say('tutorial.offBanner')}</span>
        <span className="gacha-tutorial-pick-pct">1x</span>
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="gacha-tutorial-rateup-col">
          <div className="gacha-tutorial-rateup-bar rateup" style={{ height: grown ? 80 : 16 }} />
          <Stars count={6} />
          <span className="gacha-rate-up-tag">{say('tag.rateUp')}</span>
          <span className="gacha-tutorial-pick-pct">{grown ? '5x' : '1x'}</span>
        </div>
      ))}
    </div>
  );
}

function LimitedPageSameChance() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-limited-cards">
      <div className="gacha-tutorial-pick-slot picked">
        <Stars count={6} />
        <span className="gacha-tutorial-pick-status">{say('tutorial.sameSeries')}</span>
      </div>
      <span className="gacha-tutorial-equals">=</span>
      <div className="gacha-tutorial-pick-slot picked">
        <Stars count={6} />
        <span className="gacha-tutorial-pick-status">{say('tutorial.offBanner')}</span>
      </div>
    </div>
  );
}

// Pulls 281-290 and 291-300 both deliberately contain no natural 5★/6★
// hit -- the whole point of this page is that the guarantee exists
// because the player DIDN'T land the featured limited naturally by
// pull 300, so the reveal at the end has to be the thing that grants
// it. 301-310 then shows pity continuing to climb regardless (the
// guarantee doesn't reset it) until it naturally triggers on its own,
// landing an ordinary (non-limited) 6★.
const LIMITED_300_FILLER_A: (5 | 6 | 4 | 3)[] = [3, 4, 3, 4, 3, 4, 4, 3, 4, 3];
const LIMITED_300_FILLER_B: (5 | 6 | 4 | 3)[] = [4, 3, 3, 4, 3, 4, 3, 4, 4, 3];
const LIMITED_300_FILLER_C: (5 | 6 | 4 | 3)[] = [3, 4, 3, 4, 3, 4, 3, 4, 3, 6];

function LimitedPage300Guarantee() {
  const say = useSiteText(GACHA_TEXT);
  const phases = ['a', 'b', 'reveal300', 'c'] as const;
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setPhase((p) => (p + 1) % phases.length), 2200);
    return () => clearInterval(id);
  }, []);
  const current = phases[phase];

  if (current === 'reveal300') {
    return (
      <div className="gacha-tutorial-first-ten">
        <div className="gacha-tutorial-first-ten-title">
          {say('pull.number', { number: 300 })} <span className="gacha-tutorial-pity-inline">{say('tutorial.pityCount', { count: 53 })}</span>
        </div>
        <div className="gacha-tutorial-pull-grid">
          {LIMITED_300_FILLER_B.map((rarity, i) => (
            <TutorialPullCard key={`b-${i}`} rarity={rarity} index={i} />
          ))}
        </div>
        <div className="gacha-tutorial-guarantee-row">
          <div className="gacha-tutorial-pull-card highlight small">
            <Stars count={1} />
            <span className="gacha-tutorial-pull-card-label">6★</span>
          </div>
          <span className="gacha-tutorial-guarantee-label">{say('tutorial.limitedGuarantee')}</span>
        </div>
      </div>
    );
  }

  const from = current === 'a' ? 281 : current === 'b' ? 291 : 301;
  const label = say('tutorial.pullRange', { from, to: from + 9 });
  const results = current === 'a' ? LIMITED_300_FILLER_A : current === 'b' ? LIMITED_300_FILLER_B : LIMITED_300_FILLER_C;
  const pity = current === 'a' ? 43 : current === 'b' ? 53 : null;
  return (
    <div className="gacha-tutorial-first-ten">
      <div className="gacha-tutorial-first-ten-title">
        {label}
        {pity !== null && <span className="gacha-tutorial-pity-inline">{say('tutorial.pityCount', { count: pity })}</span>}
      </div>
      <div className="gacha-tutorial-pull-grid">
        {results.map((rarity, i) => (
          <TutorialPullCard key={`${current}-${i}`} rarity={rarity} index={i} />
        ))}
      </div>
      {current === 'c' && <span className="gacha-tutorial-guarantee-label triggered">{say('tutorial.pityNatural')}</span>}
    </div>
  );
}

function LimitedPageSparkStore() {
  const say = useSiteText(GACHA_TEXT);
  return (
    <div className="gacha-tutorial-limited-cards">
      <div className="gacha-tutorial-pick-slot picked">
        <Stars count={6} />
        <span className="gacha-tutorial-pick-status">{say('tutorial.currentFeatured')}</span>
        <span className="gacha-tutorial-pick-pct">300</span>
      </div>
      <div className="gacha-tutorial-pick-slot picked">
        <Stars count={6} />
        <span className="gacha-tutorial-pick-status">{say('tutorial.olderLimited')}</span>
        <span className="gacha-tutorial-pick-pct">200</span>
      </div>
      <div className="gacha-tutorial-pick-slot owned">
        <Stars count={5} />
        <span className="gacha-tutorial-pick-status">{say('tutorial.notRecommended')}</span>
        <span className="gacha-tutorial-pick-pct">75</span>
      </div>
    </div>
  );
}

const LIMITED_PAGES: TutorialPage[] = [
  {
    Visual: LimitedPageFeaturedSplit,
    text: 'limited.split',
  },
  {
    Visual: LimitedPageRateUps,
    text: 'limited.rateUps',
  },
  {
    Visual: LimitedPageSameChance,
    text: 'limited.sameChance',
  },
  {
    Visual: LimitedPage300Guarantee,
    text: 'limited.guarantee',
  },
  {
    Visual: LimitedPageSparkStore,
    text: 'limited.spark',
  },
  {
    Visual: () => <IsolatedPityFlowDemo type="limited" />,
    text: 'limited.isolated',
  },
];

function SelectionExample() {
  const say = useSiteText(GACHA_TEXT);
  return <div className="gacha-tutorial-guarantee-examples">
    <span className="gacha-tutorial-guarantee-chip">{say('tutorial.selectionFirst')}</span>
    <span className="gacha-tutorial-guarantee-chip">{say('tutorial.selectionSecond')}</span>
  </div>;
}

function TrioRates() {
  const say = useSiteText(GACHA_TEXT);
  return <TutorialRarityRow items={[
    { n: 6, content: <span>{say('tutorial.trioShare', { percent: 100 })}</span> },
    { n: 5, content: <span>{say('tutorial.trioShare', { percent: 60 })}</span> },
    { n: 4, content: <span>{say('tutorial.trioShare', { percent: 45 })}</span> },
  ]} />;
}

const TRIO_PAGES: TutorialPage[] = [
  { Visual: TrioRates, text: 'trio.rates' },
  { Visual: () => <TwoSlideCarryoverDemo pairLeft="standard" pairRight="trio" demoFromLabel="standard" demoToLabel="trio" />,
    text: 'trio.pity' },
];

function CrossoverShare() {
  const say = useSiteText(GACHA_TEXT);
  return <TutorialRarityRow items={[{ n: 6, content: <span>{say('tutorial.featuredShare', { percent: 50 })}</span> }, { n: 5, content: <span>{say('tutorial.featuredShare', { percent: 50 })}</span> }]} />;
}

function crossoverGuide(banner: BannerConfig): TutorialPage[] {
  /* The 5★ rules: the share, then an early featured 5★ (every120) and the other featured 5★
     after the first (two featured), each where the banner has it. */
  const early = banner.sixStarGuarantee === 'every120';
  const other = banner.fiveStarFeatured.length === 2;
  return [
    { Visual: CrossoverShare, text: banner.sixStarGuarantee === 'first120' ? 'crossover.first120' : 'crossover.every120' },
    { Visual: () => <Stars count={5} />, text: early ? (other ? 'crossover.fiveEarlyOther' : 'crossover.fiveEarly') : (other ? 'crossover.fiveOther' : 'crossover.five') },
    { Visual: () => <IsolatedPityFlowDemo type="crossover" />, text: 'crossover.pity' },
  ];
}

const BANNER_TUTORIAL_PAGES = {
  orienteering: ORIENTEERING_PAGES, celebration: CELEBRATION_PAGES, kernel: KERNEL_PAGES,
  standard: STANDARD_PAGES, limited: LIMITED_PAGES, kernelLocating: KERNEL_LOCATING_PAGES,
  joint: JOINT_PAGES, featured: FEATURED_PAGES, trio: TRIO_PAGES,
} satisfies Record<Exclude<BannerType, 'crossover'>, TutorialPage[]>;

export function bannerTutorialPages(banner: BannerConfig | null): TutorialPage[] | null {
  if (!banner) return null;
  if (banner.type === 'crossover') return crossoverGuide(banner);
  if (banner.type === 'kernel' && banner.label.startsWith('Celebration - Kernel')) return [
    { Visual: CelebrationPagePool, text: 'celebrationKernel.pool' },
    { Visual: () => <IsolatedPityFlowDemo type="celebration" />, text: 'celebrationKernel.pity' },
  ];
  const pages = BANNER_TUTORIAL_PAGES[banner.type];
  if (banner.type === 'featured' && banner.sixStarGuarantee !== 'focused') return pages.filter(page => page.Visual !== FeaturedPageProtection);
  if (banner.type === 'limited' && banner.sixStarGuarantee !== 'limitedBonus') return pages.filter(page => page.Visual !== LimitedPage300Guarantee);
  if (banner.sixStarGuarantee !== 'selection') return pages;
  return [{ Visual: SelectionExample, text: banner.type === 'kernel' ? 'selection.kernel' : 'selection.standard' }, ...pages];
}

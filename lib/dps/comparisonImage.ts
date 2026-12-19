import { buildConditions, buildLabel, burstThreshold, calculate, profile, type Build, type DamageType, type Target } from './calculator';
import { fallout, firstBurst } from './breakpoints';
import { usesEnemyTarget } from './controls';
import { damageBasis, dpsLabel } from './damageLabels';
import { healingMeasures } from './healing';
import { SaidError } from '../i18n/said';
import { elementText, inEnglish, say, wordModel, type ModelFormat, type ModelSaying } from './strings';

export type ImageView = 'condensed' | 'detailed';
interface ExportOptions {
  view: ImageView;
  svg: SVGSVGElement;
  metric: string;
  probe: string;
  target: Target;
  targetName: string;
  targetNote?: string;
  healingAllies?: number;
  series: { build: Build; value: string; model: string; colorToken: string; live?: boolean; details?: string[] }[];
  timeline: HTMLTableElement | null;
  /** Words the model's messages in the reader's language. */
  format: ModelFormat;
}

/** Why the PNG could not be made. */
type ImageFailure = 'create' | 'save';

const width = 1080;
const inset = 36;
const inner = width - inset * 2;

const number = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 2 });

// The live SVG already contains the sampled steps, gaps, zoom clipping and probe.
// Inline its theme paint before decoding it as an independent image.
function plotImage(svg: SVGSVGElement, chartHeight: number) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const originals = svg.querySelectorAll('text,line,path,circle,rect');
  copy.querySelectorAll('text,line,path,circle,rect').forEach((el, i) => {
    const style = getComputedStyle(originals[i]);
    for (const prop of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-family']) {
      el.setAttribute(prop, style.getPropertyValue(prop));
    }
  });
  copy.setAttribute('width', String(inner));
  copy.setAttribute('height', String(chartHeight));
  const image = new Image();
  image.src =
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
  return image;
}

function breakdown(b: Build, target: Target, allies: number, format: ModelFormat) {
  const word = (saying: ModelSaying, separator?: string) => wordModel(format, saying, separator);
  const seconds = (n: number | null) => (n === null ? '—' : format('image.seconds', { value: number(n) }));
  const r = calculate(b, target);
  if (!r.available) return [];
  const basis = word(damageBasis(r));
  const lines = r.friendlyFire && !r.damage ? [] : [
    [
      format('image.sourceAtk', { atk: number(r.sourceAtk) }),
      r.interval ? format('image.repeats', { seconds: seconds(r.interval) }) : '',
    ]
      .filter(Boolean)
      .join(' · '),
  ];
  if (r.friendlyFire) lines.push(format('image.friendlyFire', {
    def: number(r.friendlyFire.def), hits: r.friendlyFire.hits, perHit: number(r.friendlyFire.perHit), damage: number(r.friendlyFire.damage),
  }));
  if (usesEnemyTarget(r)) {
    lines.push(
      [
        format('image.damage', { damage: number(r.damage), basis }),
        r.dps !== null && format('image.dps', { dps: number(r.dps), label: word(dpsLabel([b])) }),
        r.element && format('image.injury', { injury: number(r.injury), basis }),
        (r.injuryRate ?? 0) > 0 && format('image.injuryRate', { rate: number(r.injuryRate) }),
      ].filter(Boolean).join(' · '),
      Object.entries(r.components)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => format('image.component', { amount: number(v), type: word(say(`damageType.${k as DamageType}`)) }))
        .join('   ·   '),
    );
  }
  if (r.healing) {
    const { direct, cast, conditional, note } = r.healing;
    const { healingPerHeal, hps, totalHealing, directTargets, regenerationRate, elementalPerSecond } = healingMeasures(b, r.healing, allies);
    const recipients = format('image.recipients', { count: directTargets });
    if (direct) lines.push([
      format(direct.repeats ? 'image.heal.perSequence' : 'image.heal.perHeal', { amount: number(healingPerHeal) }),
      format('image.heal.every', { seconds: seconds(direct.interval) }),
      recipients,
    ].join(' · '));
    if (cast) {
      lines.push(format(r.healing.triggered ? 'image.heal.onTrigger' : 'image.heal.onCast', { amount: number(healingPerHeal) }) + ' · ' + recipients);
      if (cast.barrier) lines.push(format('image.heal.barrier', { amount: number(cast.barrier.amount) }) + ' · ' + seconds(cast.barrier.duration));
    }
    if (regenerationRate) lines.push(format('image.heal.regeneration', { amount: number(regenerationRate) }));
    if (elementalPerSecond !== null) lines.push(format('image.heal.elemental', { amount: number(elementalPerSecond) }));
    if (conditional) lines.push(word(conditional.label) + ' · ' + format('image.heal.perPop', { amount: number(conditional.amount) }));
    if (hps !== null) lines.push(format('image.heal.hps', { amount: number(hps) }));
    if (totalHealing !== null && (!cast || regenerationRate > 0)) lines.push(format('image.heal.perActivation', { amount: number(totalHealing) }));
    if (r.coverage !== 'partial' && note.length) lines.push(word(note));
  }
  if (r.splash) lines.push(format('image.splash', { amount: number(r.splash), basis }));
  if (r.periodic) lines.push(format('image.periodic', { amount: number(r.periodic) }));
  if (r.empowered)
    lines.push(format('image.empowered', {
      hits: r.empowered.hits, damage: number(r.empowered.damagePerHit), injury: number(r.empowered.injuryPerHit),
    }));
  if (r.summon)
    lines.push(format('image.summon', { ticks: r.summon.ticks, damage: number(r.summon.damage), injury: number(r.summon.injury) }));
  if (r.element) {
    const sources: ('build' | 'summon')[] = r.summon && !b.plotSummon ? ['build', 'summon'] : ['build'];
    for (const source of sources) {
      const time = firstBurst(b, target, source);
      const label = source === 'summon' || time.summon ? format('summon.bloodsWhisper') : word(elementText(r.element));
      if (time.count === null) {
        lines.push(format(time.limited ? 'image.burst.belowThreshold' : 'image.burst.none', { label }));
        continue;
      }
      const timing = [format('image.burst.toBurst', { count: format(`burst.count.${time.unit}`, { count: time.count }) })];
      if (time.seconds !== null) timing.push(format('image.burst.first', { seconds: seconds(time.seconds) }));
      if (time.recovery !== null) timing.push(format('image.burst.recovery', { seconds: seconds(time.recovery) }));
      if (time.repeat !== null) timing.push(format('image.burst.next', { seconds: seconds(time.repeat) }));
      else if (time.limited) timing.push(format('image.burst.once'));
      lines.push([label, ...timing].join(' · '));
    }
    const effect = fallout(r.element, target);
    if (effect) lines.push(format('image.fallout', { count: effect.count, amount: number(effect.perHit) }));
    if (r.element === 'Rampage') lines.push(format('image.rampage'));
  }
  for (const e of r.effects)
    lines.push(format('image.effect', {
      label: word(e.label), amount: number(e.amount), type: word(say(`damageType.${e.type}`)), condition: word(e.condition),
    }));
  if (!r.healing && r.coverage !== 'partial' && r.note.length) lines.push(word(r.note));
  return lines.filter(Boolean);
}

export async function renderComparisonImage({
  view,
  svg,
  metric,
  probe,
  target,
  targetName,
  targetNote,
  healingAllies,
  series,
  timeline,
  format,
}: ExportOptions) {
  const word = (saying: ModelSaying, separator?: string) => wordModel(format, saying, separator);
  const box = svg.viewBox.baseVal;
  const chartHeight = Math.round((inner * box.height) / box.width);
  const image = plotImage(svg, chartHeight);
  const css = getComputedStyle(svg);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const colors = {
    bg: token('--bg'),
    well: token('--well'),
    text: token('--text-bright'),
    dim: token('--text-dim'),
    line: token('--line'),
    teal: token('--teal'),
  };
  const body = token('--font-body') || 'sans-serif';
  const rows = series.map(({ build, value, colorToken, details, model, live }, index) => ({
    name: '#' + (index + 1) + ' ' + profile(build).name,
    value,
    color: token(colorToken),
    dashed: index % 2 === 1,
    label: [model, word([...buildLabel(build), calculate(build, target).source, ...(live ? [] : buildConditions(build))], ' · ')].join(' · '),
    details: view === 'detailed' ? details ?? breakdown(build, target, healingAllies ?? 1, format) : [],
  }));
  // Capture the actual selected pair, activation delay and event rows on click.
  const deployment =
    view === 'detailed' && timeline
      ? {
          title: timeline.getAttribute('aria-label') || format('image.timeline'),
          lines: Array.from(timeline.tBodies[0].rows, (row) => {
            const [time, event, atk, damage] = Array.from(row.cells, (cell) => cell.textContent);
            return [time, event, format('image.allyAtk', { atk: atk ?? '' }), damage !== '—' && format('image.hp', { amount: damage ?? '' })]
              .filter(Boolean)
              .join('   ·   ');
          }),
        }
      : null;
  await Promise.all([image.decode(), document.fonts.ready]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new SaidError<ImageFailure>('create', inEnglish(say('image.error.create')));
  function layout(draw: boolean) {
    const c = ctx!;
    let y = inset;
    function textLine(
      text: string,
      size: number,
      ink = colors.dim,
      weight = 400,
      x = inset,
      available = width - inset - x,
    ) {
      c.font = weight + ' ' + size + 'px ' + body;
      c.fillStyle = ink;
      c.textBaseline = 'top';
      let line = '';
      const emit = () => {
        if (draw) c.fillText(line, x, y, available);
        y += Math.ceil(size * 1.42);
      };
      for (const word of text.split(/\s+/)) {
        const next = line ? line + ' ' + word : word;
        if (line && c.measureText(next).width > available) {
          emit();
          line = word;
        } else line = next;
      }
      emit();
    }
    textLine(format('image.brand'), 16, colors.teal, 700);
    textLine(metric, 35, colors.text, 700);
    if (healingAllies !== undefined) {
      textLine(targetName, 19);
    } else {
      textLine(
        [
          targetName,
          format(`tier.${target.tier}`),
          format('image.def', { value: number(target.def) }),
          format('image.res', { value: number(target.res) }),
          format('image.injuryRes', { value: number(target.injuryRes) }),
          format('image.elementalRes', { value: number(target.elementalRes) }),
        ].join('   ·   '),
        19,
      );
      textLine(
        [
          format('image.probe', { probe }),
          format('image.threshold', { value: number(burstThreshold(target)) }),
          format('image.activeBurst', { element: word(elementText(target.burst)) }),
        ].join('    /    '),
        17,
      );
      if (targetNote) textLine(targetNote, 17);
    }
    y += 14;
    if (draw) {
      c.fillStyle = colors.well;
      c.fillRect(inset, y, inner, chartHeight);
      c.drawImage(image, inset, y, inner, chartHeight);
    }
    y += chartHeight + 18;
    for (const row of rows) {
      if (draw) {
        c.fillStyle = colors.line;
        c.fillRect(inset, y, inner, 1);
        c.strokeStyle = row.color;
        c.lineWidth = 4;
        c.setLineDash(row.dashed ? [7, 3] : []);
        c.beginPath();
        c.moveTo(inset, y + 28);
        c.lineTo(inset + 25, y + 28);
        c.stroke();
        c.setLineDash([]);
      }
      y += 13;
      c.font = '700 23px ' + body;
      const valueWidth = c.measureText(row.value).width;
      if (draw) {
        c.fillStyle = colors.text;
        c.textBaseline = 'top';
        c.fillText(row.value, width - inset - valueWidth, y);
      }
      textLine(row.name, 23, colors.text, 700, inset + 36, inner - 52 - valueWidth);
      textLine(row.label, 18, colors.dim, 500, inset + 36);
      if (row.details.length) y += 5;
      for (const line of row.details) textLine(line, 17, colors.text, 400, inset + 36);
      y += 12;
    }
    if (deployment) {
      y += 12;
      textLine(deployment.title, 21, colors.text, 700);
      for (const line of deployment.lines) textLine(line, 17);
    }
    if (view === 'detailed') {
      y += 10;
      textLine(
        format(healingAllies !== undefined ? 'image.footer.healing' : 'image.footer.damage'),
        16,
      );
    }
    return Math.ceil(y + inset / 2);
  }
  const height = layout(false);
  const scale = Math.min(1, 16000 / height, Math.sqrt(16000000 / (width * height)));
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);
  layout(true);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new SaidError<ImageFailure>('save', inEnglish(say('image.error.save'))))),
      'image/png',
    ),
  );
  return blob;
}

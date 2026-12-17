import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { THEME_COLOR } from '../../lib/nav/themeColor';

/*
 * The colour tokens make promises in their comments -- "4.5:1 as text on --panel-2",
 * "a soft control boundary" -- and two of them were false when measured: the light
 * --rarity-6/-5 were 3.83 and 4.38, and the button boundary everyone reused (--line)
 * was 1.31. A comment cannot fail a build. This reads the two theme blocks out of
 * styles/core/shared.css, resolves each token to a colour and checks the promises, so
 * a token edited to look nicer in one theme cannot quietly break legibility in it.
 *
 * WCAG 2.2: 1.4.3 (text, 4.5:1). The control boundary is a band rather than 1.4.11's
 * 3:1: at 3.5:1 every chip, input and card read as a hard outline (maintainer,
 * 2026-09-26: "too harsh"), so a control is told apart by its fill (--row-grad,
 * --panel-2, --well), its label and the teal hover and focus, and its border only has
 * to be seen (2:1 or more on every surface) without shouting (2.6:1 at most on the
 * panel). Large pressable surfaces -- a row card, a picked-from card -- take the quieter
 * --card-border, which sits between the passive --line and --control-border.
 */
const SHARED = path.join(process.cwd(), 'styles/core/shared.css');

type Rgba = { r: number; g: number; b: number; a: number };

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block not found in shared.css`);
  const open = css.indexOf('{', start);
  let depth = 1;
  let i = open + 1;
  while (depth > 0 && i < css.length) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') depth -= 1;
    i += 1;
  }
  return css.slice(open + 1, i - 1);
}

/** Every `--name: value;` in a block, and every name that is declared twice. */
function declarations(body: string): { tokens: Map<string, string>; duplicates: string[] } {
  const tokens = new Map<string, string>();
  const duplicates: string[] = [];
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    if (tokens.has(m[1])) duplicates.push(m[1]);
    tokens.set(m[1], m[2].trim());
  }
  return { tokens, duplicates };
}

function parse(value: string): Rgba {
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  const rgb = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgb) {
    const [r, g, b, a = 1] = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  }
  throw new Error(`not a colour this test can read: ${value}`);
}

function blend(top: Rgba, under: Rgba): Rgba {
  return { r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 };
}

function luminance(c: Rgba): number {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

/** Contrast of `fg` painted over the opaque surface `bg`. */
function contrast(fg: Rgba, bg: Rgba): number {
  const top = blend(fg, bg);
  const [a, b] = [luminance(top), luminance(bg)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The two stops of a linear-gradient token. */
function stops(value: string): Rgba[] {
  return [...value.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]+\)/gi)].map(m => parse(m[0]));
}

const css = fs.readFileSync(SHARED, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const dark = declarations(block(css, ':root'));
const lightOnly = declarations(block(css, ':root[data-theme="light"]'));
/** The light theme is the dark block with the light block laid over it. */
const themes = {
  dark: dark.tokens,
  light: new Map([...dark.tokens, ...lightOnly.tokens]),
};

function colour(theme: Map<string, string>, name: string): Rgba {
  const value = theme.get(name);
  assert.ok(value, `${name} is not defined`);
  return parse(value);
}

/** Every surface a control or a line of text sits on. */
function surfaces(theme: Map<string, string>): [string, Rgba][] {
  const out: [string, Rgba][] = ['--bg', '--panel', '--panel-2', '--well', '--panel-dim'].map(name => [name, colour(theme, name)]);
  for (const name of ['--row-grad', '--row-grad-hi', '--panel-grad']) {
    stops(theme.get(name) ?? '').forEach((stop, i) => out.push([`${name}[${i}]`, stop]));
  }
  return out;
}

/* The site is flat and matte (docs/development/ui-primitives.md, "Cards are flat and matte"):
   the surface tokens every panel, card and row paints are one colour each, and the Stronghold
   kit's bevel pair is one colour twice. They were top-to-bottom gradients, lit from above,
   until the owner read every card as a raised slab (2026-10-29). */
for (const [name, theme] of Object.entries({ dark: dark.tokens, light: new Map([...dark.tokens, ...lightOnly.tokens]) })) {
  test(`${name}: the surface tokens are one colour, not a gradient`, () => {
    for (const token of ['--panel-grad', '--row-grad', '--row-grad-hi', '--teal-fill', '--teal-fill-hi']) {
      const value = theme.get(token) ?? '';
      assert.ok(!/gradient\(/.test(value) && stops(value).length === 1, `${token} is ${value}: one colour`);
    }
    assert.equal(theme.get('--bevel-bottom')?.toLowerCase(), theme.get('--bevel-top')?.toLowerCase(), '--bevel-bottom is --bevel-top: no bevel');
  });
}

test('no token is declared twice within one theme block', () => {
  assert.deepEqual(dark.duplicates, [], 'dark :root');
  assert.deepEqual(lightOnly.duplicates, [], 'light :root[data-theme="light"]');
});

for (const [name, theme] of Object.entries(themes)) {
  test(`${name}: --control-border is seen on every surface a control sits on, and is not harsh`, () => {
    const border = colour(theme, '--control-border');
    for (const [surface, bg] of surfaces(theme)) {
      const ratio = contrast(border, bg);
      assert.ok(ratio >= 2, `--control-border on ${surface} is ${ratio.toFixed(2)}:1, under the 2:1 floor`);
    }
    const onPanel = contrast(border, colour(theme, '--panel'));
    assert.ok(onPanel >= 2.2 && onPanel <= 2.6, `--control-border on --panel is ${onPanel.toFixed(2)}:1; the band is 2.2-2.6:1 (softer reads as flat, harder as a hard outline)`);
  });

  test(`${name}: --card-border is quieter than --control-border and louder than --line`, () => {
    const panel = colour(theme, '--panel');
    const card = contrast(colour(theme, '--card-border'), panel);
    const control = contrast(colour(theme, '--control-border'), panel);
    const line = contrast(colour(theme, '--line'), panel);
    assert.ok(card < control - 0.3, `--card-border ${card.toFixed(2)}:1 is not clearly quieter than --control-border ${control.toFixed(2)}:1`);
    assert.ok(card > line + 0.15, `--card-border ${card.toFixed(2)}:1 is no louder than the passive --line ${line.toFixed(2)}:1`);
  });

  test(`${name}: --rarity-1..6 exist and read as text on --panel-2 and --panel`, () => {
    for (let n = 1; n <= 6; n += 1) {
      const fg = colour(theme, `--rarity-${n}`);
      for (const surface of ['--panel-2', '--panel', '--bg']) {
        const ratio = contrast(fg, colour(theme, surface));
        assert.ok(ratio >= 4.5, `--rarity-${n} on ${surface} is ${ratio.toFixed(2)}:1`);
      }
    }
  });

  test(`${name}: the category hues read as text on --panel`, () => {
    for (const hue of ['blue', 'yellow', 'orange', 'green', 'red', 'grey']) {
      const ratio = contrast(colour(theme, `--cat-${hue}`), colour(theme, '--panel'));
      assert.ok(ratio >= 4.5, `--cat-${hue} on --panel is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name}: the resting scrollbar thumb (--text-faint) is visible on every surface`, () => {
    const thumb = colour(theme, '--text-faint');
    for (const [surface, bg] of surfaces(theme)) {
      const ratio = contrast(thumb, bg);
      assert.ok(ratio >= 3, `--text-faint thumb on ${surface} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name}: the selected state (teal text on --teal-dim) clears 4.5:1`, () => {
    const teal = colour(theme, '--teal');
    const dim = colour(theme, '--teal-dim');
    for (const surface of ['--panel', '--panel-2', '--bg', '--well']) {
      const ground = blend(dim, colour(theme, surface));
      const ratio = contrast(teal, ground);
      assert.ok(ratio >= 4.5, `--teal on --teal-dim over ${surface} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name}: --teal-ink clears 4.5:1 on both --teal-fill stops`, () => {
    const ink = colour(theme, '--teal-ink');
    for (const token of ['--teal-fill', '--teal-fill-hi']) {
      stops(theme.get(token) ?? '').forEach((stop, i) => {
        const ratio = contrast(ink, stop);
        assert.ok(ratio >= 4.5, `--teal-ink on ${token}[${i}] is ${ratio.toFixed(2)}:1`);
      });
    }
  });
}

// The LIVE badge (.badge-live) and its "Starts in" twin (.badge-upcoming) are white ink on a
// solid fill over art, in both themes: --danger and --amber are tuned as text and read 3.11:1
// and 2.09:1 under white, so each has a -solid fill for this (arkpedia-theme.css).
for (const [name, theme] of Object.entries(themes)) {
  test(`${name}: white on the badge fills (--danger-solid, --amber-solid) clears 4.5:1`, () => {
    for (const fill of ['--danger-solid', '--amber-solid']) {
      const ratio = contrast({ r: 255, g: 255, b: 255, a: 1 }, colour(theme, fill));
      assert.ok(ratio >= 4.5, `white on ${fill} is ${ratio.toFixed(2)}:1`);
    }
  });
}

// The light retune (2026-12-16): --text-faint was 4.25:1 on --well, where the /recruitment
// slots, the /support intro and the /games chips set it, and --teal on --teal-dim was 4.37:1
// there. Both inks read as text on every surface they sit on, and --text-dim stays the
// stronger of the two. Light only: the dark --text-faint sits at the AA floor by design
// (its own note in shared.css) and reads 4.18:1 on the dark --row-grad-hi hover ground.
for (const [name, theme] of Object.entries({ light: themes.light })) {
  test(`${name}: --text-dim and --text-faint read as text on every surface`, () => {
    for (const ink of ['--text-dim', '--text-faint']) {
      for (const [surface, bg] of surfaces(theme)) {
        const ratio = contrast(colour(theme, ink), bg);
        assert.ok(ratio >= 4.5, `${ink} on ${surface} is ${ratio.toFixed(2)}:1`);
      }
    }
    for (const [surface, bg] of surfaces(theme)) {
      assert.ok(contrast(colour(theme, '--text-dim'), bg) >= contrast(colour(theme, '--text-faint'), bg), `--text-dim is weaker than --text-faint on ${surface}`);
    }
  });
}

test('the light theme\'s Arknights accent (.arknights-accent on Endfield) is the light --teal', () => {
  const accent = declarations(block(css, ':root[data-theme="light"] .arknights-accent'));
  assert.equal(accent.tokens.get('--teal')?.toLowerCase(), themes.light.get('--teal')?.toLowerCase());
});

test('rarity fills are one set for both themes (dark ink sits on them)', () => {
  for (let n = 1; n <= 6; n += 1) {
    assert.ok(dark.tokens.has(`--rarity-fill-${n}`), `--rarity-fill-${n} missing`);
    assert.ok(!lightOnly.tokens.has(`--rarity-fill-${n}`), `--rarity-fill-${n} must not be restated in the light block`);
  }
});

// r11: ink on a fixed dark scrim over art is one value for both themes, and reads on the
// lightest its scrim gets, over white art: --scrim-ink on a 72% black badge (the /enemies
// tiles' codes) and the stage HUD's 72% chips, --scrim-ink-dim on an 86% plate (the
// Terminal cards' tags), and --scrim-amber on the HUD's 82% DP plate (r11 verify). The stage
// cards' badges: --scrim-danger and --scrim-amber on 86% of --scrim-ground (2026-12-15).
test('scrim inks are one value for both themes and read on their scrims over white', () => {
  for (const [name, scrim] of [['--scrim-ink', { r: 0, g: 0, b: 0, a: 0.72 }], ['--scrim-ink', { r: 8, g: 12, b: 16, a: 0.72 }], ['--scrim-ink-dim', { r: 10, g: 14, b: 18, a: 0.86 }], ['--scrim-amber', { r: 11, g: 14, b: 19, a: 0.82 }], ['--scrim-amber', { r: 15, g: 21, b: 27, a: 0.86 }], ['--scrim-danger', { r: 15, g: 21, b: 27, a: 0.86 }]] as const) {
    assert.ok(dark.tokens.has(name), `${name} missing`);
    assert.ok(!lightOnly.tokens.has(name), `${name} must not be restated in the light block`);
    const ratio = contrast(colour(themes.dark, name), blend(scrim, { r: 255, g: 255, b: 255, a: 1 }));
    assert.ok(ratio >= 4.5, `${name} on its scrim over white is ${ratio.toFixed(2)}:1`);
  }
});

// 2026-10-06: the focused artwork view (components/skins/SkinZoomOverlay.tsx) is a near-black
// scrim in both themes, and its chips and Reset took the theme's inks on it: the light theme's
// --text-dim read 3.17:1 and its --teal 2.6:1. They take these scrim tokens now (skins.css):
// at rest --scrim-ink-dim, pressed and hovered --scrim-teal (pressed on its --scrim-teal-dim
// tint), on the view's own scrim, read from skins.css, over white and over black.
// tests/browser/artwork-zoom-contrast.spec.ts reads the rendered view.
test('the focused artwork view\'s control inks read on its scrim in both themes', () => {
  const skins = fs.readFileSync(path.join(process.cwd(), 'styles/skins/skins.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const scrimValue = skins.match(/\.skin-zoom-overlay \{[^}]*background: (rgba\([^)]+\))/)?.[1];
  assert.ok(scrimValue, '.skin-zoom-overlay has no rgba background in skins.css');
  const scrim = parse(scrimValue);
  for (const name of ['--scrim-teal', '--scrim-teal-dim', '--scrim-control-border']) {
    assert.ok(dark.tokens.has(name), `${name} missing`);
    assert.ok(!lightOnly.tokens.has(name), `${name} must not be restated in the light block`);
  }
  for (const art of [{ r: 255, g: 255, b: 255, a: 1 }, { r: 0, g: 0, b: 0, a: 1 }]) {
    const ground = blend(scrim, art);
    const pressed = blend(colour(themes.dark, '--scrim-teal-dim'), ground);
    for (const [what, ink, under] of [['at rest', '--scrim-ink-dim', ground], ['hovered', '--scrim-teal', ground], ['pressed', '--scrim-teal', pressed]] as const) {
      const ratio = contrast(colour(themes.dark, ink), under);
      assert.ok(ratio >= 4.5, `${what}: ${ink} on the view's scrim over ${art.r ? 'white' : 'black'} is ${ratio.toFixed(2)}:1`);
    }
    const ring = contrast(colour(themes.dark, '--scrim-teal'), ground);
    assert.ok(ring >= 3, `the focus ring (--scrim-teal) on the view's scrim is ${ring.toFixed(2)}:1`);
  }
  // The view's controls use them, and the theme's inks nowhere in its rules.
  const rules = [...skins.matchAll(/([^{}]*\.skin-zoom-overlay[^{}]*)\{([^}]*)\}/g)].filter(([, selector]) => /filter-chip|ghost|focus-visible/.test(selector));
  assert.ok(rules.length >= 4, 'the view\'s chip, Reset and focus rules are in skins.css');
  for (const [, selector, body] of rules) {
    assert.doesNotMatch(body, /var\(--(?:text|text-dim|text-faint|teal|teal-dim|control-border)\)/, `${selector.trim()} takes a theme ink on the scrim`);
  }
});

test('the theme-color meta matches --bg in each theme', () => {
  assert.equal(THEME_COLOR.dark.toLowerCase(), themes.dark.get('--bg')!.toLowerCase());
  assert.equal(THEME_COLOR.light.toLowerCase(), themes.light.get('--bg')!.toLowerCase());
});

test('the page frame tokens exist, and the nav, header and main all use them', () => {
  assert.equal(dark.tokens.get('--page-gutter'), '24px');
  assert.equal(dark.tokens.get('--frame-max'), '1320px');
  assert.ok(!lightOnly.tokens.has('--page-gutter') && !lightOnly.tokens.has('--frame-max'), 'the frame is not a theme property');
  const nav = fs.readFileSync(path.join(process.cwd(), 'styles/core/nav.css'), 'utf8');
  assert.match(nav, /\.site-nav-inner \{[^}]*max-width: var\(--frame-max\);[^}]*padding: 10px var\(--page-gutter\);/);
  assert.match(css, /\nmain \{[^}]*max-width: var\(--frame-max\);[^}]*padding: 24px var\(--page-gutter\);/);
  assert.match(css, /\.page-header \{[^}]*padding: 28px var\(--page-gutter\) 20px;[^}]*max-width: var\(--frame-max\);/);
});

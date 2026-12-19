import './css-modules';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PackButton, RewardClick, RewardDetailsProvider } from '../../components/events/RewardDetails';
import { RewardTile } from '../../components/events/RewardTile';

const tile = createElement(RewardTile, { name: 'Permit', label: 'Preview', iconPath: null, count: 1234 });

test('a reward without a matching ticket stays a static tile', () => {
  for (const view of [tile, createElement(RewardDetailsProvider, { tickets: {}, children: tile })]) {
    const html = renderToStaticMarkup(view);
    assert.match(html, /<span class="panel event-reward-total" title="Preview">/);
    assert.match(html, /<b>×1,234<\/b>/);
    assert.doesNotMatch(html, /event-ticket-trigger/);
  }
});

test('ticket tiles and cards expose a dialog trigger with the displayed name and optional description', () => {
  const card = createElement(RewardClick, { name: 'Permit', className: 'selector-card', describedBy: 'details', children: 'Read' });
  const html = renderToStaticMarkup(createElement(RewardDetailsProvider, {
    tickets: { Permit: { source: 'guide', operators: [], description: 'Pick one' } },
    ticketDisplay: new Map([['Permit', { name: 'Final name' }]]),
    children: createElement(Fragment, null, tile, card),
  }));
  assert.equal(html.match(/aria-label="Final name: selectable operators"/g)?.length, 2);
  assert.equal(html.match(/aria-haspopup="dialog"/g)?.length, 2);
  assert.match(html, /class="selector-card btn-bare event-ticket-trigger"[^>]+aria-describedby="details"/);
});

test('single packs and grouped packs keep their dialog button and framing', () => {
  for (const framed of [true, false]) {
    const html = renderToStaticMarkup(createElement(PackButton, { pack: { name: 'Bonus', contents: [] }, source: 'guide', framed, children: 'Bonus' }));
    assert.match(html, /<button type="button"[^>]+ aria-haspopup="dialog">Bonus<\/button>/);
    assert.equal(html.includes(' panel '), framed);
  }
});

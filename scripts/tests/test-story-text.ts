import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNativeStory } from '../../lib/story/nativeStory';
import { storyChoicePath } from '../../lib/story/storyChoices';
import { storyTextFrame } from '../../lib/story/storyText';

test('sticker log settings are per part and retain all text in the accessible transcript', () => {
  const lines = parseNativeStory([
    '[Sticker(id="a", text="First", hideLog=true, width=700)]',
    '[Sticker(id="a", multi=true, text="Second", hidelog = false)]',
    '[Sticker(id="a", multi=true, text="Third", hidelog = unknown)]',
    '[Sticker(id="a", multi=true, text="Fourth")]',
  ].join('\n'));
  assert.deepEqual(lines.map(l => l.text), ['First', 'Second', 'Third', 'Fourth']);
  const card = storyTextFrame(lines, 3).cards[0];
  assert.deepEqual(card.parts.map(p => p.hideLog), [true, false, undefined, undefined]);
  assert.deepEqual(card.parts.map(p => p.index), [0,1,2,3]);
});

test('named sticker layers continue on the same ID, inherit positioning and clear independently', () => {
  const lines = parseNativeStory([
    '[Sticker(id="st1", text="First", x=180,y=170, alignment="left", size=26, delay=.04, width=700, multi=true)]',
    '[Sticker(id="st2", text="Second", x=220,y=440, alignment="right", size=24, width=750)]',
    '[Sticker(id="st1", multi = true, text="\\n\\n<i>Third</i>")]',
    '[Sticker(id="st2",duration=1.3)]',
    '[name="A"]Only the first layer remains.',
    '[stickerclear]',
    '[name="B"]Both cleared.',
  ].join('\n'));
  assert.equal(lines.length, 5);
  assert.deepEqual(lines.slice(0, 3).map(line => line.text), ['First', 'Second', 'Third']);
  const earlier = storyTextFrame(lines, 2);
  assert.equal(earlier.cards.length, 2);
  assert.equal(earlier.cards[1].alignment, 'right');
  const next = storyTextFrame(lines, 3);
  assert.equal(next.cards.length, 1);
  const card = next.cards[0];
  assert.deepEqual([card.id, card.x, card.y, card.size, card.width, card.alignment], ['st1', 180, 170, 26, 700, 'left']);
  assert.deepEqual(card.parts.map(part => part.index), [0, 2]);
  assert.equal(card.parts[1].delay, .04);
  assert.equal(card.parts[1].breaks, 2);
  assert.deepEqual(card.parts[1].ink, [{ start:0, end:5, italic:true }]);
  assert.equal(next.leaving[0].duration, 1.3);
  assert.equal(next.leaving[0].card.id, 'st2');
  assert.equal(storyTextFrame(lines, 4).cards.length, 0);
  assert.deepEqual(storyTextFrame(lines, 2), earlier);
});

test('subtitles replace by default, honor bounded alignment, size and emphasis, and retain transcript text', () => {
  const lines = parseNativeStory([
    '[Subtitle(text="<i>Dr. {@nickname}</i> arrives.", x=100, y=620, alignment="left", size=24, width=700)]',
    '[Subtitle(text="<color=#d70000>Test</color>", x=500, y=100, alignment="right", size=28, width=500)]',
    '[subtitle]',
    '[name="A"]Hello <b><i>again</i></b>.',
    '[Sticker(text="<color=red;background:url(bad)>Unsafe</color>", x=99999, y=-9999, size=500, width=7500, alignment="url(test)")]',
  ].join('\n'));
  assert.equal(lines[0].text, 'Doctor arrives.');
  assert.deepEqual(storyTextFrame(lines, 0).cards[0].parts[0].ink, [{ start:0, end:6, italic:true }]);
  const next = storyTextFrame(lines, 1).cards[0];
  assert.deepEqual([next.x, next.y, next.width, next.size, next.alignment], [500, 100, 500, 28, 'right']);
  assert.equal(next.parts.length, 1);
  assert.equal(next.parts[0].ink?.[0].color, '#d70000');
  const spoken = storyTextFrame(lines, 2);
  assert.equal(spoken.cards.length, 0);
  assert.deepEqual(spoken.speech[0].ink, [{ start:6, end:11, bold:true, italic:true }]);
  const safe = storyTextFrame(lines, 3).cards[0];
  assert.deepEqual([safe.x, safe.y, safe.width, safe.size, safe.alignment], [300, 370, 700, 24, 'center']);
  assert.equal(safe.parts[0].ink, undefined);
});

test('location and spell labels keep paired text, timing, position and cleanup on one original turn', () => {
  const lines = parseNativeStory([
    '[delay(time=1.5)]',
    '[animtext(id = "at1", style="avg_both", pos = "-400,-180")]<p=1>Place</> <p=2>Time</>',
    '[delay(time=3)]',
    '[animtextclean]',
    '[spellsticker(id="spell1", style="sami", x=-130, y=0, xScale=1.3)]<p=1>One</><p=2>Un</>',
    '[spellstickerclear(block=false)]',
    '[name="A"]Here.',
    '[name="B"]There.',
  ].join('\n'));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].caption, 'Place\nTime\nOne\nUn');
  const [stamp, spell] = storyTextFrame(lines, 0).stamps;
  assert.deepEqual([stamp.at, stamp.until, stamp.x, stamp.y, stamp.labels], [1.5, 4.5, -400, -180, ['Place', 'Time']]);
  assert.deepEqual([spell.style, spell.scale, spell.x, spell.labels, spell.until], ['sami', 1.3, -130, ['One', 'Un'], 4.5]);
  assert.deepEqual(storyTextFrame(lines, 1).stamps, []);
});

test('multiline speech ends at explicit end, speaker changes and ordinary dialogue', () => {
  const lines = parseNativeStory([
    '[multiline(name="A")]One', '[multiline(name="A",end=true)]Two',
    '[multiline(name="A")]Three', '[multiline(name="B",delay=.2)]Four', '[name="B"]Five',
  ].join('\n'));
  assert.deepEqual(lines.map((_, i) => storyTextFrame(lines, i).speech.map(p => p.index)), [[0], [0, 1], [2], [3], [4]]);
  assert.equal(storyTextFrame(lines, 3).speech[0].delay, .2);
});

test('only the chosen branch can change the visible stickers', () => {
  const lines = parseNativeStory([
    '[Decision(options="A;B", values="1;2")]', '[Predicate(references="1")]',
    '[Sticker(id="st1", text="A", width=700)]', '[Predicate(references="2")]',
    '[Sticker(id="st2", text="B", width=700)]', '[Predicate]', '[name="C"]Both paths.',
  ].join('\n'));
  for (const [answer, id] of ['st1', 'st2'].entries()) {
    const path = storyChoicePath(lines, { 0:answer });
    assert.deepEqual(path.indices, [0, answer ? 4 : 2, 5]);
    assert.deepEqual(storyTextFrame(path.lines, 2).cards.map(c => c.id), [id]);
  }
});

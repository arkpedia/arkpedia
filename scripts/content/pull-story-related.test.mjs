import assert from 'node:assert/strict';
import test from 'node:test';
import { eventRoutes, furnitureProjection, operatorRoutes } from './pull-story-related.mjs';
import { chapterReferences } from './project-story-references.mjs';

test('event panels need one unambiguous original page and an actual video or medal', () => {
  const story = { id: 'act22side', title: 'Example', category: 'side' };
  const name = '[Event] Example';
  const page = { name, activityId: story.id };
  const other = { name: '[Rerun] Example Rerun', activityId: story.id };
  const promo = { title: 'Trailer', videoId: 'trailer', kind: 'trailer' };
  const music = { ...promo, kind: 'music' };
  const data = { sets: [], medals: [{ id: 'medal_activity_22side_01' }] };
  const compare = (calendar, videos, catalogue, chapters = [story]) =>
    chapterReferences(chapters, calendar, { [name]: { activity: 'stale' } }, { [name]: videos }, catalogue);
  assert.deepEqual(compare([page, other], [promo], data), { act22side: { name, pvs: true, medals: true } });
  assert.deepEqual(compare([page], [music], data), { act22side: { name, pvs: false, medals: true } });
  assert.deepEqual(compare([page], [music, { ...promo, region: 'CN' }]), {});
  assert.deepEqual(compare([page], [{ ...promo, region: 'CN' }]), { act22side: { name, pvs: true, medals: false } });
  assert.deepEqual(compare([page, { ...page, name: 'Unrelated' }], [promo], data), {});
  assert.deepEqual(compare([{ name }], [promo], data), {});
  assert.deepEqual(compare([other], [promo], data), {});
  assert.deepEqual(compare([page], [promo], data, [{ ...story, category: 'module' }]), {});
});

test('only confirmed operator identities with a real files section are linked', () => {
  const op = { internalName: 'guard', name: 'Amiya (Guard)', files: ['Notes'] };
  const chars = { guard: { name: op.name, modules: { uniequip_002: 0 } } };
  const owners = { story_a: 'guard', uniequip_002: 'guard', uniequip_003: 'guard', story_b: 'caster' };
  assert.deepEqual(operatorRoutes(owners, [op], chars), { story_a: op.name, uniequip_002: op.name });
  assert.deepEqual(operatorRoutes(owners, [op, { name: 'Caster', aliases: [op.name] }], chars), {});
  assert.deepEqual(operatorRoutes(owners, [{ ...op, files: [] }], chars), {});
  assert.deepEqual(operatorRoutes(owners, [op], { guard: { name: 'Amiya' } }), {});
  assert.deepEqual(operatorRoutes(owners, [op, { ...op, name: 'Other' }], chars), {});
});

test('an event needs a real page, the same exact set of pieces and an unambiguous title', () => {
  const themeId = 'furni_set_1';
  const source = { pieces: [['a', themeId], ['b', themeId]], events: { one: 'Who Is Real' } };
  const original = '[Side Story – Festival] Who is Real';
  const rerun = '[Rerun] Who is Real Rerun';
  const other = '[Another type] Who Is Real';
  const event = (...ids) => ({ groups: [{ kind: 'furniture-set', themeId, pieces: ids.map(id => ({ id })) }] });
  const names = new Set([original, rerun, other]);
  const rewards = { [original]: event('b', 'a'), [rerun]: event('a', 'b') };
  assert.deepEqual(eventRoutes(source, names, rewards), {
    events: { one: original }, themes: { [themeId]: [original, rerun] },
  });
  assert.deepEqual(eventRoutes(source, new Set(), rewards), { themes: {}, events: {} });
  assert.deepEqual(eventRoutes(source, names, { ...rewards, [other]: event('a', 'b') }).events, {});
  for (const invalid of [event('a'), event('b', 'b'), event('a', 'c')]) {
    assert.deepEqual(eventRoutes(source, names, { ...rewards, [original]: invalid }), {
      themes: { [themeId]: [rerun] }, events: {},
    });
  }
});

test('furniture projection rejects duplicate keys, detached pieces and language drift', () => {
  const data = {
    themes: [['furni_set_1', 'A', 'First']],
    pieces: [['a', 'furni_set_1', 'A1', 'Themed'], ['b', '', 'B', 'Independent']],
    languages: { jp: [['あ', 'い'], null, ['え', 'お']] },
  };
  const { groups } = JSON.parse(furnitureProjection(data, 'jp'));
  assert.deepEqual(groups[0].items, [['A1', 'Themed', 1]]);
  assert.deepEqual(groups[1], { id: '', title: null, items: [['え', 'お']] });
  assert.throws(() => furnitureProjection({ ...data, pieces: [...data.pieces, data.pieces[0]] }, 'en'), /Invalid/);
  assert.throws(() => furnitureProjection({ ...data, themes: [] }, 'en'), /Invalid/);
  assert.throws(() => furnitureProjection({ ...data, languages: { jp: [null] } }, 'jp'), /Invalid/);
});

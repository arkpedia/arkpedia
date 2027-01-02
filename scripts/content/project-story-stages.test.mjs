import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { storyModeChapters, storyStageLinks } from './project-story-stages.mjs';

const chapter = { id:'main_17', category:'main' };
const event = { id:'act34side', category:'side' };
const story = { id:'act4mainss_zone1', kind:'story', name:'Critical Phase Transition' };
const chapter10 = { id:'main_10', kind:'story', name:'Shatterpoint' };
const activity = { id:'act34sre', kind:'event', name:'Path of Life' };
const contents = { [story.id]:story, [activity.id]:activity, [chapter10.id]:chapter10 };
const entries = [chapter,event,{ id:'main_16', category:'main' },{ id:'main_10', category:'main' }];
const stage = (id, code, slug, content, number, stageType = 'main') => ({ id, slug, code, name:'Same Name',
  stage_type:stageType, chapter:number, content, zone:{ id:content.id }, order:1, geometryKey:slug, battle:{} });
const base = stage('main_17-17','17-18','17-18',story,17);
const hard = stage('hard_17-01','H17-1','h17-1',story,null,'sub');
const ex = stage('act34side_ex08','BP-EX-8','bp-ex-8',activity,null,'activity');
const project = (rows, get = slug => rows.find(row => row.slug === slug), ready = () => true) =>
  storyStageLinks(rows.map(row => ({ ...row, stageType:row.stage_type, contentId:row.content.id })),
    contents, entries, {}, get, ready);

test('mode pages require an identified chapter, a matching Terminal and an independently playable stage', () => {
  const chapter = { id:'sandbox_1', title:'Tales Within the Sand', category:'sandbox' };
  const content = { id:chapter.id, name:chapter.title, kind:'reclamation' };
  const row = { contentId:chapter.id, contentName:chapter.title, stageType:content.kind, name:'Shrubbery Galore',
    code:'RA-NO', slug:'ra-no_level_obt_sandbox_sandbox_1_level_sandbox1_01' };
  const project = (rows, owner = chapter, info = content) => storyModeChapters(rows, { [info.id]:info }, [owner]);
  assert.deepEqual(project([row]), ['sandbox_1']);
  assert.deepEqual(project([]), []);
  assert.deepEqual(project([row], { ...chapter, category:'side' }), []);
  assert.deepEqual(project([row], chapter, { ...content, name:'Relaunch Anchor' }), []);
  assert.deepEqual(project([row], chapter, { ...content, kind:'event' }), []);
  for (const fields of [{ slug:'../' }, { code:null }, { variantOf:'other' }, { stageType:'activity' },
    { contentId:'sandbox_2' }, { contentName:'Other' }]) assert.deepEqual(project([{ ...row, ...fields }]), []);
});

test('only indexed battle records with exact identities, available geometry and unambiguous ownership create routes', () => {
  assert.deepEqual(project([base,hard,ex]), {
    main_17:[['17-18','17-18'],['H17-1','h17-1']], act34side:[['BP-EX-8','bp-ex-8']],
  });
  assert.deepEqual(project([hard]), {});
  assert.deepEqual(project([base,{ ...hard, chapter:16 }]), {});
  assert.deepEqual(project([base], () => ({ ...base, name:'Other Name' })), {});
  assert.deepEqual(project([base], () => undefined), {});
  assert.deepEqual(project([base], undefined, () => false), {});
  assert.deepEqual(project([{ ...base, battle:null }, { ...hard, variant:{} }]), {});
  assert.deepEqual(project([{ ...base, slug:'../url' }], () => assert.fail('Invalid path')), {});
  assert.deepEqual(project([base,{ ...hard, id:'hard_16-01' }]), { main_17:[['17-18','17-18']] });
  assert.deepEqual(project([base,{ ...hard, id:'other' }]), { main_17:[['17-18','17-18']] });
  assert.deepEqual(project([{ ...ex, id:'foreign_ex08' }]), {});
});

test('standalone adverse operations must be unique, independent and agree with their chapter and hard ID', () => {
  const variant = { kind:'adverse_environment', of_stage_id:null, of_stage_code:null, shares_parent_level_file:false };
  const adverse = { ...stage('hard_10-01','H10-1','h10-1_adverse_environment',chapter10,10,'sub'), variant };
  const normal = { ...adverse, slug:'h10-1', variant:null };
  assert.deepEqual(project([adverse]), { main_10:[['H10-1','h10-1_adverse_environment']] });
  assert.deepEqual(project([normal,adverse]), { main_10:[['H10-1','h10-1']] });
  assert.deepEqual(project([adverse,adverse]), {});
  for (const changes of [{ id:'hard_10-02' }, { chapter:11 }, { zone:{ id:'main_11' } },
    { variant:{ ...variant, of_stage_id:'main_10-01' } }, { variant:{ ...variant, of_stage_code:'10-1' } },
    { variant:{ ...variant, kind:'challenge_mode' } }, { variant:{ ...variant, shares_parent_level_file:true } }]) {
    assert.deepEqual(project([{ ...adverse, ...changes }]), {});
  }
  assert.deepEqual(project([adverse], () => ({ ...adverse, variant:null })), {});
  assert.deepEqual(project([normal], () => ({ ...normal, variant })), {});
});

const ready = ['public/stages-index.json','data/community-stage-catalogue.json',
  '.cache/story-supplement/stage-links.json'].every(file => fs.existsSync(file));
test('all generated links match both stage indexes and each stage detail, including repeated codes', { skip:!ready }, () => {
  const read = file => JSON.parse(fs.readFileSync(file + '.json', 'utf8'));
  const links = read('.cache/story-supplement/stage-links');
  const summaries = new Map(read('public/stages-index').map(row => [row.slug, row]));
  const community = new Map(read('data/community-stage-catalogue').map(row => [row.slug, row]));
  const ids = new Set(), slugs = new Set();
  for (const pairs of Object.values(links)) for (const [code, slug, disambiguation] of pairs) {
    const row = summaries.get(slug);
    assert.equal(row?.code, code);
    const detail = read('data/stages/' + slug);
    if (row.variant) {
      assert.equal(row.variant.kind, 'adverse_environment');
      assert.deepEqual(row.variant, detail.variant);
      assert.equal(row.variant.of_stage_id, null);
      assert.equal(row.variant.of_stage_code, null);
      assert.equal(row.variant.shares_parent_level_file, false);
      assert.equal([...summaries.values()].filter(item => item.contentId === row.contentId && item.code === code).length, 1);
      assert.match(detail.id, /^hard_\d+-\d+$/);
    }
    const route = community.get(slug);
    assert.deepEqual([route?.code,route?.id,route?.name], [code,detail.id,detail.name]);
    assert.ok(detail.battle && fs.existsSync('data/stage-geometry/' + detail.geometryKey + '.json'));
    assert.ok(!ids.has(detail.id) && !slugs.has(slug));
    ids.add(detail.id);
    slugs.add(slug);
    if (pairs.filter(v => v[0] === code).length > 1) assert.equal(disambiguation, detail.name);
  }
  assert.ok(slugs.size > 0);
  for (const { code, slug } of summaries.values()) {
    if (/^H1[0-4]-\d+$/.test(code) && slug.endsWith('_adverse_environment')) assert.ok(slugs.has(slug), slug);
  }
  for (const slug of ['h17-1','h17-2','h17-3','h17-4','bp-9',...Array.from({ length:8 }, (_, i) => 'bp-ex-' + (i + 1))]) {
    if (summaries.has(slug)) assert.ok(slugs.has(slug), slug);
  }
});

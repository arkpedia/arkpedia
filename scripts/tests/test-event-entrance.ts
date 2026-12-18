import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { curveValue, eulerQuaternion } from '../../lib/events/gameUiPlayer';
import { eventEntrance, eventEntranceDefinition, entranceForUrl, resolveEntrance } from '../../lib/events/eventEntrance';
import { serverInstant } from '../../lib/time/servers.mjs';
import { entranceCues, playEntranceSound, stopEntranceSound, type EntranceScene } from '../../lib/events/entranceSound';

test('native curves preserve endpoints, Hermite slopes, weights and stepped keys', () => {
  assert.equal(curveValue([[0, 0, 0, 0, 0, 1/3, 1/3], [1, 1, 0, 0, 0, 1/3, 1/3]], .25), .15625);
  const weighted: Parameters<typeof curveValue>[0] = [[0, 0, 0, 0, 2, 1/3, .1], [1, 1, 0, 0, 1, .6, 1/3]];
  assert.ok(Math.abs(curveValue(weighted, .3125) - .5) < .000001);
  assert.equal(curveValue(weighted, -5), 0); assert.equal(curveValue(weighted, 5), 1);
  assert.equal(curveValue([[0, 4, null, null, 0, 1/3, 1/3], [1, 9, 0, 0, 0, 1/3, 1/3]], .999), 4);
});
test('native Euler animation uses Unity ZXY rotation order', () => {
  const close = (actual: number[], expected: number[]) => actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-10));
  close(eulerQuaternion([0, 0, 90]), [0, 0, Math.SQRT1_2, Math.SQRT1_2]);
  close(eulerQuaternion([90, 90, 0]), [.5, .5, -.5, .5]);
  close(eulerQuaternion([90, 90, 90]), [Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
});
test('reviewed entrance matches separate original/rerun and regional assets', () => {
  assert.equal(eventEntrance("[Side Story] The Masses' Travels", 'en')?.id, 'act42side');
  assert.equal(eventEntrance("[Rerun] The Masses' Travels Rerun", 'en')?.id, 'act42sre');
  assert.equal(eventEntrance("[Rerun] The Masses' Travels Rerun", 'jp')?.id, 'act42sre');
  assert.equal(eventEntrance("[Rerun] The Masses' Travels Rerun", 'kr')?.id, 'act42sre');
  assert.equal(eventEntrance("[Rerun] The Masses' Travels Rerun", 'cn'), null);
  assert.equal(eventEntrance('[Side Story] Another Event', 'en'), null);
  const path = '/events/' + encodeURIComponent("[Side Story] The Masses' Travels");
  assert.equal(entranceForUrl(path, 'https://arkpedia.net', 'en')?.id, 'act42side');
  assert.equal(entranceForUrl('https://example.com' + path, 'https://arkpedia.net', 'en'), null);
  assert.equal(entranceForUrl('/events/%xx', 'https://arkpedia.net', 'en'), null);
  assert.equal(entranceForUrl('/schedule', 'https://arkpedia.net', 'en'), null);
});

test('upcoming events use reviewed CN packs without confusing original and rerun versions', () => {
  for (const server of ['en', 'jp', 'kr']) {
    const thunder = eventEntrance('[Side Story – Crossover] Thunder in the Azure Dream', server);
    assert.equal(thunder?.id, 'act50side');
    assert.match(thunder!.folder, /players\/cn\/act50side\//);
    assert.equal(eventEntrance('[Rerun] A Flurry to the Flame Rerun', server)?.id, 'act24sre');
    assert.equal(eventEntrance('[Rerun] Act or Die Rerun', server)?.id, 'act43sre');
    assert.equal(eventEntrance('[Side Story] Ato', server)?.id, 'act44side');
    assert.equal(eventEntrance('[Rerun] Ato Rerun', server)?.id, 'act44sre');
  }
  assert.equal(eventEntrance('[Side Story] A Flurry to the Flame', 'en'), null);
  assert.equal(eventEntrance('Positional Football Championship', 'en'), null);
});

test('four archive routes select the exact reviewed original and rerun folders', () => {
  const cases = [
    ['[Event] Retracing Our Steps Rerun', 'act46sre', 'cn/act46sre/25076536690d'],
    ['[Side Story] People, A People', 'act51side', 'en/act51side/6fb9679707d2'],
    ['[Side Story] Medjehtiqedti Bound', 'act48side', 'en/act48side/2f1e75b69d3c'],
    ['[Side Story] Act or Die', 'act43side', 'en/act43side/a23d4f221875'],
  ];
  const origin = 'https://arkpedia.net';
  for (const [name, id, folder] of cases) {
    const path = '/events/' + encodeURIComponent(name);
    for (const server of ['en', 'jp', 'kr']) {
      const entrance = entranceForUrl(path, origin, server);
      assert.equal(entrance?.id, id, name);
      assert.equal(entrance?.folder, `event-transitions/players/${folder}`, name);
    }
    assert.equal(entranceForUrl(path, origin, 'cn'), null, name);
  }
  assert.equal(eventEntrance('[Side Story – Celebration] Retracing Our Steps', 'en')?.id, 'act46side');
  assert.equal(eventEntrance('[Rerun] Act or Die Rerun', 'en')?.id, 'act43sre');
  assert.equal(eventEntrance('[Rerun] People, A People Rerun', 'en'), null);
  assert.equal(eventEntrance('[Rerun] Medjehtiqedti Bound Rerun', 'en'), null);
});

test('nine retrospective routes select their exact original and rerun packs', () => {
  const cases = [
    ['[Story Collection] Fantasy in the Mirage', 'en/act19mini/f470c24f1ea6'],
    ['[Story Collection] Crossing', 'en/act20mini/17edffab492e'],
    ['[Rerun] Come Catastrophes or Wakes of Vultures Rerun', 'cn/act28sre/ddf89c5e0fe0'],
    ['[Side Story] The Rides to Lake Silberneherze', 'cn/act30side/71be48dc4eea'],
    ['[Rerun] The Rides to Lake Silberneherze Rerun', 'cn/act30sre/5b3ed699f027'],
    ['[Side Story – Festival] Here A People Sows', 'cn/act31side/58b8f590831d'],
    ['[Intermezzo] Babel', 'cn/act33side/bd1241191e6e'],
    ['[Rerun] Babel Rerun', 'en/act33sre/167ffcd04f3d'],
    ['[Side Story – Festival] Such is the Joy of Our Reunion', 'en/act40side/e8ca4689643d'],
  ];
  const origin = 'https://arkpedia.net';
  for (const [name, folder] of cases) {
    const path = '/events/' + encodeURIComponent(name);
    for (const server of ['en', 'jp', 'kr']) {
      const entrance = entranceForUrl(path, origin, server);
      assert.equal(entrance?.id, folder.split('/')[1], name);
      assert.equal(entrance?.folder, `event-transitions/players/${folder}`, name);
    }
    assert.equal(entranceForUrl(path, origin, 'cn'), null, name);
  }
  assert.equal(eventEntrance('[Side Story] Come Catastrophes or Wakes of Vultures', 'en'), null);
  assert.equal(eventEntrance('[Rerun] Here A People Sows Rerun', 'en')?.id, 'act31sre');
  assert.equal(eventEntrance('[Rerun] Such is the Joy of Our Reunion Rerun', 'en')?.id, 'act40sre');
});

test('Path of Life and What the Firelight Casts select only reviewed versions', () => {
  const cases = [
    ['[Rerun] What the Firelight Casts Rerun', 'cn/act22sre/d5c3107eb77b'],
    ['[Side Story] Path of Life', 'cn/act34side/ec122068111b'],
    ['[Rerun] Path of Life Rerun', 'en/act34sre/39c44448daab'],
  ];
  const origin = 'https://arkpedia.net';
  for (const [name, folder] of cases) {
    const path = '/events/' + encodeURIComponent(name);
    for (const server of ['en', 'jp', 'kr']) {
      const entrance = entranceForUrl(path, origin, server);
      assert.equal(entrance?.id, folder.split('/')[1], name);
      assert.equal(entrance?.folder, `event-transitions/players/${folder}`, name);
    }
    assert.equal(entranceForUrl(path, origin, 'cn'), null, name);
  }
  assert.equal(eventEntrance('[Side Story] What the Firelight Casts', 'en'), null);
});

test('seven archive routes select the correct original and rerun versions', () => {
  const cases = [
    ['[Rerun] Operation Originium Dust Rerun', 'cn/act1r6sre/94fece85b8ae'],
    ['[Story Collection] To the Grinning Valley', 'cn/act16mini/3f0fde18f2b2'],
    ['[Rerun] Il Siracusano Rerun', 'cn/act21sre/f94cfec540d1'],
    ['[Rerun] Where Vernal Winds Will Never Blow Rerun', 'cn/act23sre/d1fce17c7b51'],
    ['[Rerun] Hortus de Escapismo Rerun', 'cn/act26sre/e919af1658ed'],
    ['[Intermezzo] Ending a Grand Overture', 'cn/act37side/cee7049f9ebb'],
    ['[Rerun] Ending a Grand Overture Rerun', 'en/act37sre/a30888486b5e'],
  ];
  const origin = 'https://arkpedia.net';
  for (const [name, folder] of cases) {
    const path = '/events/' + encodeURIComponent(name);
    for (const server of ['en', 'jp', 'kr']) {
      const entrance = entranceForUrl(path, origin, server);
      assert.equal(entrance?.id, folder.split('/')[1], name);
      assert.equal(entrance?.folder, `event-transitions/players/${folder}`, name);
    }
    assert.equal(entranceForUrl(path, origin, 'cn'), null, name);
  }
  for (const name of ['Operation Originium Dust', 'Il Siracusano', 'Where Vernal Winds Will Never Blow', 'Hortus de Escapismo']) {
    assert.equal(eventEntrance(`[Side Story] ${name}`, 'en'), null, name);
  }
});

test('Adventure and Absolved select their reviewed archive entrances', () => {
  const cases = [
    ['[Celebration] Absolved Will Be the Seekers', 'cn/act1mainss/bfefa9abcbc7'],
    ['[Side Story – Carnival] Adventure That Cannot Wait for the Sun', 'cn/act35side/6a7f4f5170c6'],
    ['[Rerun] Adventure That Cannot Wait for the Sun Rerun', 'en/act35sre/6a31de2e1c15'],
  ];
  const origin = 'https://arkpedia.net';
  for (const [name, folder] of cases) {
    const path = '/events/' + encodeURIComponent(name);
    for (const server of ['en', 'jp', 'kr']) {
      const entrance = entranceForUrl(path, origin, server);
      assert.equal(entrance?.id, folder.split('/')[1], name);
      assert.equal(entrance?.folder, `event-transitions/players/${folder}`, name);
    }
    assert.equal(entranceForUrl(path, origin, 'cn'), null, name);
  }
  assert.equal(eventEntrance('[Rerun] Absolved Will Be the Seekers Rerun', 'en'), null);
});

test('recovered menus match the calendar titles and Vremya translations', () => {
  for (const server of ['en', 'jp', 'kr']) {
    assert.equal(eventEntrance('[Story Collection] Bolívar Diagnosed', server)?.id, 'act21mini');
    assert.equal(eventEntrance('[Side Story ‐ Crossover] Sur le lac lune vivante', server)?.id, 'act54side');
    for (const name of ['Время, в Путь!', "Vremya, v Put'!", 'Vremya, v Put’!', '时间啊，向前！']) {
      assert.equal(eventEntrance(`[Side Story – Celebration] ${name}`, server)?.id, 'act55side');
    }
  }
  assert.equal(eventEntrance('[Rerun] Vremya, v Put\'! Rerun', 'en'), null);
});

test('Stars Don’t Sleep matches the original event and the reviewed CN player only', () => {
  const title = '[Side Story] 星星不愿入睡';
  const path = '/events/' + encodeURIComponent(title);
  const origin = 'https://arkpedia.net';
  for (const server of ['en', 'jp', 'kr']) {
    const entrance = eventEntrance(title, server);
    assert.equal(entrance?.id, 'act56side');
    assert.equal(entrance?.folder, 'event-transitions/players/cn/act56side/9f98d444f55c');
    assert.equal(eventEntrance("[Side Story] Stars Don't Sleep", server), entrance);
    assert.equal(entranceForUrl(path, origin, server), entrance);
    assert.equal(eventEntrance('[Rerun] 星星不愿入睡 Rerun', server), null);
  }
  assert.equal(eventEntrance(title, 'cn'), null);
});

test('latest archive routes keep original and rerun packs separate', () => {
  const cases = [
    ['[Side Story – Celebration] Zwillingstürme im Herbst', 'cn/act29side/7b0306c2ebb3'],
    ['[Rerun] Zwillingstürme im Herbst Rerun', 'cn/act29sre/92480fb06a9d'],
    ['[Story Collection] See You Soon', 'cn/act18mini/f295dcb242db'],
    ['[Side Story] Exodus from the Pale Sea', 'cn/act39side/585249d333db'],
    ['[Rerun] Exodus from the Pale Sea Rerun', 'en/act39sre/0f3ad433ab2c'],
    ['Dissociative Recombination', 'en/act2mainss/9b246f9a171f'],
    ['[Rerun] Lone Trail Rerun', 'cn/act25sre/6898bb67cef1'],
    ['[Side Story – Crossover] Operation Lucent Arrowhead', 'cn/act32side/a136386cf525'],
  ];
  for (const [name, folder] of cases) {
    for (const server of ['en', 'jp', 'kr']) {
      assert.equal(eventEntrance(name, server)?.folder, `event-transitions/players/${folder}`, name);
    }
    assert.equal(eventEntrance(name, 'cn'), null, name);
  }
  assert.equal(eventEntrance('[Side Story] Lone Trail', 'en'), null);
  assert.equal(eventEntrance('[Rerun] Operation Lucent Arrowhead Rerun', 'en'), null);
});

test('Adele rerun uses the selected server wall clock at the native boundaries', () => {
  const name = '[Rerun] So Long, Adele Rerun';
  const base = 'event-transitions/players/en/act27sre/bd6f36d0c595';
  const origin = 'https://arkpedia.net', href = '/events/' + encodeURIComponent(name);
  for (const server of ['en', 'jp', 'kr'] as const) {
    const start = serverInstant(2026, 12, 3, 6, server);
    const end = serverInstant(2026, 12, 3, 18, server);
    const definition = eventEntranceDefinition(name, server)!;
    for (const { time, folder } of [
      { time: start - 60_000, folder: 'night' },
      { time: start, folder: 'day' },
      { time: end - 60_000, folder: 'day' },
      { time: end, folder: 'night' },
    ]) {
      assert.equal(eventEntrance(name, server, time)?.folder, `${base}/${folder}`);
      assert.equal(entranceForUrl(href, origin, server, time)?.folder, `${base}/${folder}`);
      const current = resolveEntrance(definition, server, time)!;
      const second = resolveEntrance(definition, server, time, current.variant)!;
      assert.notEqual(second.folder, current.folder);
      assert.equal(second.musicCid, folder === 'day' ? '306816' : '048708');
      assert.equal(resolveEntrance(definition, server, time, second.variant)?.folder, current.folder);
    }
    assert.equal(eventEntrance(name, server), null, 'static HTML must not pin a time-based variant');
    assert.equal(eventEntrance('[Side Story] So Long, Adele', server, start), null);
  }
  const instant = Date.UTC(2026, 11, 3, 13);
  assert.equal(eventEntrance(name, 'en', instant)?.folder, `${base}/day`);
  assert.equal(eventEntrance(name, 'jp', instant)?.folder, `${base}/night`);
});

test('bundled alternate entrances pair their native opening, backdrop and lobby on repeat visits', () => {
  for (const [name, clip, folder, firstCid, secondCid] of [
    ['[Side Story] Ato', 'anim_act44side_entry_02', 'ato-red', '232232', '779461'],
    ['[Rerun] Ato Rerun', 'anim_act44sre_entry_02', 'ato-red/rerun', '232232', '779461'],
    ['Till the Lands Become an Orange', 'act53side_entry_kv2_long', 'orange-southern-reach', '232219', '697674'],
  ]) {
    const definition = eventEntranceDefinition(name, 'en');
    const first = resolveEntrance(definition, 'en', 0);
    const second = resolveEntrance(definition, 'en', 0, first?.variant);
    assert.equal(first?.musicCid, firstCid);
    assert.equal(second?.musicCid, secondCid);
    assert.equal(second?.folder, '/event-preview/' + folder);
    assert.equal(resolveEntrance(definition, 'en', 0, second?.variant)?.folder, first?.folder);
    const root = join('public/event-preview', folder);
    const scene: EntranceScene = JSON.parse(readFileSync(join(root, 'scene.json'), 'utf8'));
    assert.equal(scene.clip, clip);
    for (const file of ['menu.webp', ...scene.textures.map(t => t.file), ...entranceCues(scene).map(c => c.file)]) {
      assert.ok(statSync(join(root, file)).size > 0, file);
    }
  }
});

test('Portatori and native Spine entrances select the reviewed calendar versions', () => {
  const cases = [
    ['[Side Story – Celebration] I Portatori dei Velluti', 'cn/act38side/735627373ad3'],
    ['[Rerun] I Portatori dei Velluti Rerun', 'en/act38sre/c12b80399d84'],
    ['[Story Collection] A Kazdelian Rescue', 'cn/act17mini/24399bf48e52'],
    ['Abnormal Spectrum', 'en/act3mainss/3a8a20333988'],
    ['[Celebration] Critical Phase Transition', 'en/act4mainss/ca4e7d5efc43'],
  ];
  for (const [name, folder] of cases) {
    const href = '/events/' + encodeURIComponent(name);
    for (const server of ['en', 'jp', 'kr']) {
      assert.equal(entranceForUrl(href, 'https://arkpedia.net', server)?.folder, `event-transitions/players/${folder}`, name);
    }
    assert.equal(entranceForUrl(href, 'https://arkpedia.net', 'cn'), null, name);
  }
  for (const title of ['A Kazdelian Rescue', 'Abnormal Spectrum', 'Critical Phase Transition']) {
    assert.equal(eventEntrance(`[Rerun] ${title} Rerun`, 'en'), null);
  }
});

test('native entrance accepts one legacy sound or an ordered set of authored sounds', () => {
  const wolf = { file: 'wolf.mp3', offset: 0, duration: 3.4721 };
  const laugh = { file: 'laugh.mp3', offset: .166667, duration: 2.5417 };
  const scene: EntranceScene = { schemaVersion: 1, nodes: [], curves: [], textures: [], shaders: [], materials: [], width: 1920, height: 1080, duration: 4, clip: 'entry' };
  assert.deepEqual(entranceCues(scene), []);
  assert.deepEqual(entranceCues({ ...scene, sound: wolf }), [wolf]);
  assert.deepEqual(entranceCues({ ...scene, sounds: [wolf, laugh], portraitFit: 'contain' }), [wolf, laugh]);
});

test('only the frame-aligned lobby recordings are cued inside their entrances', () => {
  const cases = [
    ['[Side Story] People, A People', '953948', 1.3],
    ['[Story Collection] Crossing', '232227', 1.4],
    ['[Celebration] Critical Phase Transition', '779451', 1.1],
  ] as const;
  for (const [title, cid, offset] of cases) {
    assert.deepEqual(eventEntrance(title, 'en')?.lobbyMusicDuringEntrance, { cid, offset });
  }
  assert.equal(eventEntrance("[Rerun] The Masses' Travels Rerun", 'en')?.lobbyMusicDuringEntrance, undefined);
});

test('authored sounds share one gain and clock, keep their tail and both stop when skipped', () => {
  const starts: number[] = [];
  const connections: GainNode[] = [];
  const nodes: { onended: (() => void) | null; stopped: boolean; disconnected: boolean }[] = [];
  let reads = 0, suspensions = 0;
  const context = {
    get currentTime() { return 7 + reads++; },
    createBufferSource() {
      const node = {
        onended: null,
        stopped: false,
        disconnected: false,
        connect(gain: GainNode) { connections.push(gain); },
        start(at: number) { starts.push(at); },
        stop() { this.stopped = true; },
        disconnect() { this.disconnected = true; },
      };
      nodes.push(node);
      return node;
    },
    async suspend() { suspensions++; },
  } as unknown as AudioContext;
  const gain = { gain: { value: 0 } } as GainNode;
  const audio = { context, gain, sources: new Set<AudioBufferSourceNode>() };
  const cues = [{ file: 'wolf.mp3', offset: 0, duration: 3.4721 }, { file: 'laugh.mp3', offset: .166667, duration: 2.5417 }];
  const buffers = [{}, {}] as AudioBuffer[];
  playEntranceSound(audio, cues, buffers, 100);
  assert.deepEqual(starts, [7, 7.166667]);
  assert.deepEqual(connections, [gain, gain]);
  assert.equal(gain.gain.value, .15);
  nodes[1].onended?.();
  assert.equal(suspensions, 0);
  assert.equal(audio.sources.size, 1);
  nodes[0].onended?.();
  assert.equal(suspensions, 1);
  assert.equal(audio.sources.size, 0);
  playEntranceSound(audio, cues, buffers, 10);
  stopEntranceSound(audio);
  assert.ok(nodes.slice(2).every(node => node.stopped && node.disconnected && !node.onended));
  assert.equal(gain.gain.value, .1);
  assert.equal(audio.sources.size, 0);
  assert.equal(suspensions, 2);
});

test('each additional native opening has its own menu, full timeline, source and reachable dependencies', () => {
  for (const [name, cid, clips] of [
    ["[Side Story – Celebration] Vremya, v Put'!", '232216', ['act55side_entry_kv2']],
    ['[Rerun] Lone Trail Rerun', '125074', ['act25sre_entry_02']],
    ['Dissociative Recombination', '048788', ['act2mainss_entry_2', 'act2mainss_entry_3']],
    ['Abnormal Spectrum', '514511', ['act3mainss_entry_2', 'act3mainss_entry_3']],
    ['Critical Phase Transition', '779451', ['act4mainss_entry_02', 'act4mainss_entry_03', 'act4mainss_entry_04']],
  ] as const) {
    const definition = eventEntranceDefinition(name, 'en')!;
    const first = resolveEntrance(definition, 'en', 0)!;
    assert.equal(first.musicCid, cid);
    let current = first;
    for (const clip of clips) {
      current = resolveEntrance(definition, 'en', 0, current.variant)!;
      assert.equal(current.musicCid, clip === 'act55side_entry_kv2' ? '125025' : cid);
      const root = join('public', current.folder);
      const scene: EntranceScene = JSON.parse(readFileSync(join(root, 'scene.json'), 'utf8'));
      assert.equal(scene.clip, clip);
      assert.ok(scene.duration > 2);
      if (clip === 'act55side_entry_kv2') assert.equal(entranceCues(scene)[0].offset.toFixed(5), '0.01667');
      if (clip === 'act4mainss_entry_03') {
        assert.equal(scene.renderTexture?.resolution, 1024);
        assert.equal(scene.nodes[scene.renderTexture!.imageNode].name, 'raw_image');
        assert.equal(scene.nodes[scene.renderTexture!.firstNode].name, 'panel_kv3');
      }
      for (const file of ['menu.webp', ...scene.textures.map(t => t.file), ...entranceCues(scene).map(c => c.file),
        ...(scene.spineGraphics ?? []).flatMap(g => [g.atlasFile, g.skeletonFile])]) {
        assert.ok(statSync(join(root, file)).size > 0, file);
      }
    }
    assert.equal(resolveEntrance(definition, 'en', 0, current.variant)?.folder, first.folder);
  }
});

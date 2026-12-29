import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_STATE } from '../../lib/music/playbackEngine';
import { createStandaloneVideo } from '../../lib/music/standaloneVideo';

const first = { videoId: 'abcdefghijk' };
const second = { videoId: 'abcdefghijl' };

function fixture(apiReady = true) {
  const events: (string | number)[] = [];
  const scripts: HTMLScriptElement[] = [];
  const players: Player[] = [];
  const container = {
    mounted: false,
    replaceChildren(child?: unknown) { this.mounted = !!child; },
  };
  class Player {
    destroyed = false;
    calls: unknown[] = [];
    constructor(_mount: unknown, readonly options: {
      width: string; height: string; playerVars: object;
      events: {
        onReady(event: { target: Player }): void; onStateChange(event: { data: number }): void;
        onAutoplayBlocked(): void; onError(): void;
      };
    }) { players.push(this); }
    ready() { this.options.events.onReady({ target: this }); }
    state(data: number) { this.options.events.onStateChange({ data }); }
    loadVideoById(video: unknown) { this.calls.push(['load', video]); }
    cueVideoById(video: unknown) { this.calls.push(['cue', video]); }
    setVolume(value: number) { this.calls.push(['volume', value]); }
    playVideo() { this.calls.push('play'); }
    pauseVideo() { this.calls.push('pause'); this.state(PLAYER_STATE.PAUSED); }
    seekTo(seconds: number, ahead: boolean) { this.calls.push(['seek', seconds, ahead]); }
    getCurrentTime() { return 12; }
    getDuration() { return 180; }
    destroy() { this.destroyed = true; }
  }
  const doc = {
    head: { appendChild(script: HTMLScriptElement) { scripts.push(script); } },
    createElement() { return { remove() {} }; },
  };
  const win = {
    setTimeout, clearTimeout,
    location: { origin: 'https://example.test', hash: '#private' },
    YT: apiReady ? { Player } : undefined,
    onYouTubeIframeAPIReady: undefined as (() => void) | undefined,
  };
  Object.assign(globalThis, { document: doc, window: win });
  const video = createStandaloneVideo(container as unknown as HTMLElement, {
    onState: state => events.push(state), onError: () => events.push('error'),
    onAutoplayBlocked: () => events.push('blocked'), onStuck: () => events.push('stuck'),
  });
  return { video, players, container, doc, win, scripts, events,
    apiReady() { win.YT = { Player }; win.onYouTubeIframeAPIReady?.(); },
  };
}

test('no script or embed on startup or invalid/MSR track', () => {
  const { video, scripts, container, events } = fixture(false);
  video.loadVideoById('msr:1');
  video.loadVideoById('not valid!');
  assert.deepEqual(events, ['error', 'error']);
  assert.equal(container.mounted, false);
  assert.equal(scripts.length, 0);
  video.destroy();
});

test('one API request, latest track, hidden 1x1 origin-only player and live dock controls', async () => {
  const f = fixture(false);
  const { video, scripts, players, events } = f;
  video.loadVideoById(first);
  video.loadVideoById(second);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, 'https://www.youtube.com/iframe_api');
  assert.equal(scripts[0].referrerPolicy, 'strict-origin');
  f.apiReady();
  await Promise.resolve();
  assert.equal(players.length, 1);
  const [player] = players;
  assert.equal(player.options.width, '1');
  assert.equal(player.options.height, '1');
  assert.deepEqual(player.options.playerVars, { origin: 'https://example.test', autoplay: 0, playsinline: 1 });
  video.setVolume(35);
  assert.equal(video.getDuration(), 0);
  player.ready();
  player.options.events.onAutoplayBlocked();
  video.playVideo();
  player.state(PLAYER_STATE.PLAYING);
  assert.equal(video.getCurrentTime(), 12);
  assert.equal(video.getDuration(), 180);
  video.seekTo(60, true);
  video.pauseVideo();
  assert.deepEqual(player.calls, [['volume', 35], ['load', second], 'play', ['seek', 60, true], 'pause']);
  assert.deepEqual(events, ['blocked', PLAYER_STATE.PLAYING, PLAYER_STATE.PAUSED]);
  video.destroy();
});

test('pausing during startup cues silently and play resumes cleanly', async () => {
  const { video, players, events } = fixture();
  video.loadVideoById(first);
  video.pauseVideo();
  await Promise.resolve();
  players[0].ready();
  assert.deepEqual(players[0].calls, [['volume', 50], ['cue', first]]);
  video.playVideo();
  players[0].state(PLAYER_STATE.PLAYING);
  assert.deepEqual(players[0].calls, [['volume', 50], ['cue', first], 'play']);
  assert.deepEqual(events, [PLAYER_STATE.PLAYING]);
  video.destroy();
});

test('late events and provider errors cannot restart or advance a replaced or stopped player', async () => {
  const { video, players, events, container } = fixture();
  video.loadVideoById(first);
  await Promise.resolve();
  video.loadVideoById(second);
  await Promise.resolve();
  players[0].ready();
  players[0].options.events.onError();
  players[0].options.events.onAutoplayBlocked();
  assert.deepEqual(players[0].calls, []);
  players[1].ready();
  players[1].options.events.onError();
  assert.equal(container.mounted, false);
  video.loadVideoById(second);
  await Promise.resolve();
  players[2].ready();
  video.stop();
  players[2].state(PLAYER_STATE.ENDED);
  assert.equal(video.getDuration(), 0);
  assert.deepEqual(events, ['error']);
  video.loadVideoById(first);
  video.destroy();
  await Promise.resolve();
  assert.equal(players.length, 3);
  assert.ok(players.every(player => player.destroyed));
});

test('failed API request can be retried and a canceled request cannot create an iframe', async () => {
  const { video, scripts, players, events, apiReady } = fixture(false);
  video.loadVideoById(first);
  scripts[0].onerror?.(new Event('error'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['error']);
  video.loadVideoById(first);
  assert.equal(scripts.length, 2);
  video.stop();
  apiReady();
  await Promise.resolve();
  assert.equal(players.length, 0);
  video.destroy();
});

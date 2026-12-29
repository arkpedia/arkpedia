import { PLAYER_STATE, type MsrAudioEngine, type MsrEngineEvents, type PlaybackEngine, type VideoArg } from './playbackEngine';
import { isMsrTrackId, isStoredTrackId } from './trackId';

type Video = Pick<MsrAudioEngine, 'playVideo' | 'pauseVideo' | 'stop' | 'loadVideoById' |
  'setVolume' | 'getCurrentTime' | 'getDuration' | 'seekTo'> & { destroy(): void };

type Load = {
  player?: PlaybackEngine & { destroy?(): void };
  ready: boolean;
  play: boolean;
  timeout?: number;
};

let loading: Promise<void> | undefined;

// The OBS source runs without the site's player provider. Only request the API for an
// eligible video, and allow another attempt if OBS could not load the script.
function loadApi() {
  if (window.YT?.Player) return Promise.resolve();
  return loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = window.onYouTubeIframeAPIReady;
    function finish(failed: boolean) {
      window.clearTimeout(timeout);
      window.onYouTubeIframeAPIReady = previous;
      script.onerror = null;
      loading = undefined;
      if (failed) {
        script.remove();
        reject(new Error('YouTube API unavailable'));
      } else {
        resolve();
        previous?.();
      }
    }
    const timeout = window.setTimeout(() => finish(true), 15_000);
    window.onYouTubeIframeAPIReady = () => finish(false);
    script.onerror = () => finish(true);
    script.referrerPolicy = 'strict-origin';
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(script);
  });
}

/** One hidden 1×1 player inside the OBS source's offscreen frame, matching the site player.
 * Destroy it on a switch so even a late ready, blocked or ended event cannot affect the next track. */
export function createStandaloneVideo(container: HTMLElement, events: MsrEngineEvents): Video {
  let current: Load | undefined;
  let volume = 50;
  let disposed = false;

  function stop() {
    const load = current;
    current = undefined;
    if (!load) return;
    window.clearTimeout(load.timeout);
    if (load.ready) load.player?.pauseVideo();
    load.player?.destroy?.();
    container.replaceChildren();
  }

  // Some browsers refuse scripted playback without firing onAutoplayBlocked.
  function watchStart(load: Load) {
    window.clearTimeout(load.timeout);
    load.timeout = window.setTimeout(() => {
      if (current === load && load.play) events.onAutoplayBlocked();
    }, 10_000);
  }

  function loadVideoById(video: VideoArg) {
    if (disposed) return;
    stop();
    const videoId = typeof video === 'string' ? video : video.videoId;
    if (!isStoredTrackId(videoId) || isMsrTrackId(videoId)) return events.onError();
    const load: Load = { ready: false, play: true };
    current = load;
    function fail() {
      if (current !== load) return;
      stop();
      events.onError();
    }
    void loadApi().then(() => {
      if (current !== load) return;
      const mount = document.createElement('div');
      container.replaceChildren(mount);
      load.timeout = window.setTimeout(fail, 15_000);
      load.player = new window.YT.Player(mount, {
        width: '1', height: '1',
        playerVars: { origin: window.location.origin, autoplay: 0, playsinline: 1 },
        events: {
          onReady({ target }: { target: PlaybackEngine }) {
            if (current !== load) return;
            window.clearTimeout(load.timeout);
            load.ready = true;
            target.setVolume(volume);
            if (load.play) {
              watchStart(load);
              target.loadVideoById({ videoId });
            } else target.cueVideoById({ videoId });
          },
          onStateChange({ data }: { data: number }) {
            if (current !== load || !load.ready) return;
            if (data === PLAYER_STATE.PLAYING || data === PLAYER_STATE.PAUSED) window.clearTimeout(load.timeout);
            events.onState(data);
          },
          onAutoplayBlocked() {
            if (current !== load || !load.play) return;
            window.clearTimeout(load.timeout);
            events.onAutoplayBlocked();
          },
          onError: fail,
        },
      });
    }).catch(fail);
  }

  const ready = () => current?.ready ? current.player : undefined;
  return {
    loadVideoById,
    playVideo() {
      if (!current) return;
      current.play = true;
      if (current.ready) watchStart(current);
      ready()?.playVideo();
    },
    pauseVideo() {
      if (current) {
        current.play = false;
        window.clearTimeout(current.timeout);
      }
      ready()?.pauseVideo();
    },
    setVolume(value) { volume = value; ready()?.setVolume(value); },
    seekTo(seconds, ahead) { ready()?.seekTo(seconds, ahead); },
    getCurrentTime: () => ready()?.getCurrentTime() || 0,
    getDuration: () => ready()?.getDuration() || 0,
    stop,
    destroy() {
      disposed = true;
      stop();
    },
  };
}

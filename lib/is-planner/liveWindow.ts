// Both capture modes use the same narrow window-only permission. The browser
// picker can finish *after* the reader closes the dialog or leaves the page.
export async function gameWindow(signal: AbortSignal, ended: () => void) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'window', frameRate: { ideal: 5 } }, audio: false,
  });
  const video = document.createElement('video');
  const [track] = stream.getVideoTracks();
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    signal.removeEventListener('abort', release);
    track?.removeEventListener('ended', ended);
    stream.getTracks().forEach(item => item.stop());
    video.pause();
    video.srcObject = null;
  };
  let timer: number | undefined;
  try {
    if (signal.aborted || stream.getTracks().length !== 1 || track?.readyState !== 'live' ||
        track.getSettings().displaySurface !== 'window') throw new Error();
    signal.addEventListener('abort', release, { once: true });
    track.addEventListener('ended', ended, { once: true });
    video.muted = true;
    video.playsInline = true;
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(), { once: true });
      timer = window.setTimeout(reject, 5000);
      video.onloadeddata = () => resolve();
      video.onerror = () => reject();
      video.srcObject = stream;
      video.play().catch(reject);
    });
    if (signal.aborted || track.readyState !== 'live') throw new Error();
    return { video, track };
  } catch (error) {
    release();
    throw error;
  } finally {
    window.clearTimeout(timer);
    video.onloadeddata = null;
    video.onerror = null;
  }
}

export function drawFrame(canvas: HTMLCanvasElement, source: CanvasImageSource, width: number, height: number, targetHeight = 540) {
  if (!width || !height || width / height > 4) throw new Error();
  canvas.height = targetHeight;
  canvas.width = Math.round(canvas.height * width / height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

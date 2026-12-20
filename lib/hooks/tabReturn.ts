/** A single return can send both events, even after a quick request has
 * completed. Only pair different events. A new blur or hide starts a new visit.
 * Scheduled refreshes and explicit saves call their readers directly. */
export function watchTabReturn(refresh: () => void) {
  let previous: { type: string; at: number } | undefined;
  function changed(event: Event) {
    if (document.hidden || event.type === 'blur') { previous = undefined; return; }
    const at = performance.now();
    if (previous && previous.type !== event.type && at - previous.at < 250) {
      previous = undefined;
      return;
    }
    previous = { type: event.type, at };
    refresh();
  }
  window.addEventListener('focus', changed);
  window.addEventListener('blur', changed);
  document.addEventListener('visibilitychange', changed);
  return () => {
    window.removeEventListener('focus', changed);
    window.removeEventListener('blur', changed);
    document.removeEventListener('visibilitychange', changed);
  };
}

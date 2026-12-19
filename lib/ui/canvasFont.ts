/** Canvas and document.fonts.load need a resolved family list. Use the same self-hosted
 * fonts and metric-matched fallbacks as the page, even if the package names change. */
export function canvasFont(role: 'body' | 'mono', weight: number, size: number) {
  const family = getComputedStyle(document.documentElement).getPropertyValue(`--font-${role}`).trim();
  return `${weight} ${size}px ${family}`;
}

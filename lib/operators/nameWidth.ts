/**
 * About how wide a name is in the display face, bold, in ems: what the operator card
 * (components/operators/OperatorCard.tsx) divides its room by, so a long name is set smaller to
 * stay on one line, as the game does. The widths were measured from the face; a letter it lacks
 * (a Korean, Japanese or Chinese name) is a full square.
 */
const WIDTHS: [string, number][] = [
  ["'.,", 0.2], [' ', 0.22], ['ijlI', 0.27], ['1-()"', 0.33], ['frt', 0.35], ['c7', 0.43], ['sTzxF', 0.46], ['kvyLE', 0.48],
  ['mM', 0.8], ['w', 0.7], ['W', 0.81],
];
const letters = new Map(WIDTHS.flatMap(([set, width]) => [...set].map(letter => [letter, width] as const)));

export function nameWidth(name: string): number {
  let width = 0;
  // Accents sit on their letter; the last 0.012 is the face's letter spacing.
  for (const letter of name.normalize('NFD').replace(/[̀-ͯ]/g, '')) width += (letters.get(letter) ?? (letter > '⹿' ? 1 : 0.56)) + 0.012;
  return Math.round(width * 100) / 100;
}

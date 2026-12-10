import { replayMotion } from '@/lib/ui/replayMotion';

/**
 * The guessing games' motion hooks (styles/core/motion.css, "Games"). Each game marks its
 * parts with these data attributes; the CSS gives them their moments:
 *   data-guess-field   the answer form, which gives a short shake at a wrong answer;
 *   data-guess-new     a clue or found answer just revealed, drawn in from the top;
 *   data-guess-wrong   a wrong answer, flashing the danger colour once as it is listed;
 *   data-guess-count   a counter keyed on its value, so each new value drops into place;
 *   data-guess-result  the round's outcome; on "won" the answer arrives:
 *   data-guess-portrait  the answer's picture, landing in its frame (never a blur,
 *                      which would read as a clue), and
 *   data-guess-name    the answer's name, drawn in;
 *   data-guess-deal    a set dealt at the start of a round (tags, swatches), one by one.
 * All of it is off under reduced motion, where the games are exactly as they were.
 */

/** Shakes the round's answer form once: that answer was not it. */
export function shakeGuessField(round: Element | null | undefined) {
  replayMotion(round?.querySelector('[data-guess-field]'), 'data-guess-shake');
}

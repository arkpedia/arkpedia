import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMessage } from '../../lib/i18n/siteText';
import { ALL_HINT_TYPES, HINT_GROUPS, THEMED_MODES } from '../../lib/guesser/guesserTypes';
import { NOT_AVAILABLE, obtainEnglish } from '../../lib/guesser/guesserLogic';
import { FAVORITES_PLAYLIST_NAME } from '../../lib/music/musicPlaylists';
import { GAMES_TEXT } from '../../components/minigames/strings';
import { MUSIC_TEXT } from '../../components/music/strings';

// The guesser's hints keep their English in lib (answers, tests and the hint's value read it);
// the page words them from the catalogue. The two must not drift apart.
test('the guesser English kept in lib matches its catalogue', () => {
  const games = GAMES_TEXT.messages as Record<string, string>;
  for (const { type, label } of ALL_HINT_TYPES) assert.equal(games[`hint.${type}`], label, type);
  for (const { id, label } of HINT_GROUPS) assert.equal(games[`hintGroup.${id}`], label, id);
  for (const { level, label } of THEMED_MODES) assert.equal(games[`theme.${level}`], label, level);
  assert.equal(games['hint.notAvailable'], NOT_AVAILABLE);
  for (const kind of ['limited', 'standard', 'kernel', 'recruitment'] as const) assert.equal(games[`obtain.${kind}`], obtainEnglish({ kind }));
  assert.equal(formatMessage(games['obtain.welfare'], { unlock: 'Event reward' }, 'en'), obtainEnglish({ kind: 'welfare', unlock: 'Event reward' }));
});

test('the Favourites playlist keeps one English name', () => {
  assert.equal(MUSIC_TEXT.messages['nav.favourites'], FAVORITES_PLAYLIST_NAME);
  assert.equal(MUSIC_TEXT.messages['source.favourites'], FAVORITES_PLAYLIST_NAME);
});

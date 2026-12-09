import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { ACCOUNT_TEXT } from '../../components/account/strings';
import { ACCOUNT_IMPORT_TEXT } from '../../components/account-import/strings';
import { FRIENDS_TEXT } from '../../components/friends/strings';
import { IMPORT_FAILURES } from '../../lib/account-import/yostar';
import { BACKUP_STORES } from '../../lib/account/backup';
import { TRANSFER_TEXT, describeTransfer, type ParsedTransfer } from '../../lib/planner/transfer';
import { UNHELD_TEXT, unheldSummary } from '../../lib/planner/foreignImport';
import { normalizeUsername, UsernameError } from '../../lib/cloud-account/profile';
import { formatMessage } from '../../lib/i18n/siteText';

/*
 * The account, sign-in and following code keeps its own English where a server, a test or an
 * older caller reads it: an Error's text, a backup store's label, a planner load's summary. The
 * pages word the same things through their catalogues. Each pair must say the same in English,
 * or the English page would change when the text layer took over.
 */

const messages = (catalogue: { messages: Record<string, string> }) => catalogue.messages;

test('a failed import step says the same in the sign-in catalogue', () => {
  for (const [kind, english] of Object.entries(IMPORT_FAILURES)) {
    assert.equal(messages(ACCOUNT_IMPORT_TEXT)[`failure.${kind}`], english, kind);
  }
});

test('a backup store is named the same in the account catalogue', () => {
  for (const store of BACKUP_STORES) assert.equal(messages(ACCOUNT_TEXT)[`store.${store.key}`], store.label, store.key);
});

test("a planner load's summary says the same in the account catalogue", () => {
  for (const [key, english] of Object.entries(TRANSFER_TEXT)) assert.equal(messages(ACCOUNT_TEXT)[`transfer.${key}`], english, key);
  for (const [key, english] of Object.entries(UNHELD_TEXT)) assert.equal(messages(ACCOUNT_TEXT)[`unheld.${key}`], english, key);
});

test("a planner load's English summary is the one it always printed", () => {
  const base: ParsedTransfer = { depot: { A: 1, B: 2 }, roster: { X: {} as never }, goals: { selectedNames: ['X'], builderStates: {} } as never, crafting: null, buying: null, shape: 'bundle', unheld: [] };
  assert.equal(describeTransfer(base), 'Loaded 2 materials, 1 operator and 1 plan.');
  assert.equal(describeTransfer({ ...base, crafting: ['A'], buying: ['B', 'C'] }),
    'Loaded 2 materials, 1 operator and 1 plan, with 1 marked as crafted rather than farmed and 2 marked as bought at the store.');
  assert.equal(describeTransfer({ ...base, buying: ['B'] }), 'Loaded 2 materials, 1 operator and 1 plan and 1 marked as bought at the store.');
  assert.equal(describeTransfer({ ...base, shape: 'depot' }), 'Loaded a depot on its own: 2 materials.');
  assert.equal(describeTransfer({ ...base, shape: 'roster' }), 'Loaded operators on their own: 1 recorded.');
  assert.equal(describeTransfer({ ...base, shape: 'krooster-csv', depot: { A: 1 }, crafting: ['A'], unheld: [] }),
    'Read a Krooster CSV: 1 material into your depot, and 1 marked as crafted rather than farmed. No operators or goals -- these formats'
    + ' only carry an inventory, and what you still need is worked out here from your own targets.');
  assert.equal(unheldSummary(['a', 'b', 'c', 'd', 'e']), ' Skipped 5 entries this planner has no tile for (a, b, c, d, and 1 more).');
  assert.equal(unheldSummary(['a']), ' Skipped 1 entry this planner has no tile for (a).');
});

test("each kind the account code throws is its message's key, with the same English", () => {
  /* Every `new XError('kind', 'English')` in the account helpers. A kind is the account
     catalogue's key (components/account/accountNotice.ts words it by that key). */
  const files = ['lib/cloud-account/SyncProvider.tsx', 'lib/cloud-account/data.ts', 'lib/cloud-account/profile.ts', 'lib/cloud-account/native-client.ts',
    'lib/account/pullArchive.ts', 'lib/account/pullArchiveStore.ts', 'lib/account/profileAvatar.ts', 'lib/account/exportFiles.ts'];
  let seen = 0;
  for (const file of files) {
    for (const [, kind, english] of fs.readFileSync(file, 'utf8').matchAll(/new \w+Error(?:<\w+>)?\('([\w.]+)', '((?:[^'\\]|\\.)*)'\)/g)) {
      assert.equal(messages(ACCOUNT_TEXT)[kind], english.replace(/\\'/g, "'"), `${file}: ${kind}`);
      seen += 1;
    }
  }
  assert.ok(seen >= 40, `only ${seen} kinds found: the pattern no longer matches the code`);
  // Following and friend files say theirs by a shorter kind, under file.* and shared.*.
  for (const [file, prefix] of [['lib/account/friendFile.ts', 'file'], ['lib/friends/useSharedFriends.ts', 'shared']] as const) {
    for (const [, kind, english] of fs.readFileSync(file, 'utf8').matchAll(/new SaidError<\w+>\('(\w+)', '((?:[^'\\]|\\.)*)'\)/g)) {
      assert.equal(messages(FRIENDS_TEXT)[`${prefix}.${kind}`], english, `${file}: ${kind}`);
    }
  }
  const pulls = /new SaidError<'pullsTooLarge'>\('pullsTooLarge', '([^']*)'\)/.exec(fs.readFileSync('lib/account/pulls.ts', 'utf8'));
  assert.equal(messages(ACCOUNT_IMPORT_TEXT).pullsTooLarge, pulls?.[1]);
});

test('a username is refused by kind, its English kept for the server', () => {
  for (const [input, kind] of [[42, 'username.missing'], ['ab', 'username.length'], ['!bad', 'username.characters'], ['Admin', 'username.reserved']] as const) {
    assert.throws(() => normalizeUsername(input), (error: unknown) => error instanceof UsernameError && error.kind === kind
      && error.message === formatMessage(messages(ACCOUNT_TEXT)[kind], undefined, 'en'));
  }
});

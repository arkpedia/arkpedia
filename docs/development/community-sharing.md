# Community sharing

Community statistics and support listings are available in production.
[Private review copies have no account storage](cloud-accounts.md). Apply approved
migrations only to the intended environment. The API requires both
`ACCOUNT_TRAFFIC_LIMIT` and `ACCOUNT_IP_LIMIT`. Missing bindings fail closed.

Private cloud saves grant no public sharing permission. Community settings let
readers opt into statistics, support listings and following separately. Public
profile links and their automatic updates also require explicit choices.
New imports refresh the data covered by existing choices for the same game
identity. A change of game identity requires review.
Revision and mutation checks prevent older tabs from replacing consent. Withdrawal works without
a local game import and leaves a minimal tombstone so an in-flight publication cannot restore it.

[Community statistics](community-statistics-polls.md#community-statistics) cover
ownership, builds, outfits and aggregate activity from saved auto-deploys.
Public results exclude individual replay files. Each roster or replay group needs ten
contributing game accounts. For each operator, count only accounts whose latest import is on or after
that operator’s release on their server. Outfit statistics still use each account’s latest import
regardless of age. Operator, owner, E2 and equipped-outfit groups have no additional minimum. Module percentages use all E2 owners, including low or unknown character levels.
The API and operator panel use exact, mutually exclusive levels. Stacked bars and legends show the same
non-overlapping distributions without a counting-mode toggle. Each section has one icon legend and its denominator;
hover, keyboard focus or tapping a bar opens exact percentages and counts, including zero levels.
The duplicate contributor/owner summary is omitted. Full bar tracks retain a visible fill and outline in both themes. Rank 7, M1, M2 and M3 are separate skill segments, including training in progress.
Migration 0013 adds nullable ordinary skill rank to opted-in community snapshots. New imports or re-saving
Community choices supply it; existing contributions remain valid. Any existing mastery proves shared
rank 7, but an unmastered operator with no saved rank stays unknown rather than being counted at rank 7.
Promotion symbols and the operator's own skill icons with M1/M2/M3 symbols
retain accessible text labels and descriptive tooltips. Zero counts in nonempty groups display as 0%; empty or
unknown groups remain unavailable rather than representing 0/0 as a percentage. Canonical roster masteries include the next mastery in training,
as requested; the support finder instead uses the actual selected support skill's completed mastery.
The server stores a keyed fingerprint of server/UID to deduplicate game accounts, not the raw UID.

Support cards reuse the friend-import card and support tiles, returning all equipped supports
when any of them matches the filters. Selecting a row opens all three equipped support builds,
with S1, S2 and S3 vertically beside each portrait (fewer for operators with fewer skills). Selecting
a portrait or skill opens the existing full operator dialog. Each skill shows the imported completed
mastery and shared skill rank; the currently equipped skill is highlighted. Older imports leave
missing ranks unknown, and full details explicitly label maximum reference values when the actual
build is incomplete. Public fields are the imported friend tag, avatar, banner, account level, collection counts, server, equipped
supports and their builds/outfits, open-slot count and import date. Known positive capacity and an
import no older than seven days are required. A manual import makes one optional friend-list
count request; a failed count remains unknown and never fails the game import. No friend IDs from
that response are retained and no background game-server polling is added.

Members may report Full or Has room, or remove their observation. One observation per reporter
and listed player counts for 24 hours, across all three supports. Three Full reports outnumbering
Has room reports temporarily hide a listing. A new import or withdrawal clears its observations;
account deletion cascades both reports made and reports received. These are advisory snapshots,
not proof of ownership or a reservation of a friend slot.

The integrated auto-deploy importer preserves its replay session and advances its sequence
past the optional friend-count request (`seqnum: 3`). Its first replay uses 4 when that request
was sent, including an uncertain failure. The import regression tests cover this boundary;
never reset or reuse a consumed sequence.

Public reads disable caching so withdrawal is reflected on the next request. Expiry excludes data
from results; stored snapshots remain until replacement, withdrawal or account deletion. Explain
this separately from private cloud saves in the privacy notice and help. Reporter identities and
full individual statistics snapshots are never returned in public responses.

import { eventTitle, isRerun } from '../../lib/events/eventName.mjs';
import { selectEventMedals } from '../../lib/events/eventMedals.ts';

// Match the original event page only. An exact activity ID covers e.g.
// Ancient Forge, whose calendar title is Half Year Anniversary. The early
// main campaign and some modes have titles but no corresponding activity ID.
function owner(chapter, events, activities) {
  const { id, category, title } = chapter;
  if (category === 'rogue' ? !/^rogue_\d+$/.test(id)
    : !['main', 'side', 'mini', 'sandbox', 'extra'].includes(category)) return;
  const label = (category === 'main' ? title.replace(/^Chapter \d+: /, '') : title).toLowerCase();
  const names = events.filter(name => {
    const activity = activities[name]?.activity;
    if (activity === id) return true;
    if (activity && (category === 'side' || category === 'mini')) return false;
    return eventTitle(name).toLowerCase() === label;
  });
  if (names.length === 1) return names[0];
}

function hasPromotion(videos) {
  // Like EventVideos, prefer Global when present. A music-only panel is
  // not a PV recommendation. Keep titles, clips and thumbnails on the event.
  const global = videos.some(video => !video.manuallyAdded && video.region !== 'CN');
  return videos.some(video => video.kind !== 'music' && video.videoId && video.title &&
    (!global || video.manuallyAdded || video.region !== 'CN'));
}

export function chapterReferences(chapters, calendar, rewards, videos, catalogue) {
  // Use the same schedule overrides and selector as eventMedalsServer.
  const activities = Object.fromEntries(Object.entries(rewards).map(([name, entry]) => [name, { activity: entry.activity }]));
  const originals = new Set();
  for (const { name, activityId } of calendar) {
    if (activityId) activities[name] = { activity: activityId };
    if (!isRerun(name)) originals.add(name);
  }
  const events = [...originals];
  const references = {};
  for (const chapter of chapters) {
    const name = owner(chapter, events, activities);
    if (!name) continue;
    const pvs = hasPromotion(videos[name] ?? []);
    const medals = !!catalogue && !!selectEventMedals(name, activities, catalogue);
    if (pvs || medals) references[chapter.id] = { name, pvs, medals };
  }
  return references;
}

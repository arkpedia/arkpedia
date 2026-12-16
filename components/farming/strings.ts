import { defineText } from '@/lib/i18n/siteText';

/**
 * The Farming Guide's own text: its page, the legend of stage kinds and the tier footnote.
 * Material names, stage codes ("Event Store" among them) and event names are the guide's
 * records (data/farming-tiers.json) and are printed as they are.
 */
export const FARMING_TEXT = defineText('farming', 'Farming Guide', {
  'page.title': 'Farming Guide',
  'page.description': 'Which Arknights stages drop each material right now, with event boosts and the best sanity rates.',
  'page.eyebrow': 'Rhodes Island // Logistics Support',
  'guide': 'Stage guide',
  'eventStages': 'Event stages',
  'filter': 'Material, event or stage',
  'noStages': 'No upcoming event drops are listed.',
  'noMatches': 'No matching stages.',
  // The legend: each kind's name, drawn in its colour as {label}, and what it means.
  'legend.eventActive.label': 'Farming stages',
  'legend.eventActive': '{label} should be farmed actively during an ongoing event to also obtain event currency.',
  'legend.efficient.label': 'Efficient stages',
  'legend.efficient': '{label} save sanity in the long run through side drops.',
  'legend.focused.label': 'Focused stages',
  'legend.focused': '{label} are slightly less sanity efficient, but have a higher drop rate for the featured resource. Best for if you don\'t care about most side drops.',
  'legend.alternative.label': 'Alternative stages',
  'legend.alternative': '{label} should be farmed sparingly. Farm strictly what is necessary until you unlock a better stage.',
  // {source} is a link to Penguin Statistics.
  'dropReports': 'Drop reports: {source} · CC BY-NC 4.0.',
  'penguin': 'Penguin Statistics',
  'tier': 'Tier {n}',
  // Beside a tier's name: how many of its materials an event drops right now, and how many there are.
  'tierActive': '{count} active now',
  'tierMaterials': '{count, plural, one {# material} other {# materials}}',
  'footnote': 'Apart from Orirock Cubes, avoid farming Tier 1 and Tier 2 materials. Farm only when urgently required.',
  // A stage chip that opens where its material comes from.
  'showSource': '{stage} — show source',
  // A material's countdown beside its stage chip: until its event opens, or until it closes.
  'countdown.in.hour': 'In {count, plural, one {# hour} other {# hours}}',
  'countdown.in.day': 'In {count, plural, one {# day} other {# days}}',
  'countdown.left.hour': '{count, plural, one {# hour} other {# hours}} left',
  'countdown.left.day': '{count, plural, one {# day} other {# days}} left',
  // The chip for the event shop, whose record label is "Event Store".
  'eventStore': 'Event Store',
});

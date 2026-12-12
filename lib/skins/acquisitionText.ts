import type { OfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import translations from './acquisitionLocales.json';

/** Display only. Prices, availability and filters always read the original record.
 * Keep event/track and currency names when the game has no regional name for them. */
export function acquisitionText(raw: string | null, names: Pick<OfficialRecordNames, 'lang' | 'item' | 'event'>, compact = false): string {
  if (!raw) return '';
  const source = compact ? raw.replace(/\s*\([^)]*(?:Originite Prime|\bOP\b|Certificate|\bDC\b|\bUC\b)[^)]*\)/gi, '').trim() : raw;
  if (!Object.hasOwn(translations, names.lang)) return source;
  const t = translations[names.lang as keyof typeof translations];
  const event = (title: string) => names.event(title) ?? title;
  const number = (template: string, n: string) => template.replace('{n}', n);
  const pair = (template: string, a: string, b: string) => template.replace('{a}', a).replace('{b}', b);
  const part = (title: string, detail: string) => title ? `${title} · ${detail}` : detail;

  if (source.startsWith('[CN] ')) return '[CN] ' + acquisitionText(source.slice(5), names);
  switch (source) {
    case 'Outfit shop':
    case 'Outfit Store': return t.shop;
    case 'Certificate Store': return t.cert;
    case 'Record Restoration': return t.restoration;
    case 'Code redemption': return t.redeem;
    case 'See links above': return t.links;
    case 'Crystal Showroom': return t.showroom;
    case 'Reach Doctor level 80 and have a cumulative sign-in amount of 1000 days': return t.doctor;
    case 'Arknights 2026 Footprints Web Event': return part('Arknights 2026', part(t.footprints, t.web));
    case '2026 7th Anniversary Login Event': return '2026 · ' + t.seventh;
    case '2026 April Fool Pack': return '2026 · ' + t.fool;
    case 'Interactive Exhibition': return names.event(source) ?? t.exhibition;
  }

  const store = /^Outfit Store \(\s*(\d+) (?:Originite Prime|OP)\s*\)$/.exec(source);
  if (store) return `${t.shop} (${store[1]} ${names.item('Originite Prime') ?? t.op})`;
  const certificates = /^Certificate Store \(\s*(\d+) (?:Distinction Certificate|DC) or (\d+) (?:Universal Certificate|UC)\s*\)$/.exec(source);
  if (certificates) return `${t.cert} (${pair(t.payment, certificates[1], certificates[2])})`;
  // Some old outfits were later made available for certificates as well.
  const secondStore = source.indexOf(' Certificate Store');
  if (secondStore > 0) return part(acquisitionText(source.slice(0, secondStore), names), acquisitionText(source.slice(secondStore + 1), names));
  const pack = /^Packs Store \(\s*(.+?)\s*\)$/.exec(source);
  if (pack) return part(t.packs, names.item(pack[1]) ?? pack[1]);

  const login = /^(?:(.+) )?(?:Login|Sign-In) Event \(Day (\d+)\)$/.exec(source);
  if (login) return part(login[1] ? event(login[1]) : '', part(t.login, number(t.day, login[2])));
  const day = /^Day (\d+)$/.exec(source);
  if (day) return number(t.day, day[1]);
  const dates = /^Log in to the game from (\S+) to (\S+)$/.exec(source);
  if (dates) return pair(t.period, dates[1], dates[2]);
  const level = /^Reach Level (\d+) in (.+)$/.exec(source);
  if (level) return part(event(level[2]), number(t.level, level[1]));
  const clear = /^(Outfit Store \(free, clear |Clear )([\w-]+)\s*\)?$/.exec(source);
  if (clear) return part(clear[1] === 'Clear ' ? '' : part(t.shop, t.free), number(t.clear, clear[2]));
  const episode = /^Episode (\d+) (Footprints|'s Off-Board Checklist) \(clear ([\w-]+)\s*\)$/.exec(source);
  if (episode) return part(number(t.episode, episode[1]), part(episode[2] === 'Footprints' ? t.footprints : t.checklist, number(t.clear, episode[3])));

  const reward = /^Event reward \((.+)\)$/.exec(source);
  if (reward) return part(event(reward[1]), t.reward);
  const milestone = /^(.+) \(Milestone Level (\d+) Reward\)$/.exec(source);
  if (milestone) return part(event(milestone[1]), number(t.levelReward, milestone[2]));
  const bonus = /^(.+) \((Holographic Restoration|Expansional Reward)\)$/.exec(source);
  if (bonus) return part(event(bonus[1]), bonus[2] === 'Expansional Reward' ? t.extra : t.hologram);

  const currency = /^(.+) \(\s*(\d+) (.+?)( milestone)?\s*\)$/.exec(source);
  if (currency) {
    const [, title, amount, item, threshold] = currency;
    const stage = /^Expansional Rewards – Stage (\d+)$/.exec(title);
    const label = new Map([
      ['Crystallization Sanctuary', t.crystal], ['Secret Sanctuary', t.secret],
      ['Competition Rewards', t.competition], ['Milestone reward', t.milestone],
    ]).get(title) ?? (stage ? part(t.extra, number(t.stage, stage[1])) : event(title));
    const exchange = ['Red Wine Championship Committee', 'Node Furnace', 'Unoccupied Canoe Port', 'A School for Item Spirits'].includes(title);
    const unit = names.item(item) ?? (item === 'Crystal Contract Bounty' ? t.bounty : item === 'Contract Bounty' ? t.contract : item);
    return `${threshold ? part(label, t.milestone) : exchange ? part(label, t.exchange) : label} (${amount} ${unit})`;
  }
  return source;
}

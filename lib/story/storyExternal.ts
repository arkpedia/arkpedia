import { relatedMenu } from './relatedMenus';
import type { Section } from './storyChapters';

const teasers = new Set([
  'main_10','main_11','main_12','act15side','act17side','act20side','act21side','act23side',
  'act25side','act27side','act29side','act31side','act35side','act37side','act38side',
  'act40side','act42side','act44side','act46side','act49side',
]);
const pilgrimage = [
  '8-5-1-before','8-5-1-after','8-5-2-before','8-5-3-before','8-5-4-before',
  '8-5-5-after','8-5-6-before','8-5-7-before','8-5-7-after','8-5-8-before',
  '8-5-9-before','8-5-11-before','8-5-11-after','8-5-12-before','8-5-12-after',
  '8-5-13-before','8-5-14-before','8-5-14-after','8-5-14',
];

/** Explicit destinations checked on the English menus. A teaser is a
 * Watch control on the chapter itself and has no separate player URL. */
export function externalStoryDestination(id:string, part?:Section) {
  if (!part) return;
  const [index, code, name, tag] = part;
  if (teasers.has(id) && index === 0 && !code && name === 'Intro' && tag === 'intro') {
    const menu = relatedMenu(id);
    if (menu) return { href:menu.href, teaser:true };
  }
  if (id === 'limbus_pilgrimage' && Number.isSafeInteger(index) && index >= 0 && index < pilgrimage.length &&
      /^8\.5-\d+$/.test(code) && pilgrimage[index] === [code.replace('.', '-'), tag].filter(Boolean).join('-')) {
    return { href:'https://arknights.timo.beer/side/pilgrimage-of-compassion/' + pilgrimage[index], teaser:false };
  }
}

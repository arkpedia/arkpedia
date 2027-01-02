import type { Section } from './storyChapters';

const pilgrimage = [
  '8-5-1-before','8-5-1-after','8-5-2-before','8-5-3-before','8-5-4-before',
  '8-5-5-after','8-5-6-before','8-5-7-before','8-5-7-after','8-5-8-before',
  '8-5-9-before','8-5-11-before','8-5-11-after','8-5-12-before','8-5-12-after',
  '8-5-13-before','8-5-14-before','8-5-14-after','8-5-14',
];

/** External collaboration scripts with verified reader addresses. */
export function externalStoryDestination(id:string, part?:Section) {
  if (!part) return;
  const [index, code, , tag] = part;
  if (id === 'limbus_pilgrimage' && Number.isSafeInteger(index) && index >= 0 && index < pilgrimage.length &&
      /^8\.5-\d+$/.test(code) && pilgrimage[index] === [code.replace('.', '-'), tag].filter(Boolean).join('-')) {
    return { href:'https://arknights.timo.beer/side/pilgrimage-of-compassion/' + pilgrimage[index] };
  }
}

import { relatedOperatorName } from './relatedLinks';

/** The original module catalogue reused the base Caster's name for
 * two other Amiya forms. Keep its module suffix and URL untouched. */
export function storyModuleTitle(id:string, title:string) {
  if (id !== 'uniequip_002_amiya2' && id !== 'uniequip_002_amiya3') return title;
  const name = relatedOperatorName(id);
  return name ? title.replace(/^Amiya \(Caster\)(?=, )/, name) : title;
}

import albums from '@/data/endfield-albums.json';
import data from '@/data/endfield-tier-list.json';
import { encodeAssetPath } from '@/lib/assets/assetUrl';
import { readOperators } from './catalogue';
import { readReference } from './reference';
import { actorPack } from './records';
import { operatorPath } from './operators';
import { archiveSections as sections } from './archive';

export function featuredAlbums() {
  return albums.map(({ albumId, albumName, coverFilename }) => ({
    name: albumName, href: `/music/discover?facet=album%3A${encodeURIComponent(albumId)}`, type: 'Music',
    image: encodeAssetPath(`/album-covers/${coverFilename}`),
  })).reverse();
}

/** `type` is the record's kind (the chip); `owner` is what it belongs to, under its name. */
export interface Destination { href: string; image: string; name: string; type: string; owner?: string }

// Built once alongside the static image catalogue and requested only when the search dialog opens.
export function searchIndex(): Destination[] {
  const reference = readReference();
  const operators = readOperators().flatMap(({ id, name, image, details }) => {
    const href = operatorPath(name);
    const voices = Object.entries(reference?.operators[id]?.voices ?? {});
    return [
      { href, name, image, type: 'Operator' },
      ...details.skills.map(skill => ({ href: `${href}?skill=${skill.kind}`, name: skill.name, image, type: 'Skill', owner: name })),
      ...voices.filter(([, actor]) => !!actor).map(([language, actor]) => ({
        href: `${href}?voice=${actorPack(language)}#voiceLines`, name: actor, image, type: 'Voice actor', owner: `${name} · ${language}`,
      })),
    ];
  });
  const weapons = (reference?.weapons ?? []).map(({ id, name, image }) => ({
    name, href: `/weapons?item=${encodeURIComponent(id)}`, type: 'Weapon', image: encodeAssetPath(image),
  }));
  const archive = (Object.keys(sections) as (keyof typeof sections)[]).flatMap(section =>
    data[section].map(({ name, id, image }) => ({
      href: `/archive?section=${section}&item=${encodeURIComponent(id)}`, name,
      image: encodeAssetPath(image), type: section === 'maps' ? 'Map art' : sections[section],
    })));
  const map = {
    name: 'Interactive map', type: 'Maps', href: '/archive?section=maps', image: encodeAssetPath(data.maps[0].image),
  };
  return [...operators, ...weapons, ...featuredAlbums(), map, ...archive];
}

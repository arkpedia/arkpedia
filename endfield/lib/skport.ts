// Only these public SKPORT pages can be embedded. Never use a URL from the query.
export const skportTools = [
  {
    key: 'guides', label: 'Guides', title: 'SKPORT operator guides',
    href: '/skport', url: 'https://wiki.skport.com/endfield/catalog?mainTypeId=2&subTypeId=10&header=0',
    detail: 'Operator builds and gear',
  },
  {
    key: 'builds', label: 'Builds & teams', title: 'SKPORT tools · Builds & teams',
    href: '/skport?tool=builds', url: 'https://game.skport.com/tools/endfield/smart-build-guide?header=0&routeId=1',
    detail: 'Smart Build Guides, Team Picks and Progression Calculator',
  },
  {
    key: 'calendar', label: 'Calendar', title: 'SKPORT version calendar',
    href: '/skport?tool=calendar', url: 'https://www.skport.com/game/endfield/calendar?header=0',
    detail: 'Events and version schedule',
  },
  {
    key: 'wiki', label: 'Wiki', title: 'SKPORT Wiki',
    href: '/skport?tool=wiki', url: 'https://wiki.skport.com/endfield?header=0',
    detail: 'Endfield database',
  },
] as const;

export const skportMap = {
  key: 'map', title: 'Interactive Endfield map and markers on SKPORT',
  url: 'https://game.skport.com/map/endfield?hg_media=skport&hg_link_campaign=tools',
} as const;

export function selectedTool(key: string | string[] | undefined) {
  return skportTools.find(tool => tool.key === key) ?? skportTools[0];
}

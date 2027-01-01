import links from '@/.cache/story-supplement/related-links.json';

// The content seed verifies the owners, available sections and actual page
// names. Never guess a route from chapter copy or a localized name.
function lookup<T>(records: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(records, key) ? records[key] : undefined;
}

export const relatedOperatorName = (id: string) => lookup<string>(links.operators, id);
export const relatedEventName = (id: string) => lookup<string>(links.events, id);
type Reference = { name: string; pvs: boolean; medals: boolean };
export const eventReferences = (id: string) => lookup<Reference>(links.references, id);
export const furnitureEvents = (theme: string) => lookup<string[]>(links.themes, theme) ?? [];
export const eventPanelHref = (name: string, panel: 'furniture' | 'pvs' | 'medals') =>
  '/events/' + encodeURIComponent(name) + '#' + panel;
export const furnitureEventHref = (name: string) => eventPanelHref(name, 'furniture');

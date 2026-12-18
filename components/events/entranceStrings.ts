import { defineText } from '@/lib/i18n/siteText';

// The transition can start from any page. Its controls need only these three labels.
export const ENTRANCE_TEXT = defineText('events', 'Events', {
  'entrance.opening': 'Opening {event}',
  'entrance.label': 'Event entrance',
  'entrance.skip': 'Skip intro',
});

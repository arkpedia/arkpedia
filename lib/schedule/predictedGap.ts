import { getCalendarEvents } from '@/lib/schedule/globalEvidenceServer';
import { localizationGapDays, type GapEvent } from './localizationGap';

/** Days Global trails CN, measured from these records' recent confirmed CN→Global pairs
 * (./localizationGap). Every projection of a CN-only event or banner uses it, so they all
 * move together when a content release dates another event on Global. Server-side only: it
 * reads every event record. */
export const PREDICTED_GAP_DAYS = localizationGapDays(getCalendarEvents() as GapEvent[]);

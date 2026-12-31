import type { TerraFind } from '@/lib/story/terraFind';
import { findsA } from '@/lib/story/terraFindsA';
import { findsB } from '@/lib/story/terraFindsB';
import { findsC } from '@/lib/story/terraFindsC';
import { navisDetails, navisId, navisParts } from './terraNavisDetails';

// Imported by the on-demand inspector, never by the world map.
const catalogue: Record<string, TerraFind[]> = { ...findsA, ...findsB, ...findsC };

export interface ModelDetails {
  parts: string[];
  notes: Record<string, Omit<TerraFind, 'x' | 'y'> & { alt?: string }>;
  finds?: TerraFind[];
  initial: string;
}

export interface DetailSelection extends ModelDetails {
  selected: string;
  choose: (id: string) => void;
  highlight: (id?: string) => void;
}

export function modelDetails(id: string): ModelDetails | undefined {
  if (id === navisId) return { parts: navisParts, notes: navisDetails, initial: 'ship' };
  const finds = catalogue[id];
  if (!finds?.length) return;
  const notes = Object.fromEntries(finds.entries());
  return { parts: Object.keys(notes), notes, finds, initial: '0' };
}

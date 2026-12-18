import type { ReactNode } from 'react';
import EditionSwitch from '@/components/edition/EditionSwitch';
import GameIcon from './GameIcon';
import doctor from '@/components/edition/art/doctor-peek.webp';

// This edition is English-only, like the rest of its chrome.
const text = {
  status: 'Alpha',
  labelTitle: 'Arkpedia Endfield is in alpha. Press to meet the Doctor',
  bubble: 'Arknights?',
  go: 'Switch to Arkpedia for Arknights',
};

/** The Endfield brand with its game subtitle: the Doctor peeks out, a link back to Arkpedia. */
export default function EndfieldEditionSwitch({ place, children }: { place?: 'bar' | 'drawer'; children: ReactNode }) {
  return <EditionSwitch edition="endfield" place={place} emblem={<GameIcon kind="brand" value="endfield" />} mascot={doctor} mascotAlt="The Doctor" text={text}>{children}</EditionSwitch>;
}

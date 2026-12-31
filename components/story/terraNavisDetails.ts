import type { NavisPart } from '@/lib/story/terraNavis';

export const navisId = 'stultifera-navis';
export const navisParts: NavisPart[] = ['eye', 'lantern', 'ship', 'glass'];

// Use a named frame, never its position in the gallery. Each note describes
// the setting without revealing the outcome of the corresponding scene.
export const navisDetails = {
  eye: {
    label: 'Lighthouse', title: 'Eye of Iberia', stage: 'SN-ST-4 · SN-2 After',
    image: '27_g19_lighthouse_front.png', alt: 'Waves breaking at the foot of the Eye of Iberia',
    lore: 'Fifty nautical miles off Gran Faro, this lighthouse could locate the Stultifera Navis at sea.',
  },
  lantern: {
    label: 'Lantern', title: 'Burning lantern', stage: 'SN-10 Before',
    image: '27_i31.png', alt: 'Dario holds a glowing lantern aloft amid the flames',
    lore: 'Sword and lantern in hand, High Inquisitor Dario stands guard at the foot of the lighthouse.',
  },
  ship: {
    label: 'Flagship', title: 'Golden flagship', stage: 'SN-6 Before',
    image: '27_g21_goldenboat_deck.png', alt: 'The gilded deck of the Stultifera Navis',
    lore: 'Iberia’s “Ship of Fools” was a floating palace that carried scholars and soldiers.',
  },
  glass: {
    label: 'Glass', title: 'Glass domes', stage: 'SN-ST-8 · SN-ST-10',
    image: '27_g22_goldenboat_hall.png', alt: 'The domed hall aboard the Stultifera Navis',
    lore: 'Originium and Ægir engineering meet in the dome. Its glass echoes the light in the hall.',
  },
};

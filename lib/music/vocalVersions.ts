/**
 * The two Perish in Frost recordings share their opening and title. Keep their
 * playback IDs distinct. Never infer an answer group from a shared title alone.
 * MSR calls the KIYO recording "Fleeting Wish (Monster Siren Records)".
 */
const fleetingWish = {
  title: 'Fleeting Wish',
  aliases: ['Fleeting Wish (Monster Siren Records)', 'Fleeting Wish (CN)', 'Fleeting Wish (JP)'],
};

export function vocalVersion(id: string) {
  switch (id) {
    case '514546':
    case '9fvhb933ZUE':
      return { ...fleetingWish, label: 'Fleeting Wish (CN)' };
    case '048703':
    case 'ZIOtQKP4SE0':
      return { ...fleetingWish, label: 'Fleeting Wish (JP)' };
    default:
      return null;
  }
}

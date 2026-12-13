// As in native story dialogue, the reader has no player name. Use the game's
// title in the text's language, independent of account or voice-pack settings.
const doctor: Record<string, string> = {
  en: 'Doctor', ja: 'ドクター', ko: '박사', 'zh-CN': '博士', 'zh-TW': '博士',
  de: 'Doktor', fr: 'Docteur', es: 'Doctor', it: 'Dottore', ru: 'Доктор',
  'pt-BR': 'Doutor', 'pt-PT': 'Doutor', hi: 'डॉक्टर', id: 'Dokter',
  ms: 'Doktor', th: 'ด็อกเตอร์', vi: 'Tiến sĩ',
};

// The renderer and the translation lookup must recognize exactly the same
// delimiters. Game terms such as <Substitute> are literal, visible text.
export const operatorEmphasis = /(<\/?i>)/gi;

// Arene calls the Doctor “Professor”. Preserve that form and Russian case endings.
const explicitTitle = /(Prof(?:essore?|esor|esseur)?|проф(?:ессор)?|प्रोफेसर|Giáo sư|доктор(?:а|у|ом|е))\.*[ \t]*\{@nickname\}|\{@nickname\}[ \t]*(老師|老师|先生|선생님)/giu;

// Some records include Dr. before the token. Chinese and Korean often put
// the title after it. Match only titles directly attached to a substitution.
const address = /(?:(?:Dr|Doctor|Dokt[oe]r|Doutor|Docteur|Dott(?:ore?)?|Д-р|Др|Доктор|डॉक्टर|डॉ|ด็อกเตอร์|ดอเตอร์|Tiến sĩ|Bác sĩ|ドクター|博士|박사)[.।]*[ \t]*)?\{@nickname\}(?:[ \t]*(?:博士|박사|ドクター))?/giu;

// Untranslated files for operators released only in China may still be Chinese.
export function operatorSourceLanguage(text: string) {
  return /\p{Script=Han}/u.test(text) ? 'zh-CN' : 'en';
}

export function operatorAddress(text: string, lang?: string): string {
  if (!text.includes('{@nickname}')) return text;
  const sourceLang = lang ?? operatorSourceLanguage(text);
  const title = doctor[sourceLang] ?? doctor.en;
  return text.replace(explicitTitle, '$1$2').replace(address, title);
}

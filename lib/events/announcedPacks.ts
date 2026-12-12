import type { GameServer } from '@/lib/time/servers.mjs';
import type { CosmeticEventExtras } from './cosmeticPreviews';

// The same three offers, published separately for each server. Keep the canonical
// pack and item keys for tickets, previews and editorial notes. Only display names
// follow the reader’s language. Sale dates and links follow the selected server.
const notices = {
  en: 'https://www.arknights.global/news/5332',
  jp: 'https://www.arknights.jp/news/5331',
  kr: 'https://ark-kr-static-online-1300509597.yo-star.com/announce/Android/announcement/1435.html',
};
const labels: Record<string, { ja: string; ko: string }> = {
  "Friendship Knights Pack": { ja: "友情の騎士パック", ko: "우정의 기사 팩" },
  "Magic Guardian Pack": { ja: "魔法の護衛パック", ko: "마법의 수호자 팩" },
  "Genuine Friendship Pack": { ja: "真の友情パック", ko: "진정한 마법의 우정 팩" },
  "Icon 'Stoic Młynar'": { ja: "プロファイルアイコン「『忍耐強きムリナール』」", ko: "프로필 '과묵한 무에나'" },
  "Icon 'Radiant Nearl'": { ja: "プロファイルアイコン「『輝けるニアール』」", ko: "프로필 '찬란한 니어'" },
  "Icon 'Sparkling Blemishine'": { ja: "プロファイルアイコン「『きらめくブレミシャイン』」", ko: "프로필 '빛나는 블레미샤인'" },
  "Icon 'Whislash Zofia'": { ja: "プロファイルアイコン「『ウィスラッシュ・ゾフィア』」", ko: "프로필 '위슬래시 조피아'" },
  "Icon 'Red Sand Narantuya'": { ja: "プロファイルアイコン「『赤砂のナラントゥヤ』」", ko: "프로필 '붉은 모래 나란투야'" },
  "Icon 'Unyielding Grani'": { ja: "プロファイルアイコン「『不屈のグラニ』」", ko: "프로필 '불굴의 그라니'" },
  "Icon 'Forest Meteor'": { ja: "プロファイルアイコン「『森のメテオ』」", ko: "프로필 '숲속의 메테오'" },
  "Icon 'Aerial Blaster'": { ja: "プロファイルアイコン「『空中大爆破』」", ko: "프로필 '에어리얼 블래스터'" },
  "Themed Background 'Golden Oak Library'": { ja: "ホーム背景「ゴールデン・オーク・ライブラリー」", ko: "테마 배경 [골든 오크 도서관]" },
  "Profile Theme 'Besties Photo'": { ja: "プロファイルテーマ「思い出の写真」", ko: "명함 테마 [단체 사진]" },
  "Player 'Pinkie Pie's Music Player'": { ja: "レコードプレーヤー「ピンキーパイのプレーヤー」", ko: "플레이어 [핑키 파이의 뮤직 플레이어]" },
};

export function announcedPackName(source: string, key: string, lang: string): string | null {
  if ((lang !== 'ja' && lang !== 'ko') || !Object.values(notices).includes(source)) return null;
  return Object.hasOwn(labels, key) ? labels[key][lang] : null;
}

type Group = CosmeticEventExtras['packs'][number];
export function packNotice(source: string, region?: string): string {
  if (source !== notices.en) return source;
  return region === 'JP' ? notices.jp : region === 'KR' ? notices.kr : source;
}

export function regionalPackOffer(group: Group, server: GameServer): Group {
  if ((server !== 'jp' && server !== 'kr') || group.source !== notices.en || group.region === 'CN'
    || !group.packs.length || !group.packs.every(pack => Object.hasOwn(labels, pack.name))) return group;
  const region = server.toUpperCase();
  return { ...group, region, source: packNotice(group.source, region), packs: group.packs.map(pack => ({
    ...pack, region, start: '2026-12-17T07:00:00.000Z', end: '2027-01-06T19:00:00.000Z',
  })) };
}

/** The sign-in finishes before the offers do. A Global notice includes UTC-7 times,
 * so a JP or KR reader needs the corresponding in-game notice and reset time. */
export function regionalRewardNotice(notice: CosmeticEventExtras['notices'][number], server: GameServer) {
  if (notice.source !== notices.en || notice.title !== '[ARKNIGHTS X MY LITTLE PONY] FRIENDSHIP SIGN-IN COLLAB EVENT OPEN') return notice;
  if (server === 'jp') return {
    title: 'コラボキャンペーン「魔法と友情」', source: notices.jp,
    lines: ['2026年12月17日 16:00 ～ 12月27日 3:59（日本時間）', '期間中にログインすると、家具「友情の日記」「友情の黒板」や育成素材などを入手できます。'],
  };
  if (server === 'kr') return {
    title: '우정은 마법', source: notices.kr,
    lines: ['2026년 12월 17일 16:00 ~ 12월 27일 03:59 (한국 시간)', '기간 중 로그인하면 콜라보 가구 [우정 일기], [우정 게시판]과 육성 재료 등을 받을 수 있습니다.'],
  };
  return notice;
}

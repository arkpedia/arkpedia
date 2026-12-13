export const UPDATE_IMAGE_LIMIT = 300 * 1024;
export const UPDATE_IMAGE_COUNT = 2;
export const UPDATE_TITLE_LENGTH = 100;
export const UPDATE_BODY_LENGTH = 2400;

export interface UpdateImage {
  src: string;
  alt: string;
  altLang?: string;
  device: 'all' | 'desktop' | 'mobile';
}

export interface UpdateContent {
  title: string;
  body: string;
  bodyLang?: string;
  major: boolean;
  images: UpdateImage[];
}

export interface SiteUpdate extends UpdateContent {
  id: string;
  publishedAt: number;
  titleLang?: string;
  /** Source revision only. The full English text stays on the server. */
  translationKeys?: { title: string; body: string };
}

export interface UpdateDraft extends UpdateContent {
  id: string;
  revision: number;
  publishedAt: number | null;
}

export type UpdateListItem = Pick<UpdateDraft, 'id' | 'title' | 'publishedAt'>;

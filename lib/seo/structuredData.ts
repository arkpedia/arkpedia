import { canonicalUrl, SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN } from './site';

export type JsonLdObject = Record<string, unknown>;

export interface BreadcrumbItem {
  name: string;
  path: string;
}

/** Escape `<` as `\u003c` so embedded JSON-LD can never terminate its `<script>` element. */
export function serializeJsonLd(data: JsonLdObject | readonly JsonLdObject[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function absoluteImageUrl(image: string | null | undefined): string | null {
  if (!image) return null;
  if (/^https?:\/\//.test(image)) return image;
  if (image.startsWith('/')) return `${SITE_ORIGIN}${image}`;
  return null;
}

export function websiteJsonLd(): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: canonicalUrl('/'),
    description: SITE_DESCRIPTION,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_ORIGIN}/search?s={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbJsonLd(items: readonly BreadcrumbItem[]): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((entry, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: entry.name,
      item: canonicalUrl(entry.path),
    })),
  };
}

function webPageJsonLd(
  breadcrumbs: readonly BreadcrumbItem[],
  { name, description, path, image }: { name: string; description: string; path: string; image?: string | null },
): JsonLdObject[] {
  const imageUrl = absoluteImageUrl(image);
  return [
    breadcrumbJsonLd(breadcrumbs),
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name,
      description,
      url: canonicalUrl(path),
      ...(imageUrl ? { primaryImageOfPage: { '@type': 'ImageObject', url: imageUrl } } : {}),
      isPartOf: {
        '@type': 'WebSite',
        name: SITE_NAME,
        url: canonicalUrl('/'),
      },
    },
  ];
}

export function operatorJsonLd(input: { name: string; description: string; path: string; image?: string | null }): JsonLdObject[] {
  return webPageJsonLd(
    [{ name: 'Home', path: '/' }, { name: 'Operators', path: '/operators' }, { name: input.name, path: input.path }],
    input,
  );
}

export function eventJsonLd(input: { name: string; description: string; path: string; image?: string | null }): JsonLdObject[] {
  return webPageJsonLd(
    [{ name: 'Home', path: '/' }, { name: 'Schedule', path: '/schedule' }, { name: input.name, path: input.path }],
    input,
  );
}

export function gameModeJsonLd(input: { name: string; description: string; path: string; image?: string | null }): JsonLdObject[] {
  const breadcrumbs: BreadcrumbItem[] = input.path === '/game-modes'
    ? [{ name: 'Home', path: '/' }, { name: input.name, path: input.path }]
    : [{ name: 'Home', path: '/' }, { name: 'Game Modes', path: '/game-modes' }, { name: input.name, path: input.path }];
  return webPageJsonLd(breadcrumbs, input);
}

export function toolJsonLd(input: { name: string; description: string; path: string; image?: string | null }): JsonLdObject[] {
  return webPageJsonLd(
    [{ name: 'Home', path: '/' }, { name: input.name, path: input.path }],
    input,
  );
}

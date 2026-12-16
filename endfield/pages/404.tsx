import Head from 'next/head';
import Link from 'next/link';
import ErrorScreen from '@/components/errors/ErrorScreen';
import PageHeader from '@/components/ui/PageHeader';

const places = [
  { href: '/operators', title: 'Operators', description: 'Stats, skills, files and voice lines.' },
  ...(process.env.NEXT_PUBLIC_ENDFIELD_REFERENCE ? [{ href: '/weapons', title: 'Weapons', description: 'Stats and skills of every weapon.' }] : []),
  { href: '/news', title: 'News', description: 'Official announcements, notices and events.' },
  { href: '/archive', title: 'Archive', description: 'Versions, story art, bosses, game modes and maps.' },
];

export default function Missing() {
  return <>
    <Head><title>Page unavailable | Endfield | Arkpedia</title></Head>
    <PageHeader eyebrow="Endfield // 404" title="Page not found" sub="Nothing lives at this address. It may have moved, or the link may be mistyped." />
    <main id="main">
      <ErrorScreen status="404"
        lead="Check the address for a typo, or carry on from one of the pages below."
        actions={<Link prefetch={false} className="btn primary btn-sm" href="/">Home</Link>}
        routesHeading="Quick navigation" routesLabel="Where to go instead" routes={places} />
    </main>
  </>;
}

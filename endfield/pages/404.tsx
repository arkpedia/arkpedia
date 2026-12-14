import Head from 'next/head';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';

export default function Missing() {
  return <>
    <Head><title>Page unavailable | Endfield | Arkpedia</title></Head>
    <PageHeader eyebrow="Endfield // 404" title="Page not found" />
    <main id="main" className="error-page-links">
      <Link className="ghost" href="/">Home</Link>
      <Link className="ghost" href="/operators">Operators</Link>
    </main>
  </>;
}

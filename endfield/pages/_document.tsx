import { Head, Html, Main, NextScript } from 'next/document';
import { THEME_COLOR } from '../lib/theme';
import { hasEmblem } from '../components/GameIcon';

export default function Document() {
  return <Html lang="en" data-edition="endfield">
    <Head>
      <link rel="icon" type="image/webp" href={hasEmblem ? '/endfield/icon/brand-endfield.webp' : '/essential-icons/Arkpedia.webp'} />
      <meta name="theme-color" content={THEME_COLOR.dark} />
      <script dangerouslySetInnerHTML={{ __html: `try {
        if (localStorage.getItem('theme') === 'light') {
          document.documentElement.dataset.theme = 'light';
          document.querySelector('meta[name="theme-color"]').content = ${JSON.stringify(THEME_COLOR.light)};
        }
      } catch {}` }} />
    </Head>
    <body><Main /><NextScript /></body>
  </Html>;
}

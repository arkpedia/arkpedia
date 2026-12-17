import { useEffect, useRef, useState } from 'react';
import OperatorVoiceLines from '@/components/operators/OperatorVoiceLines';
import OperatorFilesPanel from '@/components/operators/OperatorFilesPanel';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { SITE_EDITION } from '@/lib/edition/editions';
import { operatorStoryLookups } from '@/lib/i18n/useOperatorStory';
import type { Captions, OperatorRecord, voiceCatalogue } from '../lib/records';
import styles from './Operator.module.css';

// The Endfield site stages a file per language; the main app answers from the live release.
const captionsUrl = (id: string, locale: string) => SITE_EDITION === 'endfield'
  ? `/endfield/captions/${id}-${locale}.json` : `/api/endfield/captions?id=${encodeURIComponent(id)}&locale=${locale}`;

const story = operatorStoryLookups(null);

export function Files({ files }: Pick<OperatorRecord, 'files'>) {
  return <OperatorFilesPanel story={story} unlock={text => text}
    files={files.map(file => ({ section: file.title, description: file.text, unlock: file.unlock }))} />;
}

interface VoiceProps {
  id: string;
  catalogue: ReturnType<typeof voiceCatalogue>;
  source?: string;
  request?: { id: string; request: number };
}

export function VoiceLines({ id, catalogue, source, request }: VoiceProps) {
  const [locale, setLocale] = useState('en');
  const [captions, setCaptions] = useState<Captions>();
  useEffect(() => {
    if (!['jp', 'cn', 'kr'].includes(locale)) return;
    const abort = new AbortController();
    fetch(captionsUrl(id, locale), { signal: abort.signal }).then(async response => {
      if (!response.ok) return;
      const result: Captions = await response.json();
      if (!abort.signal.aborted) setCaptions(result);
    }).catch(() => { /* The complete English transcript remains available offline. */ });
    return () => abort.abort();
  }, [id, locale]);
  const ref = useRef<HTMLDivElement>(null);
  // A voice line stops when the reader leaves the record. Nothing else plays here: the site has no
  // music player since 2026-12-15.
  useEffect(() => {
    const element = ref.current?.querySelector('audio');
    return () => element?.pause();
  }, []);
  return <div className={styles.voices} ref={ref}>
    {source?.startsWith('https://endfield.wiki.gg/wiki/') && <a className={styles.source} href={source} target="_blank" rel="noreferrer">
      Audio via Endfield Wiki <ExternalLinkIcon />
    </a>}
    <OperatorVoiceLines {...catalogue} story={story} packRequest={request} onPackChange={setLocale}
      secondaryTranscript={(line, pack) => {
        if (!captions || captions.code.toLowerCase() !== pack.id) return null;
        const text = captions.lines[line.id];
        return text ? { text, lang: { JP: 'ja', KR: 'ko', CN: 'zh-CN' }[captions.code] } : null;
      }} />
  </div>;
}

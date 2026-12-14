import { useEffect, useRef, useState } from 'react';
import OperatorVoiceLines from '@/components/operators/OperatorVoiceLines';
import OperatorFilesPanel from '@/components/operators/OperatorFilesPanel';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { operatorStoryLookups } from '@/lib/i18n/useOperatorStory';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { MAIN_AUDIO_START } from '@/lib/music/pageMusic';
import type { Captions, OperatorRecord, voiceCatalogue } from '../lib/records';
import styles from './Operator.module.css';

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
    fetch(`/endfield/captions/${id}-${locale}.json`, { signal: abort.signal }).then(async response => {
      if (!response.ok) return;
      const result: Captions = await response.json();
      if (!abort.signal.aborted) setCaptions(result);
    }).catch(() => { /* The complete English transcript remains available offline. */ });
    return () => abort.abort();
  }, [id, locale]);
  const ref = useRef<HTMLDivElement>(null);
  const { pausePlayback } = useMusicPlayer();
  useEffect(() => {
    const element = ref.current?.querySelector('audio');
    const pause = () => element?.pause();
    window.addEventListener(MAIN_AUDIO_START, pause);
    return () => {
      window.removeEventListener(MAIN_AUDIO_START, pause);
      pause();
    };
  }, []);
  return <div className={styles.voices} ref={ref} onPlayCapture={pausePlayback}>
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

import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { StoryLine } from '@/lib/story/nativeStory';
import { doctorLines, doctorName, type DoctorMarkers } from '@/lib/story/storyDoctor';
import { readDoctorName, saveDoctorName, subscribeDoctorName } from '@/lib/story/storyDoctorStorage';
import { STORY_TEXT } from './strings';

// Local immutable coordinates generated alongside the EN reader package.
const markers:DoctorMarkers = require('@/lib/story/storyDoctorData.json');

export function useDoctorName() {
  return useSyncExternalStore(subscribeDoctorName, readDoctorName, () => '');
}

export function useDoctorLines<T extends StoryLine[] | null | undefined>(lines:T, id:string, part:number):T {
  const name = useDoctorName();
  return useMemo(() => lines ? doctorLines(lines, id, part, name, markers) : lines, [lines, id, part, name]) as T;
}

export function resetStoryDoctor() {
  saveDoctorName('');
}

export function StoryDoctorSetting({ className }: { className?:string }) {
  const t = useSiteText(STORY_TEXT);
  const hint = useId();
  const name = useDoctorName();
  const [draft, setDraft] = useState<string>();
  const value = draft ?? name;
  const invalid = doctorName(value) === null;
  return <>
    <label className={className}>
      <span>{t('reader.doctorName')}</span>
      <input type="text" className="text-input" autoComplete="off" autoCapitalize="off" spellCheck={false} value={value}
        aria-invalid={invalid} aria-describedby={hint}
        onChange={event => {
          const input = event.currentTarget.value;
          setDraft(input);
          if (!(event.nativeEvent as InputEvent).isComposing) saveDoctorName(input);
        }}
        onCompositionEnd={event => saveDoctorName(event.currentTarget.value)}
        onBlur={() => setDraft(undefined)} />
    </label>
    <p id={hint} aria-live="polite">{t(invalid ? 'reader.doctorInvalid' : 'reader.doctorHint')}</p>
  </>;
}

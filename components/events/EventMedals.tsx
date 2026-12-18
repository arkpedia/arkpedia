import { ContentImg } from '@/components/content/ContentImage';
import { SetArtwork, useOfficialMedalText } from '@/components/account/MedalArtwork';
import { medalWords } from '@/lib/account/officialMedalText';
import type { EventMedals as EventMedalData } from '@/lib/events/eventMedals';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';

export default function EventMedals({ data }: { data: EventMedalData }) {
  const text = useSiteText(EVENT_TEXT);
  const official = useOfficialMedalText();
  const { set, medals, sourceLanguage = 'en' } = data;
  const byId = new Map(medals.map(m => [m.id, m]));
  const setTitle = set && medalWords(official?.sets, set.id)?.name;
  const members = set ? set.medals.map(id => byId.get(id)!) : medals.filter(m => !m.origin);
  const list = <ul className="event-medal-list">
    {members.map(medal => {
      const words = medalWords(official?.medals, medal.id);
      const trimmed = medal.advanced && byId.get(medal.advanced);
      const trimWords = trimmed && medalWords(official?.medals, trimmed.id);
      const icon = (trimmed && trimmed.icon) || medal.icon;
      return <li key={medal.id}>
        {icon && <ContentImg src={icon} width={56} height={60} alt="" />}
        <div>
          <strong lang={words?.name ? official?.lang : sourceLanguage}>{words?.name ?? medal.name}</strong>
          <p className="hint" lang={words?.requirement || (!medal.requirement && words?.description) ? official?.lang : sourceLanguage}>
            {words?.requirement || medal.requirement || words?.description || medal.description}
          </p>
          {trimmed && trimmed.requirement && <p className="hint">
            <strong>{text('medals.trim')}</strong>{' '}
            <span lang={trimWords && trimWords.requirement ? official?.lang : sourceLanguage}>{(trimWords && trimWords.requirement) || trimmed.requirement}</span>
          </p>}
        </div>
      </li>;
    })}
  </ul>;

  return <section id="event-section-panel-medals" data-event-section="medals" className="op-section">
    <div className="panel event-section-card artwork-glass">
      <div className="event-section-head">
        <h3 className="entity-title entity-title-name" lang={setTitle ? official?.lang : set ? sourceLanguage : undefined}>{setTitle ?? set?.name ?? text('section.medals')}</h3>
        {sourceLanguage === 'zh-CN' && <span className="hint">{text('medals.cn')}</span>}
      </div>
      {set ? <>
        <SetArtwork key={set.id} set={set} medals={byId} preview sourceLanguage={sourceLanguage} official={official} />
        <details className="event-medal-requirements">
          <summary>{text('medals.requirements')}</summary>
          {list}
        </details>
      </> : list}
    </div>
  </section>;
}

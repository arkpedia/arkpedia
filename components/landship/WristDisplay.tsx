import { ContentArt } from '@/components/content/ContentImage'
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText'
import { WRIST_TEXT } from './WristStrings'
import { useEffect, useRef, useState } from 'react'
import { events } from './WristEvents'
import { lobbyPages } from './WristLobbyPages'
import WristProjector from './WristProjector'
import script from './WristPrologue.json'
import styles from './WristDisplay.module.css'

const bridgeModules = {
  operators: { icon: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21v-3q0-4 8-4t8 4v3Z' },
  story: { icon: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15' },
  schedule: { icon: 'M3 6h18v15H3zM7 3v6m10-6v6M3 11h18m-15 4h5m2 0h5' },
}
const modules = {
  ...bridgeModules,
  gacha: { icon: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4ZM15 7v3m0 4v3' },
  skins: { icon: 'M8 3a4 4 0 0 0 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5Z' },
  farming: { icon: 'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10M8 5l9 5' },
  community: { icon: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20' },
  lootbar: { icon: 'M3 9h18v4H3ZM5 13v8h14v-8M12 9v12M12 9Q3 9 6 4q4-4 6 5 2-9 6-5 3 5-6 5' },
}
export type WristModule = keyof typeof modules
type Props = {
  module: WristModule
  onClose: () => void
  onModule: (next: WristModule) => void
  lobby?: boolean
  operatorIndex?: number
}

function Dial() {
  return <svg className={styles.dial} aria-hidden viewBox="-300 -300 600 600" fill="none" stroke="currentColor">
    <circle r="295" strokeWidth=".75" opacity=".5"/>
    <circle r="290" strokeWidth="3" strokeDasharray="3 14" opacity=".85"/>
    <circle r="269" strokeWidth="1" opacity=".95"/>
    <circle r="264" strokeWidth="8" strokeDasharray="1 9" opacity=".6"/>
    <circle r="254" strokeWidth=".6"/>
    <g data-wrist-part="scan">
      <circle r="282" strokeDasharray="232 39 23 9 62 78" strokeWidth="6"/>
      <circle r="276" strokeDasharray="71 147 33 18 1 19" strokeWidth="2"/>
    </g>
    {Array.from({length:12},(_,i) => <g key={i} transform={`rotate(${i*30})`}>
      <path d="M0-299V-278" strokeWidth="2"/>
      <path d="M-6-269h12L0-259Z" fill="currentColor" stroke="none"/>
    </g>)}
    <path d="M-245 0h21M245 0h-21M-238-6v12m476-12v12" strokeWidth="2"/>
  </svg>
}

// Prologue, Part 1. Source main_0/0, story-reader revision 40b8daff.
// Choices precede branch markers in the script. Rejoin after each reply.
const replies: Record<number, number[]> = {54:[56],60:[62],68:[70,74,79],87:[89],92:[94],130:[132,132,132]}
function Story({line, advance}:{ line:number; advance:(next:number)=>void }) {
  const t = useSiteText(WRIST_TEXT)
  const {speaker,text}=script[line]
  return <>
    <div className={styles.storyArt} />
    {speaker==='Amiya' && <div className={styles.speakerArt} />}
    <div className={styles.chapter}>{t('chapter')}</div>
    <div className={styles.reading} aria-live="polite">
      <span>{speaker || t('location')}</span>
      {replies[line] ?
        text.split('\n').map((choice,i)=><button data-reply key={choice} onClick={()=>advance(replies[line][i])}>{choice.slice(3)}</button>) :
        <p>{text}</p>}
    </div>
  </>
}

// R001 from operators-5star/Amiya, Caster form.
function operatorFiles(t: SiteText<typeof WRIST_TEXT.messages>) {
  return [
    { label:t('profile'), fields:[[t('class'),'Core Caster'],[t('birthplace'),'Rim Billiton'],[t('experience'),'3 years'],[t('birthday'),'December 23']] },
    { label:t('assessment'), fields:[[t('tactics'),t('excellent')],[t('mobility'),t('standard')],[t('combat'),t('standard')],[t('endurance'),t('normal')]] },
    { label:t('skills'), fields:[['32 SP','Tactical Chant γ'],['100 SP','Spirit Burst'],['120 SP','Chimera']] },
  ]
}
function Operator({ index }: {index:number}) {
  const t = useSiteText(WRIST_TEXT)
  const file=operatorFiles(t)[index]
  return <>
    <div className={styles.portrait} />
    <div className={styles.file} aria-live="polite">
      <span>{t('faction')}</span>
      <h2 className="entity-title entity-title-name">{t('amiya')}</h2>
      <strong>★★★★★</strong>
      <h3>{file.label}</h3>
      <dl>{file.fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  </>
}

function Schedule({index}:{index:number}) {
  const t = useSiteText(WRIST_TEXT)
  const event=events[index]
  return <div className={styles.schedule} aria-live="polite">
    <span>{t('global', { detail: event.type })}</span>
    <h2 className="entity-title entity-title-name">{event.name}</h2>
    <ContentArt className={styles.poster} src={event.image} ownColors aria-hidden />
    <p>{event.start}　–　{event.end}</p>
    {event.shop && <small>{t('shop', { date: event.shop })}</small>}
  </div>
}

const positionKey = 'landship:prologue:1'

function recoverStory() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(positionKey) || 'null')
    if (Array.isArray(saved) && saved[0] === 0 && saved.every((line,i) =>
      Number.isInteger(line) && line >= 0 && line < script.length && (!i || line > saved[i-1]))) {
      return saved as number[]
    }
  } catch { /* Storage may be disabled. */ }
  return [0]
}

export default function WristDisplay({module: active,onClose,onModule,lobby,operatorIndex}:Props) {
  const t = useSiteText(WRIST_TEXT)
  const tabs = lobby ? modules : bridgeModules
  const dialog = useRef<HTMLDialogElement>(null)
  const [history,setHistory] = useState(recoverStory)
  useEffect(() => {
    try { sessionStorage.setItem(positionKey, JSON.stringify(history)) } catch { /* Keep reading in memory. */ }
  }, [history])
  const [pages,setPages] = useState({
    operators: operatorIndex ?? 0, schedule:0, skins:0, community:0, lootbar:0, farming:0, gacha:0,
  })
  const story = active==='story'
  const line=history[history.length-1]
  const page = story ? line : pages[active]
  const panel = lobby && active!=='story' && active!=='schedule' ? lobbyPages[active] : null
  const total = panel?.total ?? (story ? script.length : active==='operators' ? operatorFiles(t).length : events.length)
  const end = page===total-1
  const choose = story && !!replies[line]
  const advance = (next:number) => setHistory(past=>[...past,next])
  function step(direction:number) {
    if (!story) {
      setPages(prev=>({...prev,[active]:(prev[active]+direction+total)%total}))
    } else if (direction<0) {
      if (history.length>1) setHistory(past=>past.slice(0,-1))
    } else if (!choose) {
      if (end) setHistory([0])
      else advance([72,77,82].includes(line) ? 84 : line+1)
    }
  }
  // A choice can unmount the focused reply, or disable the Next button.
  // Keep keyboard navigation inside the terminal after either transition.
  useEffect(() => {
    const element = dialog.current
    if (!element?.open) return
    if (choose) element.querySelector<HTMLButtonElement>('[data-reply]')?.focus()
    else if (!element.contains(document.activeElement)) element.focus()
  },[choose, line])
  useEffect(()=>{
    const element=dialog.current!
    element.showModal()
    return () => element.close()
  },[])
  return <dialog data-wrist ref={dialog} data-lobby={lobby || undefined} className={styles.overlay} aria-label={t('title')}
    onCancel={e=>{e.preventDefault();onClose()}}
    onKeyDown={e=>{
      if (e.key==='ArrowRight' || e.key==='ArrowLeft') {
        e.preventDefault()
        step(e.key==='ArrowRight' ? 1 : -1)
      }
    }}>
    <div className={styles.hardware} aria-hidden>
      <WristProjector />
      <div data-wrist-part="light" className={styles.light} />
      <div data-wrist-part="beams" className={styles.beams} />
    </div>
    <div data-wrist-part="projection" className={styles.projection}>
      <Dial />
      <div data-wrist-part="screen" className={styles.screen} key={active}>
        {panel ? <panel.view key={page} index={page} /> : story ? <Story line={line} advance={advance}/> :
          active==='operators' ? <Operator index={page}/> : <Schedule index={page}/>}
      </div>
      <nav className={styles.tabs} aria-label={t('modules')}>
        {(Object.keys(tabs) as WristModule[]).map(key=>
          <button key={key} aria-pressed={active===key} onClick={()=>onModule(key)}>
            <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d={modules[key].icon}/>
            </svg>{t(key)}
          </button>)}
      </nav>
      <div className={styles.pager}>
        <output>{String(page+1).padStart(2,'0')} <i>/ {total}</i></output>
        <button disabled={choose} onClick={()=>step(1)}>
          {t(story && end ? 'restart' : 'next')}
          <svg aria-hidden viewBox="0 0 28 18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 9h25l-8-8m8 8-8 8"/></svg>
        </button>
        <button disabled={story && line===0} onClick={()=>step(-1)}>{t('previous')}</button>
      </div>
    </div>
    {story && line > 0 && !end &&
      <button className={styles.restart} onClick={()=>setHistory([0])}>
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12a8 8 0 1 0 2-5L3 10m0-7v7h7"/></svg>
        {t('restart')}
      </button>}
    <button className={styles.close} onClick={onClose}><kbd>ESC</kbd> {t(lobby ? 'returnLobby' : 'returnBridge')}</button>
  </dialog>
}

import { useState } from 'react'
import { operators, skins, campaigns, farming, directories, banners } from './WristLobby'
import { events } from './WristEvents'
import styles from './WristDisplay.module.css'

type Page = { index: number }

export function Personnel({ index }: Page) {
  const op = operators[index]
  const fields = [
    ['Class', op.branch],
    ['Birthplace', op.birthplace],
    ['Experience', op.experience],
    ['Birthday', op.birthday],
  ]
  return <>
    <div className={styles.portrait} style={{backgroundImage: `url("${op.image}")`}} />
    <div className={styles.file} aria-live="polite">
      <span>{op.id}　/　{op.faction}</span>
      <h2>{op.name}</h2>
      <strong>{'★'.repeat(op.rarity)}</strong>
      <h3>Profile</h3>
      <dl>{fields.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      )}</dl>
    </div>
  </>
}

export function Wardrobe({ index }: Page) {
  const [original, setOriginal] = useState(false)
  const skin = skins[index]
  const base = operators[index]
  return <>
    <div className={styles.portrait} style={{backgroundImage: `url("${original ? base.image : skin.image}")`}} />
    <div className={`${styles.file} ${styles.wardrobe}`} aria-live="polite">
      <span>{skin.model}</span>
      <h2>{original ? 'Standard' : skin.name}</h2>
      <h3>{original ? 'Base uniform' : skin.series}</h3>
      <p>{original ? base.branch : skin.source}</p>
      <p>{original ? base.faction : skin.cost}</p>
      <button onClick={() => setOriginal(!original)}>{original ? 'View skin' : 'View original'}</button>
    </div>
  </>
}

export function Headhunting({ index }: Page) {
  const banner = banners[index]
  return <div className={`${styles.schedule} ${styles.banner}`} aria-live="polite">
    <span>Global　/　{banner.date}</span>
    <h2>{banner.name}</h2>
    <div className={styles.poster} style={{backgroundImage: `url("${banner.image}")`}} />
    <p><b>6★</b> {banner.six}</p>
    <small><b>5★</b> {banner.five}</small>
  </div>
}

export function Community({ index }: Page) {
  const page = directories[index]
  return <div className={styles.directory} aria-live="polite">
    <svg aria-hidden viewBox="0 0 60 60" stroke="currentColor" strokeWidth="1.5" fill="none">
      <circle cx="30" cy="30" r="27"/>
      <ellipse cx="30" cy="30" rx="13" ry="27"/>
      <path d="M3 30H57M7 16Q30 23 53 16M7 44Q30 37 53 44M30 3V57"/>
    </svg>
    <span>{page.sub}</span>
    <h2>{page.name}</h2>
    <dl>{page.entries.map(([name, detail]) => <div key={name}><dt>{name}</dt><dd>{detail}</dd></div>)}</dl>
  </div>
}

export function Sponsor({ index }: Page) {
  const campaign = campaigns[index]
  return <div className={`${styles.schedule} ${styles.campaign}`} aria-live="polite">
    <span>Sponsored　/　Archive</span>
    <h2>LootBar</h2>
    <div className={styles.poster} style={{backgroundImage: `url("${campaign.image}")`}} />
    <p>{campaign.name}</p>
    <small>Top-up campaign preview</small>
  </div>
}

export function Farm({ index }: Page) {
  const drop = farming[index]
  const event = events[0]
  const key = 'landship:runs:' + drop.stage
  const [runs, setRuns] = useState(() => {
    try { return Number(sessionStorage.getItem(key)) || 0 } catch { return 0 }
  })
  function adjust(delta: number) {
    const count = Math.max(0, runs + delta)
    setRuns(count)
    try { sessionStorage.setItem(key, String(count)) } catch { /* Local counters still work. */ }
  }
  return <div className={styles.drop} aria-live="polite">
    <span>{event.name}　/　{event.date}</span>
    <h2>{drop.stage}</h2>
    <div style={{backgroundImage: `url("${drop.image}")`}} />
    <h3>{drop.name}</h3>
    <section aria-label="Session run counter">
      <button aria-label="Subtract run" disabled={!runs} onClick={()=>adjust(-1)}>−</button>
      <output>{runs} {runs === 1 ? 'run' : 'runs'}</output>
      <button aria-label="Add run" onClick={()=>adjust(1)}>+</button>
    </section>
  </div>
}

export const lobbyPages = {
  operators: { view: Personnel, total: operators.length },
  skins: { view: Wardrobe, total: skins.length },
  community: { view: Community, total: directories.length },
  lootbar: { view: Sponsor, total: campaigns.length },
  gacha: { view: Headhunting, total: banners.length },
  farming: { view: Farm, total: farming.length },
}

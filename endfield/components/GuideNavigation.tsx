import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import StickyControls from '@/components/ui/StickyControls';
import StyledSelect from '@/components/ui/StyledSelect';
import styles from './Version.module.css';

const jump = 'Jump to section';
type Link = { value: string; label: string };

/** A selected anchor can share its row or the last scroll position with another section. */
function currentSection(sections: HTMLElement[], preferred: string, reading: string, bottom: number) {
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
  let active = sections[0]?.id;
  let top = -Infinity;
  let expanded: string | undefined;
  for (const section of sections) {
    const rect = section.getBoundingClientRect();
    const offset = Math.max(bottom, parseFloat(getComputedStyle(section).scrollMarginTop)) + 1;
    const visible = rect.bottom > bottom && rect.top < window.innerHeight;
    if (visible && section.id === preferred) return preferred;
    if (rect.top <= offset && rect.bottom > offset && (section.id === reading || section.querySelector('[aria-expanded="true"]'))) {
      if (!expanded || section.id === reading) expanded = section.id;
    }
    if (atEnd && visible) {
      active = section.id;
    } else if (rect.top <= offset && rect.top > top + 1) {
      top = rect.top;
      active = section.id;
    }
  }
  return atEnd ? active : expanded || active;
}

export default function GuideNavigation({ links, opened, reveal }: {
  links: Link[]; opened: Record<string, boolean>; reveal: (id: string) => void;
}) {
  const [active, setActive] = useState(links[0]?.value);
  const [pickerActive, setPickerActive] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const repeat = useRef<() => void>(undefined);
  const { asPath } = useRouter();
  const ids = links.map(link => link.value).join(' ');
  useEffect(() => {
    const sections = ids.split(' ').map(id => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    const bar = nav.current?.parentElement;
    if (!bar || !sections.length) return;
    // The opening roster has search fragments, but no jump links in the bar below it.
    const targets = [...sections, ...['operators', 'weapons'].map(id => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el)];
    let preferred = '';
    let reading = '';
    let selectedAt: number | undefined;
    let measure = 0;
    let align = 0;
    function sync() {
      if (measure) return;
      measure = requestAnimationFrame(() => {
        measure = 0;
        const rect = bar!.getBoundingClientRect();
        const bottom = rect.top <= parseFloat(getComputedStyle(bar!).top) + 1 ? rect.bottom : 0;
        // Several short sections share the last viewport. Keep a deliberate jump
        // there, but release it as soon as the reader scrolls away.
        if (selectedAt !== undefined && Math.abs(window.scrollY - selectedAt) > 2) {
          selectedAt = undefined;
          preferred = '';
        }
        const current = currentSection(sections, preferred, reading, bottom);
        setActive(current);
        setPickerActive(!bar!.querySelector<HTMLElement>(`a[href="#${current}"]`)?.offsetWidth);
      });
    }
    function followHash() {
      const target = document.getElementById(window.location.hash.slice(1));
      const section = target && targets.find(el => el.contains(target));
      if (!target || !section) {
        preferred = '';
        sync();
        return;
      }
      reading = preferred = section.id;
      selectedAt = undefined;
      reveal(section.id);
      cancelAnimationFrame(align);
      align = requestAnimationFrame(() => {
        // A compact tile may have been replaced by its full profile.
        const destination = document.getElementById(target.id) ?? section;
        destination.scrollIntoView({ block: 'start', behavior: 'instant' });
        const focus = destination === section ? section.querySelector('h2') : destination;
        focus?.focus({ preventScroll: true });
        selectedAt = window.scrollY;
        sync();
      });
    }
    // A repeat jump to the same fragment does not fire hashchange.
    repeat.current = followHash;
    function interact(event: Event) {
      const row = sections.find(el => event.target instanceof Node && el.contains(event.target));
      if (!row) return;
      reading = preferred = row.id;
      selectedAt = window.scrollY;
      sync();
    }
    // Opening a short panel near the end can move the page to the very bottom.
    // Wait for its contents to lay out before recording that shared scroll position.
    function expand(event: Event) {
      const row = event.currentTarget as HTMLElement;
      const button = event.target instanceof Element && event.target.closest('button[aria-controls]');
      if (!button) return;
      const controls = button.getAttribute('aria-controls');
      if (controls !== (row.id === 'gifts' ? 'reward-details' : 'list-' + row.id)) return;
      cancelAnimationFrame(align);
      align = requestAnimationFrame(() => {
        if (!button.isConnected) row.querySelector<HTMLElement>('button[aria-controls="reward-details"]')?.focus({ preventScroll: true });
        if (!button.isConnected || button.getAttribute('aria-expanded') === 'true') {
          row.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
        reading = preferred = row.id;
        selectedAt = window.scrollY;
        sync();
      });
    }
    const observer = new ResizeObserver(sync);
    observer.observe(bar);
    for (const section of targets) {
      observer.observe(section);
      section.addEventListener('focusin', interact);
      section.addEventListener('click', expand);
    }
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    window.addEventListener('hashchange', followHash);
    followHash();
    return () => {
      observer.disconnect();
      for (const section of targets) {
        section.removeEventListener('focusin', interact);
        section.removeEventListener('click', expand);
      }
      cancelAnimationFrame(measure);
      cancelAnimationFrame(align);
      repeat.current = undefined;
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('hashchange', followHash);
    };
  }, [ids, reveal, asPath]);
  function go(value: string) {
    if (window.location.hash === '#' + value) repeat.current?.();
    else window.location.hash = value;
  }
  const current = links.find(link => link.value === active)?.label;
  return <StickyControls className={styles.guideNav}>
    <nav ref={nav} aria-label={jump}>
      <div className={styles.picker} aria-current={pickerActive ? 'location' : undefined}>
        {/* A closed section is still current, but choosing it must be able to open it. */}
        <StyledSelect value={opened[active] ? active : ''} label={current ? `${jump}, current section ${current}` : jump}
          placeholder={current || jump} options={links} menuMinWidth={180} onChange={go}
          renderOption={option => option.value === active ? <strong aria-current="location">{option.label}</strong> : option.label} />
      </div>
      {links.map(({ value, label }) => <a key={value} href={`#${value}`} className="front-panel-link"
        aria-current={!pickerActive && value === active ? 'location' : undefined}
        onClick={event => {
          if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || event.button) return;
          event.preventDefault();
          go(value);
        }}>{label}</a>)}
    </nav>
  </StickyControls>;
}

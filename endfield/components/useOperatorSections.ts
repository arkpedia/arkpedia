import { useRouter } from 'next/router';
import { useCallback, useRef, useState } from 'react';
import { markLanded } from '@/lib/ui/landed';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { operatorPath } from '../lib/operators';
import { siteHref } from '../lib/siteHref';
import { isOperatorSection } from '@/lib/operators/operatorHref';
import { SKILL_KINDS } from '@/lib/tier-list/endfieldPreview';

export const skillLabels = { basic: 'Basic Attack', battle: 'Battle Skill', combo: 'Combo Skill', ultimate: 'Ultimate' };

function mobileInset(header: HTMLElement) {
  const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 52;
  return top + header.offsetHeight;
}

function requestedSection(path: string) {
  const url = new URL(path, location.origin);
  return url.hash.slice(1) || url.searchParams.get('skill');
}

/** The landing ring (lib/ui/landed.ts) on the section the reader asked for: for an ability,
 *  the section holding it (the article has no border or padding, so a ring on it would sit
 *  on its text); none for the artwork. */
function land(target: HTMLElement | null) {
  markLanded(target?.closest<HTMLElement>('[data-operator-section]') ?? null);
}

// Keep Arkpedia’s #section URLs, plus the roster's existing ?skill= links to individual abilities.
export function useOperatorSections(name: string) {
  const router = useRouter();
  const reading = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState('overview');
  const show = useCallback((key: string, focus: boolean) => {
    const area = reading.current, bar = header.current;
    const target = document.getElementById(key === 'artwork' ? 'operator-art' : 'operator-' + key);
    if (!area || !bar || !target || !(key === 'artwork' || area.contains(target))) return null;
    if (focus) target.focus({ preventScroll: true });
    if (key === 'artwork') {
      area.scrollTop = 0;
      window.scrollTo(0, 0);
    } else if (getComputedStyle(area).overflowY === 'auto') {
      area.scrollTop += target.getBoundingClientRect().top - area.getBoundingClientRect().top - 12;
    } else {
      window.scrollBy(0, target.getBoundingClientRect().top - mobileInset(bar) - 12);
    }
    setActive(key);
    return target;
  }, []);
  /* The landing ring once per operator for a #section or ?skill= arrival (the page is not
     remounted when the search swaps operators), then only from jump(): its own
     router.replace re-runs the arrival effect, which must not ring the box twice. This
     names the operator whose arrival is done. */
  const arrived = useRef<string | null>(null);

  useClientLayoutEffect(() => {
    if (!router.isReady) return;
    const key = requestedSection(router.asPath);
    if (!key) {
      arrived.current = name;
      return;
    }
    // The skill descriptions above the target can reflow when the local font loads.
    // Align once the type is measured, including on a direct mobile visit.
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      void document.fonts.ready.then(() => {
        if (cancelled) return;
        const target = show(key, false);
        if (arrived.current !== name) land(target);
        arrived.current = name;
      });
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [router.isReady, router.asPath, show, name]);

  useClientLayoutEffect(() => {
    const area = reading.current, bar = header.current;
    if (!area || !bar) return;
    const sections = Array.from(area.querySelectorAll<HTMLElement>('[data-operator-section], [data-skill]'));
    let frame = 0;
    function sync() {
      frame = 0;
      if (!area || !bar) return;
      const desktop = getComputedStyle(area).overflowY === 'auto';
      const top = desktop ? area.getBoundingClientRect().top : mobileInset(bar);
      let current = desktop ? 'overview' : 'artwork';
      // Scrolled to the very end, the last sections can never reach the top line: a short one
      // there (voice lines searched down to one) would leave the one above it current, and the
      // search's operator pick would then open that one. At the end, the last section begun in
      // view is current.
      const scrolled = desktop ? area.scrollTop : window.scrollY;
      const end = scrolled > 0 && (desktop ? area.scrollTop + area.clientHeight >= area.scrollHeight - 2
        : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2);
      const line = end ? (desktop ? area.getBoundingClientRect().bottom : window.innerHeight) - 30 : top + 30;
      for (const section of sections) {
        if (section.getBoundingClientRect().top > line) break;
        current = section.dataset.operatorSection ?? section.dataset.skill ?? current;
      }
      setActive(current);
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(sync); }
    const observer = new ResizeObserver(() => {
      area.style.setProperty('--operator-panel-header-h', `${bar.offsetHeight}px`);
      schedule();
    });
    observer.observe(bar);
    area.addEventListener('scroll', schedule);
    window.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      observer.disconnect();
      area.removeEventListener('scroll', schedule);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [name]);

  function jump(key: string) {
    arrived.current = name;
    land(show(key, true));
    const path = siteHref(operatorPath(name));
    const suffix = SKILL_KINDS.some(kind => kind === key) ? `?skill=${key}` : `#${key}`;
    if (router.asPath !== path + suffix) void router.replace(path + suffix, undefined, { shallow: true, scroll: false });
  }
  function otherOperator(label: string) {
    // On phones the search sits above the entire document. Reaching its input
    // necessarily scrolls past the artwork, even after an explicit section jump.
    const documentScroll = reading.current && getComputedStyle(reading.current).overflowY !== 'auto';
    const target = documentScroll ? requestedSection(router.asPath) || active : active;
    if (SKILL_KINDS.some(kind => kind === target)) return `${operatorPath(label)}?skill=${target}`;
    return operatorPath(label, isOperatorSection(target) ? target : null);
  }
  return { reading, header, jump, active, otherOperator };
}

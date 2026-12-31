import { useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { readTerraSettings, terraBudget, type TerraDevice, type TerraSettings } from '@/lib/story/terraSettings';

const prefix = 'arkpedia:terra:';
const initial: Omit<TerraDevice, 'reduced'> = { compact: true, limited: true, saver: false, slow: false };

export function useTerraSettings() {
  // The site and OS temporarily cap the animation budget. Keep the saved
  // Terra preset and the map's independent raster quality untouched.
  const reduced = useReducedMotion();
  const [limits, setLimits] = useState(initial);
  const device = useMemo(() => ({ ...limits, reduced }), [limits, reduced]);
  const [visible, setVisible] = useState(false);
  const [settings, setSettings] = useState<TerraSettings>(() => readTerraSettings(null, null, false));
  const resume = useRef<TerraSettings['animation']>('auto');
  useClientLayoutEffect(() => {
    const hardware = navigator as Navigator & { deviceMemory?: number; connection?: EventTarget & { saveData?: boolean; effectiveType?: string } };
    const narrow = matchMedia('(max-width: 700px)');
    const update = () => {
      setLimits({
        compact: narrow.matches,
        limited: (hardware.deviceMemory ?? 8) <= 4 || hardware.hardwareConcurrency <= 4,
        saver: !!hardware.connection?.saveData, slow: /2g|3g/.test(hardware.connection?.effectiveType ?? ''),
      });
      setVisible(!document.hidden);
    };
    try {
      const get = (key: string) => localStorage.getItem(prefix + key);
      const saved = readTerraSettings(get('quality'), get('animation'), get('paused') === '1');
      if (saved.animation === 'off' && saved.quality === 'ultra') resume.current = 'ultra';
      setSettings(saved);
    } catch { /* Local storage may be unavailable. */ }
    update();
    document.addEventListener('visibilitychange', update);
    narrow.addEventListener('change', update);
    hardware.connection?.addEventListener?.('change', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      narrow.removeEventListener('change', update);
      hardware.connection?.removeEventListener?.('change', update);
    };
  }, []);
  const choose = <K extends keyof TerraSettings>(name: K, value: TerraSettings[K]) => {
    if (name === 'animation' && settings.animation !== 'off') resume.current = settings.animation;
    setSettings(old => ({ ...old, [name]: value }));
    try { localStorage.setItem(prefix + name, value); } catch { /* Keep the choice for this visit. */ }
  };
  const ultra = settings.quality === 'ultra' && settings.animation === 'ultra';
  const toggleUltra = () => {
    const mode = ultra ? 'auto' : 'ultra';
    choose('quality', mode);
    choose('animation', mode);
  };
  const toggle = () => choose('animation', settings.animation === 'off' ? resume.current : 'off');
  const budget = useMemo(() => terraBudget(settings, device), [settings, device]);
  return { settings, choose, toggle, ultra, toggleUltra, budget, device, visible };
}
export type TerraControls = ReturnType<typeof useTerraSettings>;

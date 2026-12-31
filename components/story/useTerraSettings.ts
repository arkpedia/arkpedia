import { useMemo, useRef, useState } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { readTerraSettings, terraBudget, type TerraDevice, type TerraSettings } from '@/lib/story/terraSettings';

const prefix = 'arkpedia:terra:';
const initial: TerraDevice = { compact: true, limited: true, reduced: true, saver: false, slow: false };

export function useTerraSettings() {
  const [device, setDevice] = useState(initial);
  const [visible, setVisible] = useState(false);
  const [settings, setSettings] = useState<TerraSettings>(() => readTerraSettings(null, null, false));
  const resume = useRef<TerraSettings['animation']>('auto');
  useClientLayoutEffect(() => {
    const hardware = navigator as Navigator & { deviceMemory?: number; connection?: EventTarget & { saveData?: boolean; effectiveType?: string } };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const narrow = matchMedia('(max-width: 700px)');
    const update = () => {
      setDevice({
        compact: narrow.matches, reduced: reduced.matches,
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
    reduced.addEventListener('change', update);
    narrow.addEventListener('change', update);
    hardware.connection?.addEventListener?.('change', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      reduced.removeEventListener('change', update);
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

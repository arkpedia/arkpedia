import { useEffect, useRef, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import type { SavedBasePreset } from '@/lib/base/baseSavedPresets';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { BASE_TEXT } from './strings';

/** Keep setup actions beside the map; naming and management never resize the board. */
export default function BasePresetToolbar({ presets, selected, dirty, status, onLoad, onSave, onRename, onDelete, onClear }: {
  presets: SavedBasePreset[]; selected: string; dirty: boolean; status: string;
  onLoad: (id: string) => void; onSave: (name?: string) => boolean;
  onRename: (name: string) => boolean; onDelete: () => void; onClear: () => void;
}) {
  const t = useSiteText(BASE_TEXT);
  const naming = useAnchoredPopover(320), management = useAnchoredPopover(200);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preset = presets.find(p => p.id === selected);
  useEffect(() => { if (naming.open) { input.current?.focus({ preventScroll: true }); input.current?.select(); } }, [naming.open]);
  useEffect(() => { if (management.open) management.menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true }); }, [management.open, management.menuRef]);
  function closeNaming() { naming.close(); naming.buttonRef.current?.focus({ preventScroll: true }); }
  return <section className="base-preset-toolbar" aria-label={t('presets.label')}>
    <div className="base-preset-controls">
      <label className="base-preset-picker">{t('presets.setup')} <StyledSelect label={t('presets.picker')} placeholder={presets.length ? t('presets.choose') : t('presets.unsaved')} value={selected} onChange={onLoad} options={presets.map(p => ({ value: p.id, label: p.name }))} /></label>
      <button type="button" className="ghost" disabled={!preset || !dirty} onClick={() => onSave()}>{t('presets.saveChanges')}</button>
      <button ref={naming.buttonRef} type="button" className="ghost" aria-expanded={naming.open} aria-controls="base-preset-name-editor" onClick={() => { management.close(); setRenaming(false); setName(''); naming.setOpen(!naming.open); }}>{t('presets.saveAs')}</button>
      <button type="button" className="danger" onClick={() => { naming.close(); management.close(); onClear(); }}>{t('presets.clear')}</button>
      <button ref={management.buttonRef} type="button" className="ghost btn-icon" aria-label={t('presets.actions')} disabled={!preset} aria-expanded={management.open} aria-controls="base-preset-management" onClick={() => { naming.close(); management.setOpen(!management.open); }}>•••</button>
    </div>
    <div className="base-preset-feedback"><span className={`base-preset-state${preset ? dirty ? ' is-dirty' : ' is-saved' : ''}`}>{preset ? dirty ? t('presets.unsavedChanges') : t('presets.saved') : t('presets.unsaved')}</span>{status && <span className="hint base-preset-message" role="status" aria-live="polite" title={status}>{status}</span>}{!status && <span className="hint base-preset-message" role="status" aria-live="polite" />}</div>
    {naming.open && <div ref={naming.menuRef} id="base-preset-name-editor" className="base-preset-popover" role="region" aria-label={renaming ? t('presets.renameTitle') : t('presets.saveTitle')} style={naming.menuStyle}>
      <form onSubmit={event => { event.preventDefault(); if (renaming ? onRename(name) : onSave(name)) closeNaming(); }}>
        <label>{renaming ? t('presets.nameLabel') : t('presets.newLabel')}<input ref={input} type="text" maxLength={80} value={name} placeholder={t('presets.namePlaceholder')} onChange={event => setName(event.target.value)} /></label>
        <div className="base-chip-row"><button type="submit" className="primary btn-sm" disabled={!name.trim()}>{renaming ? t('presets.rename') : t('presets.saveNew')}</button><button type="button" className="ghost" onClick={closeNaming}>{t('presets.cancel')}</button></div>
      </form>
    </div>}
    {management.open && <div ref={management.menuRef} id="base-preset-management" className="base-preset-popover base-preset-management" role="group" aria-label={t('presets.manage')} style={management.menuStyle}>
      <button type="button" className="ghost" disabled={!dirty} onClick={() => { management.close(); onLoad(selected); naming.buttonRef.current?.focus({ preventScroll: true }); }}>{t('presets.reload')}</button>
      <button type="button" className="ghost" onClick={() => { management.close(); setRenaming(true); setName(preset?.name ?? ''); naming.setOpen(true); }}>{t('presets.rename')}</button>
      <button type="button" className="danger" onClick={() => { management.close(); onDelete(); naming.buttonRef.current?.focus({ preventScroll: true }); }}>{t('presets.delete')}</button>
    </div>}
  </section>;
}

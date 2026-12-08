import { useContext, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import XButton from '@/components/ui/XButton';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { ccbMapName } from '@/lib/ccb/localization';
import {
  CCB_PRESETS_KEY, HCM_PRESETS_KEY, PRESET_CODE_LENGTH, PRESET_NAME_LENGTH, decodeCcbPreset, encodeCcbPreset,
  parseCcbPreset, readCcbPresets, validatePresetContents, writeCcbPresets,
  type CcbPreset, type PresetContents, type PresetMode, type PresetRisks, type SavedCcbPreset,
} from '@/lib/ccb/presets';
import type { MatrixCatalogue } from '@/lib/ccb/matrix';
import { TEAM_PRESET_KEY, type TeamPresetMember } from '@/lib/ccb/teamPreset';
import type { BattleplanSeason } from '@/lib/ccb/types';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import BattleplanDialog from './BattleplanDialog';
import { CCB_TEXT } from './strings';
import styles from './PresetsDialog.module.css';

export interface PresetBoard {
  mode?: PresetMode;
  matrix?: MatrixCatalogue;
  seasons: BattleplanSeason[];
  currentRisks: PresetRisks;
  onLoadRisks: (risks: PresetRisks) => void;
  onClose: () => void;
}

type PresetTab = 'saved' | 'save' | 'import';

export default function PresetsDialog({ mode = 'ccb', matrix, seasons, currentRisks, onLoadRisks, onClose, operators, currentTeam, onLoadTeam }: PresetBoard & {
  operators: string[];
  currentTeam: TeamPresetMember[] | null;
  onLoadTeam: (members: TeamPresetMember[]) => void;
}) {
  const t = useSiteText(CCB_TEXT);
  const { lang } = useContext(SiteTextContext);
  const tabs: readonly { value: PresetTab; label: string }[] = [
    { value: 'saved', label: t('presets.tabSaved') },
    { value: 'save', label: t('presets.tabSave') },
    { value: 'import', label: t('presets.tabImport') },
  ];
  const scopes = mode === 'matrix'
    ? [
      { value: 'both' as const, label: t('presets.scopeBothMatrix') },
      { value: 'risks' as const, label: t('presets.scopeRisksMatrix') },
      { value: 'operators' as const, label: t('presets.scopeOperators') },
    ]
    : [
      { value: 'both' as const, label: t('presets.scopeBothCcb') },
      { value: 'risks' as const, label: t('presets.scopeRisksCcb') },
      { value: 'operators' as const, label: t('presets.scopeOperators') },
    ];
  const { remote } = useCloudSync();
  const identity = remote?.profile ? { id: remote.user.id, username: remote.profile.username } : null;
  const identityKey = identity ? JSON.stringify([identity.id, identity.username]) : null;
  const tabsId = useId();
  const [tab, setTab] = useState<PresetTab>('saved');
  const [scope, setScope] = useState<'both' | 'risks' | 'operators'>(currentTeam ? 'both' : 'risks');
  const [presets, setPresets] = useState<SavedCcbPreset[]>([]);
  const [name, setName] = useState('');
  const [importCode, setImportCode] = useState('');
  const [shareId, setShareId] = useState<string | null>(null);
  const [includeNameFor, setIncludeNameFor] = useState<string | null>(null);
  const [shareCode, setShareCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [focusId, setFocusId] = useState<string | null>(null);
  const loadButton = useRef<HTMLButtonElement>(null);
  const ownName = identity && includeNameFor === identityKey ? identity.username : undefined;

  useEffect(() => {
    const storageKey = mode === 'matrix' ? HCM_PRESETS_KEY : CCB_PRESETS_KEY;
    function syncPresets(event?: StorageEvent) {
      if (event && event.key !== null && event.key !== storageKey && !(mode === 'ccb' && event.key === TEAM_PRESET_KEY)) return;
      try {
        setPresets(readCcbPresets(localStorage, operators, mode));
      } catch {
        setError(t('presets.readError'));
      }
    }
    syncPresets();
    window.addEventListener('storage', syncPresets);
    return () => window.removeEventListener('storage', syncPresets);
  }, [operators, mode, t]);

  useEffect(() => {
    if (focusId && tab === 'saved') {
      loadButton.current?.focus();
      setFocusId(null);
    }
  }, [focusId, tab]);

  function updateSaved(update: (current: SavedCcbPreset[]) => SavedCcbPreset[]) {
    const current = readCcbPresets(localStorage, operators, mode);
    const next = update(current);
    if (next !== current) writeCcbPresets(localStorage, next, mode);
    setPresets(next);
    return next;
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!name.trim()) return;
    let contents: PresetContents;
    if (scope === 'risks') contents = { risks: currentRisks };
    else if (!currentTeam) return;
    else contents = scope === 'operators' ? { operators: currentTeam } : { risks: currentRisks, operators: currentTeam };
    try {
      const preset = { ...parseCcbPreset({ name, ...contents }), id: crypto.randomUUID() };
      updateSaved(current => [preset, ...current]);
      setName('');
      setMessage(t('presets.savedMessage', { name: preset.name }));
      setTab('saved');
      setFocusId(preset.id);
    } catch {
      setError(t('presets.saveError'));
    }
  }

  function importPreset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    let preset: CcbPreset;
    try {
      preset = decodeCcbPreset(importCode, mode);
      validatePresetContents(preset, seasons, operators, matrix);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('presets.importError'));
      return;
    }
    try {
      const fingerprint = JSON.stringify(preset);
      const imported = { ...preset, id: crypto.randomUUID(), imported: true };
      const matches = ({ id, imported, ...contents }: SavedCcbPreset) => imported && JSON.stringify(contents) === fingerprint;
      const saved = updateSaved(current => current.some(matches) ? current : [imported, ...current]);
      const existing = saved.find(matches)!;
      setImportCode('');
      setFocusId(existing.id);
      setMessage(existing.id === imported.id ? t('presets.importedMessage', { name: preset.name }) : t('presets.alreadySaved', { name: preset.name }));
      setTab('saved');
    } catch {
      setError(t('presets.importSaveError'));
    }
  }

  function load(preset: SavedCcbPreset) {
    setMessage('');
    try {
      validatePresetContents(preset, seasons, operators, matrix);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('presets.loadError'));
      return;
    }
    if (preset.risks) onLoadRisks(preset.risks);
    if (preset.operators) onLoadTeam(preset.operators);
    onClose();
  }

  function remove(preset: SavedCcbPreset) {
    setError('');
    setMessage('');
    try {
      updateSaved(current => current.filter(row => row.id !== preset.id));
      if (shareId === preset.id) selectShare(null);
      setMessage(t('presets.removedMessage', { name: preset.name }));
    } catch {
      setError(t('presets.removeError'));
    }
  }

  function selectShare(id: string | null) {
    setShareId(id);
    setIncludeNameFor(null);
    setShareCode('');
    setMessage('');
    setError('');
  }

  async function copy(preset: SavedCcbPreset) {
    setError('');
    let code: string;
    try {
      code = encodeCcbPreset({ ...preset, creator: preset.imported ? preset.creator : ownName }, mode);
      setShareCode(code);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('presets.shareError'));
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setMessage(t('presets.copiedMessage'));
    } catch {
      setMessage(t('presets.selectToCopy'));
    }
  }

  return <BattleplanDialog label={t('presets.title')} onClose={onClose}>
    <div className={styles.content}>
      <Tabs id={tabsId} label={t('presets.actions')} options={tabs} value={tab} onChange={value => {
        selectShare(null);
        setTab(value);
      }} />
      {error && <p className="notice notice-danger" role="alert">{error}</p>}
      {message && <p className="hint" role="status">{message}</p>}
      {tab === 'saved' && <div {...tabPanelProps(tabsId, 'saved')}>
        {presets.length ? <ul className={styles.list}>
          {presets.map(preset => {
            const season = seasons.find(season => season.id === preset.risks?.seasonId);
            const map = season?.maps.find(map => map.id === preset.risks?.mapId);
            const type = preset.risks ? (preset.operators ? scopes[0].label : scopes[1].label) : scopes[2].label;
            return <li key={preset.id} className={styles.listItem}>
              <div className={styles.summary}>
                <div className={styles.identity}>
                  <strong>{preset.name}</strong>
                  <span className="hint">{type}{map && ` · ${ccbMapName(map, lang)}`}{preset.operators && t('presets.operatorsCount', { count: preset.operators.length })}</span>
                  {preset.imported && <span className="hint" title={t('presets.creatorTitle')}>{t('presets.importedFrom', { creator: preset.creator ?? t('presets.anonymous') })}</span>}
                </div>
                <div className={styles.actions}>
                  <button className="ghost btn-sm" type="button" aria-label={t('presets.loadName', { name: preset.name })}
                    ref={focusId === preset.id ? loadButton : undefined} onClick={() => load(preset)}>{t('presets.load')}</button>
                  <button className="ghost btn-sm" type="button" aria-label={t('presets.shareName', { name: preset.name })}
                    aria-expanded={shareId === preset.id} onClick={() => selectShare(shareId === preset.id ? null : preset.id)}>{t('presets.share')}</button>
                  <XButton label={t('presets.removeName', { name: preset.name })} onClick={() => remove(preset)} />
                </div>
              </div>
              {shareId === preset.id && <div className={styles.content}>
                {!preset.imported && identity && <label className="check">
                  <input type="checkbox" checked={includeNameFor === identityKey} onChange={event => {
                    setIncludeNameFor(event.target.checked ? identityKey : null);
                    setShareCode('');
                    setMessage('');
                  }} />
                  {t('presets.includeName', { username: identity.username })}
                </label>}
                {!preset.imported && !identity && <p className="hint">{t('presets.shareAnonymous')}</p>}
                <div><button className="primary btn-sm" type="button" onClick={() => void copy(preset)}>{t('presets.copyCode')}</button></div>
                {shareCode && <label className={styles.field}>{t('presets.shareCode')}
                  <textarea readOnly rows={3} value={shareCode} onFocus={event => event.currentTarget.select()} />
                </label>}
              </div>}
            </li>;
          })}
        </ul> : <p className="hint">{t('presets.empty')}</p>}
      </div>}
      {tab === 'save' && <form {...tabPanelProps(tabsId, 'save')} className={styles.content} onSubmit={save}>
        <label className={styles.field}>{t('presets.nameLabel')}
          <input value={name} onChange={event => setName(event.target.value)} maxLength={PRESET_NAME_LENGTH} required />
        </label>
        <SegmentedControl label={t('presets.contentsLabel')} value={scope} onChange={setScope} options={scopes} />
        <p className="hint">{scope !== 'risks' && !currentTeam ? t('presets.waitForTeam') : t('presets.savedLocally')}</p>
        <div><button className="primary btn-sm" type="submit" disabled={!name.trim() || scope !== 'risks' && !currentTeam}>{t('presets.saveButton')}</button></div>
      </form>}
      {tab === 'import' && <form {...tabPanelProps(tabsId, 'import')} className={styles.content} onSubmit={importPreset}>
        <label className={styles.field}>{t('presets.codeLabel')}
          <textarea value={importCode} onChange={event => setImportCode(event.target.value)} rows={4}
            spellCheck={false} autoCapitalize="none" maxLength={PRESET_CODE_LENGTH} required />
        </label>
        <p className="hint">{t('presets.importHint')}</p>
        <div><button className="primary btn-sm" type="submit" disabled={!importCode.trim()}>{t('presets.importButton')}</button></div>
      </form>}
    </div>
  </BattleplanDialog>;
}

import { useCallback, useContext, useEffect, useRef, useState, type PointerEvent } from 'react';
import { ContractTree } from './ContractBoard';
import { ccbGroupName } from '@/lib/ccb/localization';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { CCB_TEXT } from './strings';
import type { BattleplanMap, Contract } from '@/lib/ccb/types';
import styles from './RiskCanvas.module.css';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.6;
const BUTTON_ZOOM_STEP = 0.15;
const WHEEL_ZOOM_SENSITIVITY = 0.0022;
const WHEEL_DELTA_CAP = 80;

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 1000) / 1000));
}

function zoomAroundPoint(
  current: { x: number; y: number; zoom: number },
  nextZoomRaw: number,
  focalX: number,
  focalY: number,
) {
  const nextZoom = clampZoom(nextZoomRaw);
  if (nextZoom === current.zoom) return current;
  const ratio = nextZoom / current.zoom;
  return {
    x: Math.round((focalX - (focalX - current.x) * ratio) * 100) / 100,
    y: Math.round((focalY - (focalY - current.y) * ratio) * 100) / 100,
    zoom: nextZoom,
  };
}

export default function RiskCanvas({
  map,
  names,
  selected,
  score,
  max,
  activeGroupId,
  onSelectGroup,
  onSelect,
  onClear,
  onOpenModifiers,
  onBack,
}: {
  map: BattleplanMap;
  names: Record<string, string>;
  selected: string[];
  score: number;
  max: number;
  activeGroupId: string | null;
  onSelectGroup: (groupId: string) => void;
  onSelect: (contract: Contract) => void;
  onClear: () => void;
  onOpenModifiers: () => void;
  onBack: () => void;
}) {
  const t = useSiteText(CCB_TEXT);
  const { lang } = useContext(SiteTextContext);
  const rotationLabel = t('testCriteria');
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [dragging, setDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);

  const centerGroup = useCallback((groupId: string) => {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    const node = stage?.querySelector<HTMLElement>(`#ccb-canvas-${CSS.escape(groupId)}`);
    if (!viewport || !stage || !node) return;
    const targetX = Math.min(0, Math.round((viewport.clientWidth - node.offsetWidth) / 2 - node.offsetLeft));
    const targetY = Math.min(0, Math.round(16 - node.offsetTop));
    setView({ x: targetX, y: targetY, zoom: 1 });
    node.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!activeGroupId) return;
    const id = requestAnimationFrame(() => centerGroup(activeGroupId));
    return () => cancelAnimationFrame(id);
  }, [activeGroupId, centerGroup]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      onBack();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    function onWheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = viewport?.getBoundingClientRect();
      if (!viewport || !box) return;
      const rawDelta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 240 : event.deltaY;
      const clamped = Math.max(-WHEEL_DELTA_CAP, Math.min(WHEEL_DELTA_CAP, rawDelta));
      const factor = Math.exp(-clamped * WHEEL_ZOOM_SENSITIVITY);
      const focalX = event.clientX - box.left - viewport.clientLeft;
      const focalY = event.clientY - box.top - viewport.clientTop;
      setView(current => zoomAroundPoint(current, current.zoom * factor, focalX, focalY));
    }
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

  function stepZoom(delta: number) {
    const viewport = viewportRef.current;
    const focalX = viewport ? viewport.clientWidth / 2 : 0;
    const focalY = viewport ? viewport.clientHeight / 2 : 0;
    setView(current => zoomAroundPoint(current, current.zoom + delta, focalX, focalY));
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, summary')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: view.x,
      originY: view.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const nextX = state.originX + (event.clientX - state.startX);
    const nextY = state.originY + (event.clientY - state.startY);
    setView(current => ({ ...current, x: nextX, y: nextY }));
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function resetView() {
    setView({ x: 0, y: 0, zoom: 1 });
  }

  return (
    <section className={`panel ${styles.canvasPanel}`} data-ccb-canvas aria-label={t('canvas.label')}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <button type="button" className="primary btn-sm" onClick={onBack}>
            {t('canvas.back')}
          </button>
          <h2 className="section-title">{t('canvas.title')}</h2>
          <output className={styles.scoreBadge} aria-label={t('canvas.score')} aria-live="polite">
            ▲ {score}
            <span> / {max}</span>
          </output>
        </div>
        <div className={styles.toolbarRight}>
          <button type="button" className="ghost btn-sm" disabled={!selected.length} onClick={onClear}>
            {t('risks.clear')}
          </button>
          <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={onOpenModifiers}>
            {t('risks.activeModifiers')}
          </button>
          <div className={styles.zoomGroup} role="group" aria-label={t('canvas.zoom')}>
            <button
              type="button"
              className="ghost btn-sm"
              aria-label={t('canvas.zoomOut')}
              disabled={view.zoom <= MIN_ZOOM}
              onClick={() => stepZoom(-BUTTON_ZOOM_STEP)}
            >
              −
            </button>
            <span className={styles.zoomValue}>{Math.round(view.zoom * 100)}%</span>
            <button
              type="button"
              className="ghost btn-sm"
              aria-label={t('canvas.zoomIn')}
              disabled={view.zoom >= MAX_ZOOM}
              onClick={() => stepZoom(BUTTON_ZOOM_STEP)}
            >
              +
            </button>
            <button
              type="button"
              className="ghost btn-sm"
              disabled={view.zoom === 1 && view.x === 0 && view.y === 0}
              onClick={resetView}
            >
              {t('canvas.reset')}
            </button>
          </div>
        </div>
      </div>

      <div className={styles.categoryBar} role="group" aria-label={t('canvas.jumpCategory')}>
        {map.groups.map(group => {
          const picked = group.contracts.filter(row => selected.includes(row.id)).reduce((sum, row) => sum + row.score, 0);
          return (
            <button
              key={group.id}
              type="button"
              className={`filter-chip ${styles.catChip}`}
              aria-pressed={group.id === activeGroupId}
              onClick={() => {
                onSelectGroup(group.id);
                centerGroup(group.id);
              }}
            >
              <span>{ccbGroupName(group, lang, rotationLabel)}</span>
              {picked > 0 && <small>▲{picked}</small>}
            </button>
          );
        })}
      </div>

      <p className={styles.hintBar}>
        {t('canvas.hint')}
      </p>

      <div
        ref={viewportRef}
        className={styles.viewport}
        data-ccb-canvas-viewport
        data-dragging={dragging ? 'true' : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          ref={stageRef}
          className={styles.stage}
          data-ccb-canvas-stage
          style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.zoom})` }}
        >
          <div className={styles.boardGrid}>
            {map.groups.map(group => (
              <ContractTree
                key={group.id}
                group={group}
                names={names}
                selected={selected}
                current={group.id === activeGroupId}
                sectionId={`ccb-canvas-${group.id}`}
                onSelect={onSelect}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

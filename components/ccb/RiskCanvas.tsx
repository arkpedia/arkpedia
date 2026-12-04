import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { ContractTree } from './ContractBoard';
import { CCB_TEXT as T } from './strings';
import type { BattleplanMap, Contract } from '@/lib/ccb/types';
import styles from './RiskCanvas.module.css';

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 1.4;
const ZOOM_STEP = 0.15;

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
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
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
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
    setZoom(1);
    setOffset({ x: targetX, y: targetY });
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
      setZoom(current => clampZoom(current + (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP)));
    }
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, summary')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    setOffset({
      x: state.originX + (event.clientX - state.startX),
      y: state.originY + (event.clientY - state.startY),
    });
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
    setOffset({ x: 0, y: 0 });
    setZoom(1);
  }

  return (
    <section className={`panel ${styles.canvasPanel}`} data-ccb-canvas aria-label="Expanded contract canvas">
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <button type="button" className="primary btn-sm" onClick={onBack}>
            « Back to map
          </button>
          <h2 className="section-title">Risks canvas</h2>
          <output className={styles.scoreBadge} aria-label="Canvas contract score" aria-live="polite">
            ▲ {score}
            <span> / {max}</span>
          </output>
        </div>
        <div className={styles.toolbarRight}>
          <button type="button" className="ghost btn-sm" disabled={!selected.length} onClick={onClear}>
            {T.clear}
          </button>
          <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={onOpenModifiers}>
            Active modifiers
          </button>
          <div className={styles.zoomGroup} role="group" aria-label="Canvas zoom">
            <button
              type="button"
              className="ghost btn-sm"
              aria-label="Zoom out risk canvas"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => setZoom(current => clampZoom(current - ZOOM_STEP))}
            >
              −
            </button>
            <span className={styles.zoomValue}>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="ghost btn-sm"
              aria-label="Zoom in risk canvas"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => setZoom(current => clampZoom(current + ZOOM_STEP))}
            >
              +
            </button>
            <button
              type="button"
              className="ghost btn-sm"
              disabled={zoom === 1 && offset.x === 0 && offset.y === 0}
              onClick={resetView}
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div className={styles.categoryBar} role="group" aria-label="Jump to contract category">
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
              <span>{group.name}</span>
              {picked > 0 && <small>▲{picked}</small>}
            </button>
          );
        })}
      </div>

      <p className={styles.hintBar}>
        Drag empty space to pan · Ctrl + scroll or + / − to zoom · Click any node to toggle risks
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
          style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})` }}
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

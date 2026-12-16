import { CSSProperties, ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { createPortal } from 'react-dom';
import styles from './StyledSelect.module.css';


export interface SelectOption {
  value: string;
  /** Plain text: what the trigger shows by default, what type-to-find matches and,
   *  unless a render slot says otherwise, what the row reads. */
  label: string;
  /** Rows with the same group are drawn under one heading, in the order given. */
  group?: string;
  disabled?: boolean;
}

export interface OptionState {
  selected: boolean;
  active: boolean;
}

interface CommonProps<T extends SelectOption> {
  id?: string;
  /** Accessible name of the control and its list. Required: a select with no name is
   *  announced as "combobox, collapsed" and nothing else. */
  label: string;
  options: readonly T[];
  /** A row's content: portraits, a badge, a count, a code column. The row keeps its
   *  40px floor, hover, selection and check mark; this only fills it. Optional on
   *  purpose -- it is presentation, and a text row is the right default. */
  renderOption?: (option: T, state: OptionState) => ReactNode;
  /** The closed trigger's content for the selected option. Defaults to its label. */
  renderValue?: (option: T) => ReactNode;
  /** Shown on the trigger when no option has `value` (an unset filter). */
  placeholder?: string;
  /** 'title' is the heading-sized trigger (the calendar's month and year): display
   *  face, 22px, uppercase, no fill. */
  size?: 'default' | 'title';
  /** Which trigger edge the menu lines up with when it is wider than the trigger. */
  align?: 'start' | 'end';
  /** The menu's minimum width. It is never narrower than the trigger. */
  menuMinWidth?: number;
  /** Bound long lists while keeping all options available by scrolling and keyboard. */
  menuMaxHeight?: number;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
}

type Props<T extends SelectOption> = CommonProps<T> & (
  | { multiple?: false; value: string; onChange: (value: string) => void }
  | { multiple: true; value: readonly string[]; onChange: (value: string[]) => void }
);

/** The dropdown's chevron: the one mark that says "this opens a list". Exported so a
 *  picker that is not a StyledSelect yet (ContentPicker) draws the same one rather than a
 *  text glyph, which sits on a different line in every face. */
export function ChevronGlyph({ className }: { className?: string }) {
  return <svg className={className} aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m4 6 4 4 4-4" /></svg>;
}

/** Plain text on the trigger goes in its own span, which carries the ellipsis: .value is a
 *  flex row (a renderValue may lay out an icon and a code), and a flex container's
 *  text-overflow never reaches its text, so a long label was cut mid-word ("All damage
 *  typ" on /tools/trends at 390px) with no sign it went on. */
function valueText(content: ReactNode): ReactNode {
  return typeof content === 'string' || typeof content === 'number'
    ? <span className={styles.valueText}>{content}</span>
    : content;
}

/** How many rows PageUp and PageDown move. */
const PAGE = 10;

/**
 * The site's one dropdown: a select-only combobox whose trigger keeps keyboard focus
 * while the list is open (aria-activedescendant), with the list portalled to its
 * enclosing native dialog (so it shares the modal's top layer) or otherwise <body>
 * and positioned fixed so no scrolling or clipping ancestor can cut it off.
 *
 * It replaces the native <select> (drawn by the OS in the system font, so it could not
 * match anything on the page) and the hand-built listboxes: gm-pickbtn, stage-picker,
 * PlannerSelect, cal-pick-btn. `npm run audit:styles` fails a new <select> or
 * role="listbox" anywhere outside components/ui.
 *
 * Keyboard (WAI-ARIA select-only combobox): Enter, Space, ArrowDown, ArrowUp or
 * Alt+ArrowDown open it; ArrowUp/Down move, Home/End jump to the ends, PageUp/PageDown
 * move ten; Enter, Space or Alt+ArrowUp choose; Escape and Tab close; typing finds a
 * row by its label. Disabled rows are skipped.
 */
export default function StyledSelect<T extends SelectOption>(props: Props<T>) {
  const { id, label, options, renderOption, renderValue, placeholder,
    size = 'default', align = 'start', menuMinWidth = 240, menuMaxHeight = 560, disabled = false, className, style } = props;
  const multiple = props.multiple === true;
  const value = props.multiple ? props.value[0] ?? '' : props.value;
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const listId = `${triggerId}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number }>();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef({ text: '', time: 0 });
  const selectedIndex = options.findIndex(option => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const inert = disabled || options.length === 0;

  /* Consecutive rows that share a group, in order. A group name that comes back later
     starts a second run rather than pulling rows out of order. */
  const runs = useMemo(() => {
    const out: { group?: string; start: number; items: T[] }[] = [];
    options.forEach((option, index) => {
      const last = out[out.length - 1];
      if (last && last.group === option.group) last.items.push(option);
      else out.push({ group: option.group, start: index, items: [option] });
    });
    return out;
  }, [options]);

  /** The nearest enabled row from `from`, stepping by `step` (±1). */
  function enabledFrom(from: number, step: 1 | -1): number {
    for (let i = from; i >= 0 && i < options.length; i += step) if (!options[i].disabled) return i;
    for (let i = from - step; i >= 0 && i < options.length; i -= step) if (!options[i].disabled) return i;
    return -1;
  }

  function show(index = Math.max(0, selectedIndex)) {
    if (inert) return;
    setActive(Math.max(0, enabledFrom(index, 1)));
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    if (props.multiple) {
      props.onChange(props.value.includes(option.value) ? props.value.filter(v => v !== option.value) : [...props.value, option.value]);
      return;
    }
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
    if (option.value !== value) props.onChange(option.value);
  }

  /** Where the fixed menu goes, from where the trigger is now. */
  const placeRef = useRef<() => void>(() => {});
  placeRef.current = () => {
    if (!triggerRef.current) return;
    const win = triggerRef.current.ownerDocument.defaultView ?? window;
    const rect = triggerRef.current.getBoundingClientRect();
    const below = win.innerHeight - rect.bottom - 16;
    const above = rect.top - 16;
    const upward = below < 240 && above > below;
    const width = Math.min(Math.max(rect.width, menuMinWidth), win.innerWidth - 24);
    const wanted = align === 'end' ? rect.right - width : rect.left;
    setPosition({
      left: Math.max(12, Math.min(wanted, win.innerWidth - width - 12)),
      ...(upward ? { bottom: win.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      width,
      maxHeight: Math.max(80, Math.min(menuMaxHeight, upward ? above : below)),
    });
  };

  useClientLayoutEffect(() => {
    if (open) placeRef.current();
  }, [open, align, menuMinWidth, menuMaxHeight]);

  useEffect(() => {
    if (!open) return;
    const doc = triggerRef.current?.ownerDocument ?? document;
    const win = doc.defaultView ?? window;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false);
    };
    const close = () => setOpen(false);
    /* A page scroll follows the trigger rather than closing the menu: on a phone,
       focusing the trigger scrolls it into view and the site nav then collapses,
       which is a scroll too, and closing on that shut the list the moment it opened.
       It closes only once the trigger has left the screen. */
    const WinNode = (win as unknown as typeof globalThis).Node ?? Node;
    const scroll = (event: Event) => {
      if (event.target instanceof WinNode && listRef.current?.contains(event.target)) return;
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top > win.innerHeight) close();
      else placeRef.current();
    };
    doc.addEventListener('pointerdown', outside);
    win.addEventListener('resize', close);
    win.addEventListener('scroll', scroll, true);
    return () => {
      doc.removeEventListener('pointerdown', outside);
      win.removeEventListener('resize', close);
      win.removeEventListener('scroll', scroll, true);
    };
  }, [open]);

  useClientLayoutEffect(() => {
    if (!open || multiple) return;
    const list = listRef.current;
    const doc = list?.ownerDocument ?? document;
    const row = doc.getElementById(`${listId}-${active}`);
    if (!list || !row) return;
    // Scroll only the popup, so keyboard movement cannot shift the page.
    const top = row.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top + row.offsetHeight - list.clientHeight;
    }
  }, [active, listId, open, position, multiple]);

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const { key } = event;
    if (key === 'Escape') { if (open) { event.preventDefault(); event.stopPropagation(); } setOpen(false); return; }
    if (key === 'Tab') { setOpen(false); return; }
    if (event.altKey && (key === 'ArrowDown' || key === 'ArrowUp')) {
      event.preventDefault();
      if (!open) show(); else if (key === 'ArrowUp') choose(active); else setOpen(false);
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (open) choose(active); else show();
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { show(); return; }
      const step = key === 'ArrowDown' ? 1 : -1;
      setActive(index => {
        const next = enabledFrom(Math.max(0, Math.min(options.length - 1, index + step)), step);
        return next >= 0 ? next : index;
      });
    } else if (key === 'PageDown' || key === 'PageUp') {
      if (!open) return;
      event.preventDefault();
      const step = key === 'PageDown' ? 1 : -1;
      setActive(index => {
        const next = enabledFrom(Math.max(0, Math.min(options.length - 1, index + step * PAGE)), step);
        return next >= 0 ? next : index;
      });
    } else if (key === 'Home' || key === 'End') {
      event.preventDefault();
      const index = key === 'Home' ? enabledFrom(0, 1) : enabledFrom(options.length - 1, -1);
      if (index < 0) return;
      if (open) setActive(index); else show(index);
    } else if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      const now = event.timeStamp;
      const search = now - searchRef.current.time < 700 ? searchRef.current.text + key : key;
      searchRef.current = { text: search, time: now };
      const needle = search.toLocaleLowerCase();
      /* A repeated single letter walks through the rows that start with it, the way
         a native select does; a longer string finds the first match. */
      const start = open && search.length === 1 ? active + 1 : 0;
      const order = [...options.keys()].slice(start).concat([...options.keys()].slice(0, start));
      const index = order.find(i => !options[i].disabled && options[i].label.toLocaleLowerCase().startsWith(needle));
      if (index !== undefined) { if (open) setActive(index); else show(index); }
    }
  }

  const positioned = !!position;
  useClientLayoutEffect(() => {
    if (open && multiple && positioned) listRef.current?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  }, [open, multiple, positioned]);

  const row = (option: T, index: number) => {
    const isSelected = props.multiple ? props.value.includes(option.value) : option.value === value;
    const content = renderOption ? renderOption(option, { selected: isSelected, active: index === active }) : option.label;
    if (multiple) return <label key={option.value} id={`${listId}-${index}`} className={`check ${styles.option}`}>
      <input type="checkbox" checked={isSelected} disabled={option.disabled} onChange={() => choose(index)} />
      <span className={styles.optionBody}>{content}</span>
    </label>;
    return (
      <div key={option.value} id={`${listId}-${index}`} role="option" aria-selected={isSelected}
        aria-disabled={option.disabled || undefined}
        className={styles.option} data-active={index === active || undefined}
        onPointerMove={() => { if (!option.disabled) setActive(index); }}
        onPointerDown={event => event.preventDefault()}
        onClick={() => choose(index)}>
        <span className={styles.optionBody}>{content}</span>
        <svg className={styles.check} aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m3 8 3 3 7-7" /></svg>
      </div>
    );
  };
  const trigger = triggerRef.current;
  const doc = open ? (trigger?.ownerDocument ?? (typeof document !== 'undefined' ? document : null)) : null;
  const fullscreenRoot = doc?.fullscreenElement?.contains(trigger) ? doc.fullscreenElement : null;
  const menuRoot = doc && (trigger?.closest('dialog, [data-fullscreen-mode="window"]') ?? fullscreenRoot ?? doc.body);
  const selectionLabel = props.multiple ? options.filter(option => props.value.includes(option.value)).map(option => option.label).join(', ') : '';

  return <div className={`${styles.root} ${size === 'title' ? styles.title : ''} ${className ?? ''}`} style={style}>
    <button id={triggerId} ref={triggerRef} type="button" role={multiple ? undefined : "combobox"}
      className={`btn-bare ${styles.trigger}`} aria-label={label} aria-haspopup={multiple ? "dialog" : "listbox"}
      aria-expanded={open} aria-controls={open ? listId : undefined}
      aria-activedescendant={open && !multiple ? `${listId}-${active}` : undefined}
      disabled={inert} data-placeholder={!selected || undefined}
      onClick={() => open ? setOpen(false) : show()} onKeyDown={onKeyDown}>
      <span className={styles.value}>{valueText(multiple ? selectionLabel || placeholder || label : selected ? (renderValue ? renderValue(selected) : selected.label) : (placeholder ?? ''))}</span>
      <ChevronGlyph />
    </button>
    {menuRoot && createPortal(<div id={listId} ref={listRef} role={multiple ? "dialog" : "listbox"} aria-label={label}
      onKeyDown={multiple ? event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); triggerRef.current?.focus({ preventScroll: true }); }
        if (event.key === 'Tab') {
          const inputs = [...(listRef.current?.querySelectorAll<HTMLInputElement>('input:not(:disabled)') ?? [])];
          if (event.target === inputs[event.shiftKey ? 0 : inputs.length - 1]) { event.preventDefault(); setOpen(false); triggerRef.current?.focus({ preventScroll: true }); }
        }
      } : undefined}
      onBlur={multiple ? event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node) && event.relatedTarget !== triggerRef.current) setOpen(false); } : undefined}
      /* data-popover once it is placed (the menus' one entrance, motion.css), rising from below when it opened upward. */
      className={styles.menu} data-popover={position ? '' : undefined}
      style={position ? { ...position, ...(position.bottom === undefined ? null : { '--pop-from': '4px' }) } as CSSProperties : { visibility: 'hidden' }}>
      {runs.map((run, r) => run.group
        ? <div key={`${run.group}-${r}`} role="group" aria-labelledby={`${listId}-g${r}`} className={styles.groupRun}>
            <div id={`${listId}-g${r}`} role="presentation" className={styles.group}>{run.group}</div>
            {run.items.map((option, i) => row(option, run.start + i))}
          </div>
        : run.items.map((option, i) => row(option, run.start + i)))}
    </div>, menuRoot)}
  </div>;
}

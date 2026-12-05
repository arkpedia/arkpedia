import type { ComponentPropsWithoutRef } from 'react';

type Props = ComponentPropsWithoutRef<'button'> & {
  onMoveUp?: () => void;
  onMoveDown?: () => void;
};

/** The queue and planner share a pointer grip with one-step keyboard movement. */
export default function ReorderHandle({ onMoveUp, onMoveDown, className, ...props }: Props) {
  return <button {...props} type="button" className={`btn-bare reorder-grip ${className}`}
    onKeyDown={event => {
      const move = event.key === 'ArrowUp' ? onMoveUp : event.key === 'ArrowDown' ? onMoveDown : undefined;
      if (move) {
        event.preventDefault();
        const handle = event.currentTarget;
        move();
        requestAnimationFrame(() => handle.focus({ preventScroll: true }));
      }
    }}><span aria-hidden="true">⠿</span></button>;
}

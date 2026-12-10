import type { ReactNode } from 'react';

/**
 * The dorm preview's box: its toolbar row and a stage of the room's size. It stands in while
 * the preview or the 3D room loads its code, because next/dynamic draws nothing meanwhile and
 * the page below the room then moved ~490px under the reader (and the reward tabs with it).
 */
export default function DormPreviewBox({ children }: { children?: ReactNode }) {
  return (
    <div className="event-dorm-preview" aria-hidden={children ? undefined : true}>
      <div className="event-dorm-toolbar" />
      <div className="event-dorm-stage event-dorm-stage-3d">{children}</div>
    </div>
  );
}

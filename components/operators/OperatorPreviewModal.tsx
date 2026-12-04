import { OperatorPreview, type OperatorPreviewItem } from './OperatorPreview';

export type { OperatorPreviewItem };

/* The /gacha and home-page operator preview: OperatorPreview rendered in the top layer
   as a native modal <dialog> so it stacks above any parent modal dialog cleanly. */
export default function OperatorPreviewModal({ item, onClose }: { item: OperatorPreviewItem; onClose: () => void }) {
  return <OperatorPreview item={item} onClose={onClose} nativeModal />;
}

import SegmentedControl from '@/components/ui/SegmentedControl';
import { EDITION_NAME } from '@/lib/edition/editions';
import type { UpdateAudience } from '@/lib/site-updates/types';

const options = [
  { value: 'arknights', label: EDITION_NAME.arknights },
  { value: 'endfield', label: EDITION_NAME.endfield },
  { value: 'both', label: 'Both' },
] as const;

/** The announcement editor and release notes write the same payload. */
export default function UpdateEdition({ value = 'arknights', onChange }: {
  value?: UpdateAudience;
  onChange: (edition: UpdateAudience) => void;
}) {
  return <div>
    <span className="label-tag">What’s new</span>
    <SegmentedControl label="What’s new edition" options={options} value={value} onChange={onChange} />
  </div>;
}

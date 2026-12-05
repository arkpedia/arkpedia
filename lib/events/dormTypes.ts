import type { ChibiModel } from '@/lib/operators/chibi';

export interface DormOperatorChibi {
  name: string;
  rarity: number;
  iconPath: string;
  model: ChibiModel;
}

export type BattleRow =
  | { text:string; speaker?:string; choices?:never }
  | { choices:{ label:string; value:string }[]; text?:never; speaker?:never };
export function battleBucket(stageId:string):number;
export function validBattleRows(rows:unknown):rows is BattleRow[];

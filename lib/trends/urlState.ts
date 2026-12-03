/**
 * Per-operator choices in the Trends address: "svrash:3,surtr:2". Ids are calculator
 * profile ids, values whatever the choice allows (a skill slot, a module stage).
 */
export function readChoices(value: string, valid: RegExp) {
  const choices = new Map<string, string>();
  for (const token of value.split(',')) {
    const match = /^([a-z0-9_]+):([^:]+)$/.exec(token);
    if (match && valid.test(match[2])) choices.set(match[1], match[2]);
  }
  return choices;
}

export function writeChoices(choices: ReadonlyMap<string, string | number>) {
  return [...choices].map(([id, value]) => `${id}:${value}`).join(',');
}

/** The reader's chosen skill slot per operator, from the `os` parameter. */
export function readSkillChoices(value: string): Map<string, number> {
  return new Map([...readChoices(value, /^[1-3]$/)].map(([id, slot]) => [id, Number(slot)]));
}

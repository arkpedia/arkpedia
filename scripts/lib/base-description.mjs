import { createHash } from 'node:crypto';

/**
 * A base skill's description as the audit fixture pins it: its words and numbers, without
 * capitals, spacing or the stray '<' one import left. The client changes those alone (Global's
 * 2026-12-16 patch wrote "Elite material" for "elite material" on 32 steps), and none changes
 * what a skill does.
 */
export const baseDescriptionHash = text => createHash('sha256').update(text.replace(/[\s<]+/g, '').toLowerCase()).digest('hex');

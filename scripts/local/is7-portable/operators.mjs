import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { assets, tables } from './sources.mjs';

// The small v5 sparse checkouts can still build the map on their own.
export async function operatorIndex() {
  const records = [];
  for (let rarity = 1; rarity <= 6; rarity++) {
    const folder = join(tables, '..', 'operators-' + rarity + 'star');
    const icons = ['', 'one', 'two', 'three', 'four', 'five', 'six'][rarity] + '-star-icons';
    const dir = join(assets, icons);
    if (!existsSync(folder)) continue;
    const files = existsSync(dir) ? readdirSync(dir) : [];
    const available = new Set(files);
    for (const file of readdirSync(folder).filter(name => name.endsWith('.json'))) {
      const op = JSON.parse(readFileSync(join(folder, file), 'utf8'));
      // IS7's unlockable Defender is present in the EN game table, but
      // his operator page has no standard release date.
      if (!op.internalName || (!op.characterInfo?.['Release Date'] && op.internalName !== 'char_4230_mcnist')) continue;
      const { name, branch, tags, internalName: id } = op;
      const paths = files.filter(path => {
        if (!path.startsWith(name + ' - ') || !path.endsWith('.webp')) return false;
        // Some alternate operators also have files under the original
        // name with an extra separator. Don't index these as a skin.
        const pieces = path.slice(name.length + 3).split(' - ');
        return pieces.length < 2 || !available.has(name + ' ' + pieces[0] + ' - Base.webp');
      });
      const base = name + ' - Base.webp';
      // The one-star folder has two Gallus files differing only by case.
      // Read the canonical blob without checking both out on Windows.
      if (!paths.includes(base) && rarity === 1 && existsSync(join(assets, '.git'))) paths.push(base);
      let icon;
      const portraits = [];
      for (const path of paths) {
        const source = existsSync(join(dir, path)) ? readFileSync(join(dir, path)) :
          execFileSync('git', ['-C', assets, 'show', 'HEAD:' + icons + '/' + path], { windowsHide: true });
        const picture = sharp(source);
        if (path === base) icon = 'data:image/webp;base64,' + (await picture.clone().resize(56, 56).webp({ quality: 78 }).toBuffer()).toString('base64');
        const pixels = await picture.resize(10, 10).ensureAlpha().raw().toBuffer();
        portraits.push(pixels.toString('base64'));
      }
      // Skill options, not evidence that a skill is unlocked or equipped.
      const controlSkills = (op.skills?.skillList ?? []).flatMap((skill, i) =>
        /\b(?:Stuns?|Freezes?|Binds?)\b/i.test(skill.levels?.[0]?.description ?? '') ? ['S' + (i + 1)] : []);
      if (op.name === 'Ines') controlSkills.push('Bind talent');
      if (op.name === 'Gnosis') controlSkills.push('stack Cold for Freeze');
      records.push({ id, name, controlSkills, rarity, profession: op.class, position: op.position, branch, tags, icon, portraits });
    }
  }
  console.log('IS7 operator records', records.length, 'with portraits', records.filter(op => op.icon).length);
  return records.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

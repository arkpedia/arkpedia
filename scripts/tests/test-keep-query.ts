import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { keepQuery } from '../../lib/routes/keepQuery';

test('a page redirect keeps the request\'s query', () => {
  assert.equal(keepQuery('/schedule', '/events?lang=ja'), '/schedule?lang=ja');
  assert.equal(keepQuery('/schedule', '/events?lang=ja&view=list'), '/schedule?lang=ja&view=list');
  assert.equal(keepQuery('/schedule', '/events'), '/schedule');
  assert.equal(keepQuery('/schedule', '/events?'), '/schedule');
  assert.equal(keepQuery('/stages/browse?s=1-7', '/x?lang=fr'), '/stages/browse?s=1-7&lang=fr');
});

/* A page's getServerSideProps redirect drops the query unless it is passed along: every one
   goes through keepQuery, so a previewed language survives an old address. */
test('every page redirect passes the query along', () => {
  const pages: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (at !== path.join('pages', 'api')) walk(at); } else if (/\.tsx?$/.test(entry.name)) pages.push(at);
    }
  };
  walk('pages');
  const redirects = pages.filter(file => /redirect:\s*\{/.test(fs.readFileSync(file, 'utf8')));
  assert.ok(redirects.length > 0, 'the census found the /events redirect');
  for (const file of redirects) assert.match(fs.readFileSync(file, 'utf8'), /destination:\s*keepQuery\(/, `${file}: redirect with keepQuery(destination, resolvedUrl)`);
});

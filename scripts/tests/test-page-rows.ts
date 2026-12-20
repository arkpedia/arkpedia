import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { packPageProps, unpackPageProps } from '../../lib/content/pageRows';
import { withPageRows } from '../../lib/content/server';

const json = (value: unknown) => JSON.parse(JSON.stringify(value));

test('row columns keep optional shapes, nested boundaries, key order and scalar types across JSON', () => {
  const rows = Array.from({ length: 120 }, (_, i) => i % 11 === 0 ? null : ({
    name: `オペレーター ${i} <&>`, rarity: i % 5, released: i % 2 === 0,
    repeated: [null, true, 0, '', '0'][i % 5], constant: 'unchanged', absent: undefined,
    ...(i % 3 === 0 ? { early: 0, late: null } : i % 3 === 1 ? { late: null, early: 0 } : {}),
    levels: Array.from({ length: i % 4 }, (_, j) => ({ value: i + j, effects: j ? [i, null, false] : [] })),
    options: i % 2 ? { fixed: false, order: [i] } : null,
  }));
  const props = { rows, untouched: rows, now: 0, __contentRelease: { release: 'test' }, __contentTables: { names: ['abc'] } };
  const original = JSON.stringify(props);
  const packed = packPageProps(props, ['rows']);
  assert.ok('__rowFields' in packed);
  assert.deepEqual(packed.__rowFields, ['rows']);
  assert.equal(packed.untouched, rows);
  assert.equal(packed.__contentRelease, props.__contentRelease);
  assert.equal(packed.__contentTables, props.__contentTables);
  assert.equal(JSON.stringify(props), original);
  const wire = json(packed);
  for (let i = 0; i < 2; i++) {
    const page = unpackPageProps<typeof props>(wire);
    assert.deepEqual(page, json(props));
    assert.equal(JSON.stringify(page), original);
    assert.equal(unpackPageProps(page), page);
  }
});

test('keyed rows and prototype-like names stay own data properties', () => {
  const keyed = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [
    ['__proto__', 'toString', 'constructor'][i] ?? String(i),
    { ['__proto__']: { value: i }, constructor: i, order: [i], dictionary: null },
  ]));
  const packed = packPageProps({ keyed }, ['keyed']);
  assert.ok('__rowFields' in packed);
  const page = unpackPageProps<{ keyed: typeof keyed }>(json(packed));
  assert.deepEqual(page.keyed, keyed);
  assert.equal(Object.getPrototypeOf(page.keyed), Object.prototype);
  assert.equal(Object.getPrototypeOf(page.keyed.__proto__), Object.prototype);
  assert.ok(Object.hasOwn(page.keyed.__proto__, '__proto__'));
});

test('empty, sparse and irregular fields pass through unchanged', () => {
  const props = {
    empty: [], small: [{ id: 0 }], sparse: Array<{ id: number }>(40),
    irregular: Array.from({ length: 40 }, (_, id) => ({ [id]: 1 })),
  };
  assert.equal(packPageProps(props, ['empty', 'small', 'sparse', 'irregular']), props);
  assert.equal(unpackPageProps(props), props);
});

test('real reviewed profiles shrink raw and gzipped, without changing the catalogue', () => {
  const { operators: profiles } = JSON.parse(readFileSync('config/dps-profiles.json', 'utf8')) as { operators: object[] };
  const before = JSON.stringify({ profiles });
  const after = JSON.stringify(packPageProps({ profiles }, ['profiles']));
  assert.ok(Buffer.byteLength(after) < Buffer.byteLength(before));
  assert.ok(gzipSync(after).length < gzipSync(before).length);
  assert.deepEqual(unpackPageProps(JSON.parse(after)), { profiles });
});

test('only reader-facing props are packed, preserving revalidation, exports and non-page results', async () => {
  const props = { rows: Array.from({ length: 30 }, (_, i) => ({ id: i, name: 'name' })) };
  const read = withPageRows<typeof props>(async () => ({ props, revalidate: 30 }), ['rows']);
  const previous = process.env.ARKPEDIA_EXPORT_CONTENT;
  try {
    delete process.env.ARKPEDIA_EXPORT_CONTENT;
    const result = await read({ revalidateReason: 'stale' });
    assert.ok('props' in result);
    assert.equal(result.revalidate, 30);
    const packed = result.props;
    assert.ok('__rowFields' in packed);
    assert.deepEqual(unpackPageProps(packed), props);
    const missing = { notFound: true, revalidate: 60 } as const;
    const redirect = { redirect: { destination: '/other', permanent: false } } as const;
    for (const other of [missing, redirect]) {
      assert.equal(await withPageRows<typeof props>(() => other, ['rows'])({}), other);
    }

    process.env.ARKPEDIA_EXPORT_CONTENT = '1';
    const exported = await read({ revalidateReason: 'build' });
    assert.ok('props' in exported);
    assert.equal(exported.props, props);
  } finally {
    if (previous === undefined) delete process.env.ARKPEDIA_EXPORT_CONTENT;
    else process.env.ARKPEDIA_EXPORT_CONTENT = previous;
  }
});

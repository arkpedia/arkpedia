import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { packPageProps, restorePageProps, unpackPageProps } from '../../lib/content/pageRows';
import { withPageRows, withPageTransport } from '../../lib/content/server';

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

test('larger text dictionaries are limited to named columns with substantial repetition', () => {
  const rows = Array.from({ length: 100 }, (_, i) => {
    const text = i % 20 === 0 ? null : `${i % 50} ${'quoted <&> text '.repeat(10)}`;
    return { badges: [{ text, unchanged: text, short: String(i % 50), unique: `${text} ${i}`, numeric: i % 50 }] };
  });
  const props = { rows };
  const standard = json(packPageProps(props, ['rows']));
  const indexed = json(packPageProps(props, ['rows'], { indexText: ['text', 'short', 'unique', 'numeric'] }));
  const before = standard.rows.groups[0].badges.items.groups[0];
  const after = indexed.rows.groups[0].badges.items.groups[0];
  assert.ok(Array.isArray(before.text));
  assert.ok(after.text.dictionary.includes(null));
  assert.deepEqual({ ...after, text: before.text }, before);
  assert.deepEqual(unpackPageProps(indexed), props);
  assert.ok(JSON.stringify(standard).length - JSON.stringify(indexed).length > 4096);
});

test('route restoration follows shared row unpacking and leaves ordinary props alone', async () => {
  const props = {
    entries: Array.from({ length: 20 }, (_, id) => ({ id, label: 'Repeated' })),
    now: 123, __contentRelease: { release: 'same-build' }, __contentTables: { items: ['one'] },
  };
  const encode = ({ entries, ...rest }: typeof props) => ({ ...rest, rows: entries });
  const read = withPageTransport(() => ({ props, revalidate: 15 }), page => packPageProps(encode(page), ['rows']));
  const Page = {
    restorePageProps(value: typeof props | ReturnType<typeof encode>) {
      if ('entries' in value) return value;
      const { rows, ...rest } = value;
      assert.ok(Array.isArray(rows), 'shared columns have already been restored');
      return { ...rest, entries: rows };
    },
  };
  const previous = process.env.ARKPEDIA_EXPORT_CONTENT;
  try {
    delete process.env.ARKPEDIA_EXPORT_CONTENT;
    const result = await read({ revalidateReason: 'stale' });
    assert.ok('props' in result && '__rowFields' in result.props);
    assert.equal(result.revalidate, 15);
    const wire = json(result.props);
    assert.deepEqual(restorePageProps(Page, wire), props);
    assert.deepEqual(restorePageProps({}, wire), encode(props));
    assert.equal(restorePageProps(Page, props), props);
    assert.equal(restorePageProps({}, props), props);
    process.env.ARKPEDIA_EXPORT_CONTENT = '1';
    const exported = await read({ revalidateReason: 'build' });
    assert.ok('props' in exported);
    assert.equal(exported.props, props);
  } finally {
    if (previous === undefined) delete process.env.ARKPEDIA_EXPORT_CONTENT;
    else process.env.ARKPEDIA_EXPORT_CONTENT = previous;
  }
});

test('reviewed profiles round-trip through page columns without changing the catalogue', () => {
  const { operators: profiles } = JSON.parse(readFileSync('config/dps-profiles.json', 'utf8')) as { operators: object[] };
  const page = json(packPageProps({ profiles }, ['profiles']));
  assert.deepEqual(page.__rowFields, ['profiles']);
  assert.deepEqual(unpackPageProps(page), { profiles });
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

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { joinPages, reloadPages } from './pages';

/** A list of `n` matches served ten at a time, as data/localApi does. */
const server = (n: number) => async (cursor: string) => {
  const from = Number(cursor);
  const all = Array.from({ length: n }, (_, i) => ({ id: i }));
  return { items: all.slice(from, from + 10), next_cursor: from + 10 < n ? String(from + 10) : null };
};

test('pages join in order, and an item that moved to an earlier page is listed once', () => {
  assert.deepEqual(joinPages([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }]).map((x) => x.id), [1, 2, 3]);
  const noIds: { id?: number; n: number }[] = [{ n: 1 }, { n: 1 }];
  assert.equal(joinPages(noIds, noIds).length, 4);
});

test('a refresh loads as many further pages as were open, so the list keeps its length', async () => {
  const r = await reloadPages('10', () => 2, server(44));
  assert.deepEqual([r.items.length, r.items[0].id, r.cursor, r.pages], [20, 10, '30', 2]);
});

test('a refresh stops at the end of a list that got shorter', async () => {
  const r = await reloadPages('10', () => 3, server(15));
  assert.deepEqual([r.items.length, r.cursor, r.pages], [5, null, 1]);
  assert.deepEqual(await reloadPages(null, () => 3, server(8)), { items: [], cursor: null, pages: 0 });
});

test('a page opened during the refresh is refreshed too', async () => {
  let open = 1;
  const load = server(44);
  const r = await reloadPages('10', () => open, async (c) => {
    open = 2;
    return load(c);
  });
  assert.equal(r.pages, 2);
});

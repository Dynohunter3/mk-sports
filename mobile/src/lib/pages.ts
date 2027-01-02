/** Lists loaded a page at a time (api/paged.ts): joining the pages, and refreshing the ones already loaded. */

export type Page<T> = { items: T[]; next_cursor: string | null };

/** The pages as one list. An item that moved to an earlier page after its old page was loaded is listed once. */
export function joinPages<T extends { id?: string | number }>(first: T[], extra: T[]): T[] {
  if (!extra.length) return first;
  const seen = new Set<string | number>();
  return [...first, ...extra].filter((x) => {
    if (x.id === undefined) return true;
    if (seen.has(x.id)) return false;
    seen.add(x.id);
    return true;
  });
}

/**
 * The pages after the first again, from the refreshed first page's cursor. `wanted` is asked before each page, so one
 * loaded in the meantime is refreshed too.
 */
export async function reloadPages<T>(cursor: string | null, wanted: () => number, load: (cursor: string) => Promise<Page<T>>) {
  const items: T[] = [];
  let pages = 0;
  while (cursor && pages < wanted()) {
    const page = await load(cursor);
    items.push(...page.items);
    cursor = page.next_cursor;
    pages += 1;
  }
  return { items, cursor, pages };
}

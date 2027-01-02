import { useCallback, useEffect, useRef, useState } from 'react';

import { joinPages, type Page, reloadPages } from '@/lib/pages';

import { useApi, UseApiOptions } from './cache';
import { api } from './client';

const pageAt = <T,>(path: string, cursor: string) => api<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(cursor)}`);

/** First page via the offline cache; further pages are fetched on demand (paginated lists keep payloads small). */
export function usePaged<T extends { id?: string | number }>(path: string | null, opts?: UseApiOptions) {
  const first = useApi<Page<T>>(path, opts);
  const [extra, setExtra] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const pathRef = useRef(path);
  /** How many pages after the first are loaded. */
  const opened = useRef(0);

  useEffect(() => {
    pathRef.current = path;
    opened.current = 0;
    setExtra([]);
    setCursor(null);
  }, [path]);

  // the first page was loaded or refreshed (every minute while polling). The further pages stay on screen while they
  // are refreshed too: dropping them shortened the list, which jumped back up under whoever was reading its end
  useEffect(() => {
    if (!path || !first.data) return;
    if (!opened.current) {
      setCursor(first.data.next_cursor);
      return;
    }
    let stale = false;
    reloadPages<T>(first.data.next_cursor, () => opened.current, (c) => pageAt<T>(path, c))
      .then((r) => {
        if (stale) return;
        opened.current = r.pages;
        setExtra(r.items);
        setCursor(r.cursor);
      })
      .catch(() => undefined); // keep what we have; the next refresh tries again
    return () => {
      stale = true;
    };
  }, [path, first.data]);

  const loadMore = useCallback(async () => {
    if (!path || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await pageAt<T>(path, cursor);
      if (pathRef.current !== path) return;
      opened.current += 1;
      setExtra((cur) => [...cur, ...page.items]);
      setCursor(page.next_cursor);
    } catch {
      // keep what we have; the user can scroll again to retry
    } finally {
      setLoadingMore(false);
    }
  }, [path, cursor, loadingMore]);

  return { ...first, items: joinPages(first.data?.items ?? [], extra), hasMore: !!cursor, loadMore, loadingMore };
}

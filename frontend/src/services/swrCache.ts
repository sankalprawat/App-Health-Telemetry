"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isAbortError } from "@/services/http";

interface CacheEntry<T = unknown> {
  data: T;
  updatedAt: number;
}

const DEFAULT_STALE_TIME_MS = 15_000;

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
const listeners = new Map<string, Set<() => void>>();

function notifyKey(key: string): void {
  const subs = listeners.get(key);
  if (!subs) return;
  subs.forEach((cb) => cb());
}

function subscribeKey(key: string, cb: () => void): () => void {
  let subs = listeners.get(key);
  if (!subs) {
    subs = new Set();
    listeners.set(key, subs);
  }
  subs.add(cb);
  return () => {
    const current = listeners.get(key);
    if (!current) return;
    current.delete(cb);
    if (current.size === 0) {
      listeners.delete(key);
    }
  };
}

export function getCachedData<T>(key: string): T | undefined {
  const entry = cache.get(key);
  return entry ? (entry.data as T) : undefined;
}

export function setCachedData<T>(key: string, data: T): void {
  cache.set(key, { data, updatedAt: Date.now() });
  notifyKey(key);
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    for (const key of Array.from(cache.keys())) {
      const entry = cache.get(key);
      if (entry) {
        cache.set(key, { data: entry.data, updatedAt: 0 });
      }
      notifyKey(key);
    }
    return;
  }

  for (const key of Array.from(cache.keys())) {
    if (key.startsWith(prefix)) {
      const entry = cache.get(key);
      if (entry) {
        cache.set(key, { data: entry.data, updatedAt: 0 });
      }
      notifyKey(key);
    }
  }
}

export function clearAllCache(): void {
  const affectedKeys = new Set<string>([
    ...cache.keys(),
    ...listeners.keys(),
  ]);
  cache.clear();
  inflight.clear();
  affectedKeys.forEach((key) => notifyKey(key));
}

function isFresh(key: string, staleTimeMs: number): boolean {
  const entry = cache.get(key);
  if (!entry) return false;
  return Date.now() - entry.updatedAt < staleTimeMs;
}

function runSharedFetch<T>(
  key: string,
  fetcher: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const controller = new AbortController();
  const promise = fetcher(controller.signal)
    .then((result) => {
      setCachedData(key, result);
      return result;
    })
    .finally(() => {
      if (inflight.get(key) === promise) {
        inflight.delete(key);
      }
    });

  inflight.set(key, promise);
  return promise;
}

export function prefetchQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  staleTimeMs = DEFAULT_STALE_TIME_MS
): void {
  if (!key) return;
  if (isFresh(key, staleTimeMs) || inflight.has(key)) return;
  void runSharedFetch(key, () => fetcher()).catch(() => {
    // Silent best-effort hover prefetch
  });
}

export interface UseCachedQueryOptions {
  staleTimeMs?: number;
  refreshTick?: number;
}

export interface UseCachedQueryResult<T> {
  data: T | undefined;
  error: string | null;
  isLoading: boolean;
  isValidating: boolean;
  mutate: (updater: T | ((prev: T | undefined) => T | undefined)) => void;
}

export function useCachedQuery<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options?: UseCachedQueryOptions
): UseCachedQueryResult<T> {
  const staleTimeMs = options?.staleTimeMs ?? DEFAULT_STALE_TIME_MS;
  const refreshTick = options?.refreshTick ?? 0;

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [version, setVersion] = useState(0);
  const [trackedKey, setTrackedKey] = useState<string | null>(key);
  const [error, setError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState<boolean>(false);

  if (trackedKey !== key) {
    setTrackedKey(key);
    setError(null);
  }

  useEffect(() => {
    if (!key) return;
    return subscribeKey(key, () => {
      setVersion((v) => v + 1);
    });
  }, [key]);

  const lastRefreshTickRef = useRef(refreshTick);

  useEffect(() => {
    if (!key) {
      setIsValidating(false);
      return;
    }

    const forceRefresh = lastRefreshTickRef.current !== refreshTick;
    lastRefreshTickRef.current = refreshTick;

    if (!forceRefresh && isFresh(key, staleTimeMs) && !inflight.has(key)) {
      setIsValidating(false);
      return;
    }

    let cancelled = false;
    setIsValidating(true);

    runSharedFetch(key, (signal) => fetcherRef.current(signal))
      .then(() => {
        if (!cancelled) {
          setError(null);
        }
      })
      .catch((err) => {
        if (cancelled || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Failed to load data.");
      })
      .finally(() => {
        if (!cancelled) {
          setIsValidating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [key, staleTimeMs, refreshTick, version]);

  const mutate = useCallback(
    (updater: T | ((prev: T | undefined) => T | undefined)) => {
      if (!key) return;
      const prev = getCachedData<T>(key);
      const next =
        typeof updater === "function"
          ? (updater as (prev: T | undefined) => T | undefined)(prev)
          : updater;
      if (next !== undefined) {
        setCachedData(key, next);
      }
    },
    [key]
  );

  const data = key ? getCachedData<T>(key) : undefined;
  const isLoading = Boolean(key) && data === undefined && !error;

  return {
    data,
    error,
    isLoading,
    isValidating,
    mutate,
  };
}

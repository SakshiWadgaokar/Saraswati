'use client';

const API_BASE = '/api/v1';

export class ApiError extends Error {
  statusCode: number;
  errorCode: string;
  fieldErrors?: Record<string, string[]>;

  constructor(
    message: string,
    statusCode: number,
    errorCode = 'API_ERROR',
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.fieldErrors = fieldErrors;
  }
}

let accessTokenMemory: string | null = null;
let csrfTokenMemory: string | null = null;
let refreshPromise: Promise<{ accessToken: string | null; user?: any }> | null = null;

// O(1) In-Memory Stale-While-Revalidate (SWR) GET cache + in-flight deduplication
interface CacheEntry {
  data: any;
  freshUntil: number;
  staleUntil: number;
}
const getCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, Promise<any>>();

const STATIC_CACHE_PREFIXES = [
  '/inventory/uoms',
  '/inventory/categories',
  '/inventory/locations',
  '/finance/expense-categories',
];

const NO_CACHE_PREFIXES = [
  '/auth/',
  '/documents/',
  '/reports/search',
  '/dealers/profile-updates',
  '/inventory/balances',
  '/inventory/items',
  '/inventory/transactions',
  '/inventory/low-stock',
  '/scrap',
  '/job-cards',
];

function getCacheWindows(path: string): { freshMs: number; staleMs: number } {
  if (NO_CACHE_PREFIXES.some((p) => path.startsWith(p))) {
    return { freshMs: 0, staleMs: 0 };
  }
  if (STATIC_CACHE_PREFIXES.some((p) => path.startsWith(p))) {
    return { freshMs: 300_000, staleMs: 900_000 }; // 5m fresh, 15m SWR
  }
  return { freshMs: 60_000, staleMs: 300_000 }; // 60s fresh, 5m SWR
}

export function clearApiCache() {
  getCache.clear();
  inFlightGets.clear();
}

export function setAuthTokens(accessToken: string | null, csrfToken?: string | null) {
  accessTokenMemory = accessToken;
  if (csrfToken !== undefined) {
    csrfTokenMemory = csrfToken;
  }
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

export async function refreshSessionWithUser(): Promise<{ accessToken: string | null; user?: any }> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const csrf = csrfTokenMemory || readCookie('erp_csrf_token') || '';
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
      });
      if (!res.ok) {
        accessTokenMemory = null;
        return { accessToken: null };
      }
      const data = await res.json();
      accessTokenMemory = data.accessToken ?? null;
      if (data.csrfToken) csrfTokenMemory = data.csrfToken;
      return { accessToken: accessTokenMemory, user: data.user };
    } catch {
      accessTokenMemory = null;
      return { accessToken: null };
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function refreshAccessToken(): Promise<string | null> {
  const res = await refreshSessionWithUser();
  return res.accessToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string; skipAuthRefresh?: boolean; skipCache?: boolean } = {},
): Promise<T> {
  const { idempotencyKey, skipAuthRefresh, skipCache, headers, ...rest } = options;
  const method = (rest.method || 'GET').toUpperCase();
  const isGet = method === 'GET';

  // Any mutation immediately invalidates cached GET responses so subsequent reads are 100% live
  if (!isGet) {
    getCache.clear();
  }

  const { freshMs, staleMs } = isGet && !skipCache ? getCacheWindows(path) : { freshMs: 0, staleMs: 0 };

  const execute = async (): Promise<T> => {
    const mergedHeaders: Record<string, string> = {
      ...(rest.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(headers as Record<string, string>),
    };

    if (accessTokenMemory) {
      mergedHeaders['Authorization'] = `Bearer ${accessTokenMemory}`;
    }
    if (idempotencyKey) {
      mergedHeaders['Idempotency-Key'] = idempotencyKey;
    }

    let res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      credentials: 'include',
      headers: mergedHeaders,
    });

    if (res.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/login')) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        mergedHeaders['Authorization'] = `Bearer ${refreshed}`;
        res = await fetch(`${API_BASE}${path}`, {
          ...rest,
          credentials: 'include',
          headers: mergedHeaders,
        });
      }
    }

    const contentType = res.headers.get('content-type') || '';
    const body = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      const errBody = typeof body === 'object' && body !== null ? body : { message: String(body) };
      throw new ApiError(
        errBody.message || 'Request failed',
        res.status,
        errBody.errorCode || 'REQUEST_FAILED',
        errBody.fieldErrors,
      );
    }

    if (freshMs > 0) {
      const now = Date.now();
      getCache.set(path, {
        data: body,
        freshUntil: now + freshMs,
        staleUntil: now + staleMs,
      });
    }

    return body as T;
  };

  if (freshMs > 0) {
    const now = Date.now();
    const cached = getCache.get(path);
    if (cached && cached.freshUntil > now) {
      return cached.data as T;
    }
    if (cached && cached.staleUntil > now) {
      // Stale-while-revalidate: return O(1) cached data immediately & refresh silently in background
      if (!inFlightGets.has(path)) {
        const bg = execute()
          .catch(() => {})
          .finally(() => {
            inFlightGets.delete(path);
          });
        inFlightGets.set(path, bg);
      }
      return cached.data as T;
    }
    const existingFlight = inFlightGets.get(path);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }
    const p = execute().finally(() => {
      inFlightGets.delete(path);
    });
    inFlightGets.set(path, p);
    return p;
  }

  return execute();
}

/**
 * Silently warms a GET endpoint into the O(1) in-memory cache (used on hover and role warm-up).
 */
export function prefetchApi(path: string): void {
  if (!accessTokenMemory) return;
  const cached = getCache.get(path);
  if (cached && cached.freshUntil > Date.now()) return;
  if (inFlightGets.has(path)) return;
  void apiRequest(path).catch(() => {});
}

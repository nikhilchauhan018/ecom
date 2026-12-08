import { pageInputSchema, type PageStatus } from '../schema';
import type {
  FieldErrors,
  ListResult,
  PageRecord,
  PagesQuery,
  Result,
  Revision,
  ServiceError,
} from '../types';
import { issuesToErrors } from '../utils/errors';
import { validateImageFile } from '../utils/imageFile';
import { adminAuthStore } from '../../services/api/adminAuth';
import { removePageFromMenus, syncPageToMenus } from '../../services/api/appearance';

/**
 * Live API client for the CMS Pages section (/api/admin/pages/* and /api/pages/*).
 * Preserves the exact Result<T> contract expected by all admin Pages components.
 */

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

const ADMIN_BASE = `${API_ORIGIN}/api/admin/pages`;
const PUBLIC_BASE = `${API_ORIGIN}/api/pages`;

const MAX_BULK_IDS = 100;
const MAX_SEARCH_LENGTH = 100;

const listeners = new Set<() => void>();
const pageCache = new Map<number, PageRecord>();
const slugCache = new Map<string, PageRecord>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

function cacheUpsert(page: PageRecord): void {
  const prev = pageCache.get(page.id);
  if (prev && prev.slug !== page.slug) {
    slugCache.delete(prev.slug);
  }
  pageCache.set(page.id, page);
  if (page.status === 'published') {
    slugCache.set(page.slug, page);
  } else {
    slugCache.delete(page.slug);
  }
}

function cacheRemove(id: number): PageRecord | null {
  const prev = pageCache.get(id) ?? null;
  if (prev) {
    pageCache.delete(id);
    slugCache.delete(prev.slug);
  }
  return prev;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const ok = <T,>(data: T): Result<T> => ({ ok: true, data: clone(data) });
const fail = (
  code: ServiceError['code'],
  message: string,
  fieldErrors?: FieldErrors,
): Result<never> => ({
  ok: false,
  error: fieldErrors ? { code, message, fieldErrors } : { code, message },
});

function mapStatusToErrorCode(status: number, serverCode?: string): ServiceError['code'] {
  if (
    serverCode === 'VALIDATION' ||
    serverCode === 'NOT_FOUND' ||
    serverCode === 'CONFLICT' ||
    serverCode === 'FORBIDDEN'
  ) {
    return serverCode;
  }
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 403 || status === 401) return 'FORBIDDEN';
  return 'VALIDATION';
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  auth?: boolean;
  base?: string;
}

async function pagesRequest<T>(path: string, options: RequestOptions = {}): Promise<Result<T>> {
  const { method = 'GET', body, formData, auth = true, base = ADMIN_BASE } = options;
  const headers: Record<string, string> = {};
  if (!formData) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = adminAuthStore.getToken();
    if (!token) {
      return fail('FORBIDDEN', 'Admin session required. Please sign in again.');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    return fail('VALIDATION', 'Unable to reach the store API server. Please try again.');
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  let payload: Record<string, unknown> = {};
  if (isJson) {
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  }

  if (response.status === 401 && auth) {
    adminAuthStore.clearSession();
  }

  if (!response.ok || !isJson) {
    const serverCode = typeof payload.code === 'string' ? payload.code : undefined;
    const message =
      typeof payload.error === 'string' && payload.error
        ? payload.error
        : !isJson
          ? 'Service is temporarily unavailable. Please try again shortly.'
          : 'Request failed.';
    const fieldErrors =
      payload.fieldErrors && typeof payload.fieldErrors === 'object'
        ? (payload.fieldErrors as FieldErrors)
        : undefined;
    return fail(mapStatusToErrorCode(response.status, serverCode), message, fieldErrors);
  }

  return ok(payload as T);
}

function validIds(ids: unknown): number[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK_IDS) return null;
  return ids.every((n) => Number.isInteger(n) && n > 0) ? (ids as number[]) : null;
}

export function setPagesServiceLatency(_ms: number): void {
  // No-op in live API mode; retained for compatibility.
}

export function resetPagesDb(): void {
  pageCache.clear();
  slugCache.clear();
  notify();
}

export function subscribePages(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listAllPagesSync(): PageRecord[] {
  return clone(Array.from(pageCache.values())).sort((a, b) => a.name.localeCompare(b.name));
}

export function getPublishedPageBySlug(slug: string): PageRecord | null {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  const cached = slugCache.get(normalized);
  return cached && cached.status === 'published' ? clone(cached) : null;
}

export async function fetchAllPages(): Promise<PageRecord[]> {
  const res = await listPages({
    search: '',
    status: 'all',
    template: 'all',
    page: 1,
    pageSize: 100,
  });
  if (!res.ok) return listAllPagesSync();
  return listAllPagesSync();
}

export async function fetchPublishedPageBySlug(slug: string): Promise<PageRecord | null> {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return null;
  const res = await pagesRequest<PageRecord>(`/${encodeURIComponent(normalized)}`, {
    auth: false,
    base: PUBLIC_BASE,
  });
  if (!res.ok) {
    slugCache.delete(normalized);
    return null;
  }
  cacheUpsert(res.data);
  return res.data;
}

export function resolvePageImageUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/pages/media/') && API_ORIGIN) {
    return `${API_ORIGIN}${trimmed}`;
  }
  return trimmed;
}

export async function listPages(query: PagesQuery): Promise<Result<ListResult>> {
  const pageSize = Math.min(100, Math.max(5, Math.floor(query.pageSize) || 10));
  const search = query.search.trim().slice(0, MAX_SEARCH_LENGTH);
  const page = Math.max(1, Math.floor(query.page) || 1);

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    status: query.status,
    template: query.template,
  });
  if (search) params.set('search', search);

  const res = await pagesRequest<ListResult>(`?${params.toString()}`);
  if (res.ok) {
    res.data.items.forEach(cacheUpsert);
    notify();
  }
  return res;
}

export async function getPage(id: number): Promise<Result<PageRecord>> {
  const res = await pagesRequest<PageRecord>(`/${encodeURIComponent(String(id))}`);
  if (res.ok) {
    cacheUpsert(res.data);
  }
  return res;
}

export async function createPage(input: unknown): Promise<Result<PageRecord>> {
  const parsed = pageInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', 'Fix the highlighted fields.', issuesToErrors(parsed.error));
  }

  const res = await pagesRequest<PageRecord>('', {
    method: 'POST',
    body: parsed.data,
  });
  if (res.ok) {
    cacheUpsert(res.data);
    notify();
    if (typeof window !== 'undefined') syncPageToMenus(res.data);
  }
  return res;
}

export async function updatePage(
  id: number,
  input: unknown,
  note = 'Page updated',
): Promise<Result<PageRecord>> {
  const parsed = pageInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', 'Fix the highlighted fields.', issuesToErrors(parsed.error));
  }

  const prevSlug = pageCache.get(id)?.slug;
  const res = await pagesRequest<PageRecord>(`/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: { ...parsed.data, _note: note },
  });
  if (res.ok) {
    cacheUpsert(res.data);
    notify();
    if (typeof window !== 'undefined') syncPageToMenus(res.data, prevSlug);
  }
  return res;
}

export async function deletePage(id: number): Promise<Result<{ id: number }>> {
  const existing = pageCache.get(id) ?? null;
  const res = await pagesRequest<{ id: number }>(`/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  if (res.ok) {
    const removed = cacheRemove(id) ?? existing;
    notify();
    if (removed && typeof window !== 'undefined') removePageFromMenus(removed);
  }
  return res;
}

export async function bulkSetStatus(
  ids: number[],
  status: PageStatus,
): Promise<Result<{ updated: number }>> {
  const list = validIds(ids);
  if (!list) return fail('VALIDATION', 'Select between 1 and 100 pages.');
  if (status !== 'published' && status !== 'draft') {
    return fail('VALIDATION', 'Unknown status.');
  }

  const res = await pagesRequest<{ updated: number }>('/bulk-status', {
    method: 'POST',
    body: { ids: list, status },
  });
  if (res.ok) {
    list.forEach((id) => {
      const cached = pageCache.get(id);
      if (cached) {
        const updatedPage: PageRecord = {
          ...cached,
          status,
          updatedAt: new Date().toISOString(),
        };
        cacheUpsert(updatedPage);
        if (typeof window !== 'undefined') syncPageToMenus(updatedPage);
      }
    });
    notify();
  }
  return res;
}

export async function bulkDelete(
  ids: number[],
): Promise<Result<{ deleted: number; skipped: number }>> {
  const list = validIds(ids);
  if (!list) return fail('VALIDATION', 'Select between 1 and 100 pages.');

  const res = await pagesRequest<{ deleted: number; skipped: number }>('/bulk-delete', {
    method: 'POST',
    body: { ids: list },
  });
  if (res.ok) {
    list.forEach((id) => {
      const cached = pageCache.get(id);
      if (cached && !cached.isSystem) {
        cacheRemove(id);
        if (typeof window !== 'undefined') removePageFromMenus(cached);
      }
    });
    notify();
  }
  return res;
}

export async function listRevisions(pageId: number): Promise<Result<Revision[]>> {
  const res = await pagesRequest<{ items: Revision[] }>(
    `/${encodeURIComponent(String(pageId))}/revisions`,
  );
  if (!res.ok) return res;
  return ok(res.data.items);
}

export async function restoreRevision(
  pageId: number,
  revisionId: string,
): Promise<Result<PageRecord>> {
  const prevSlug = pageCache.get(pageId)?.slug;
  const res = await pagesRequest<PageRecord>(
    `/${encodeURIComponent(String(pageId))}/revisions/${encodeURIComponent(revisionId)}/restore`,
    { method: 'POST', body: {} },
  );
  if (res.ok) {
    cacheUpsert(res.data);
    notify();
    if (typeof window !== 'undefined') syncPageToMenus(res.data, prevSlug);
  }
  return res;
}

export async function uploadImage(file: File): Promise<Result<{ url: string }>> {
  const check = await validateImageFile(file);
  if (!check.ok) return fail('VALIDATION', check.error);

  const formData = new FormData();
  formData.append('image', file);
  const res = await pagesRequest<{ url: string }>('/upload-image', {
    method: 'POST',
    formData,
  });
  if (!res.ok) return res;
  return ok({ url: resolvePageImageUrl(res.data.url) });
}
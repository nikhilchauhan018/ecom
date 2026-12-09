import type {
  FieldErrors,
  PostRecord,
  PostsList,
  PostsQuery,
  Result,
  ServiceError,
  Term,
  TermKind,
  TermWithCount,
} from '../types';
import { issuesToErrors, validateImageFile } from '../utils';
import { postInputSchema, termInputSchema } from '../schema';
import { adminAuthStore } from '../../../admin/services/api/adminAuth';

/**
 * Live API client for the Blog section (/api/admin/blog/* and /api/blog/*).
 * Preserves the exact Result<T> contract expected by all Blog admin and storefront components.
 */

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

const ADMIN_BASE = `${API_ORIGIN}/api/admin/blog`;
const PUBLIC_BASE = `${API_ORIGIN}/api/blog`;

const MAX_SEARCH_LENGTH = 100;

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

async function blogRequest<T>(path: string, options: RequestOptions = {}): Promise<Result<T>> {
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

export function setBlogServiceLatency(_ms: number): void {
  // No-op in live API mode; retained for compatibility.
}

export function resetBlogDb(): void {
  // No-op in live API mode; retained for compatibility.
}

export function resolveBlogImageUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/blog/media/') && API_ORIGIN) {
    return `${API_ORIGIN}${trimmed}`;
  }
  return trimmed;
}

function buildPostsQueryString(query: PostsQuery): string {
  const pageSize = Math.min(50, Math.max(5, Math.floor(query.pageSize) || 10));
  const search = query.search.trim().slice(0, MAX_SEARCH_LENGTH);
  const page = Math.max(1, Math.floor(query.page) || 1);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    status: query.status,
    categoryId: String(query.categoryId),
  });
  if (search) params.set('search', search);
  return `?${params.toString()}`;
}

export async function listPublicPosts(query: PostsQuery): Promise<Result<PostsList>> {
  return blogRequest<PostsList>(`/posts${buildPostsQueryString(query)}`, {
    auth: false,
    base: PUBLIC_BASE,
  });
}

export async function listPublicTerms(kind: TermKind): Promise<Result<TermWithCount[]>> {
  const res = await blogRequest<{ items: TermWithCount[] }>(`/terms/${encodeURIComponent(kind)}`, {
    auth: false,
    base: PUBLIC_BASE,
  });
  if (!res.ok) return res;
  return ok(res.data.items);
}

export async function listPosts(query: PostsQuery): Promise<Result<PostsList>> {
  if (!adminAuthStore.getToken() && query.status === 'published') {
    return listPublicPosts(query);
  }
  return blogRequest<PostsList>(`/posts${buildPostsQueryString(query)}`);
}

export async function getPost(id: number): Promise<Result<PostRecord>> {
  return blogRequest<PostRecord>(`/posts/${encodeURIComponent(String(id))}`);
}

export async function getPublishedPostBySlug(slug: string): Promise<Result<PostRecord>> {
  const normalized = String(slug || '').trim().toLowerCase();
  if (!normalized) return fail('NOT_FOUND', 'This article is not available.');
  return blogRequest<PostRecord>(`/posts/${encodeURIComponent(normalized)}`, {
    auth: false,
    base: PUBLIC_BASE,
  });
}

export async function createPost(input: unknown): Promise<Result<PostRecord>> {
  const parsed = postInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', 'Fix the highlighted fields.', issuesToErrors(parsed.error));
  }
  return blogRequest<PostRecord>('/posts', {
    method: 'POST',
    body: parsed.data,
  });
}

export async function updatePost(id: number, input: unknown): Promise<Result<PostRecord>> {
  const parsed = postInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', 'Fix the highlighted fields.', issuesToErrors(parsed.error));
  }
  return blogRequest<PostRecord>(`/posts/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: parsed.data,
  });
}

export async function deletePost(id: number): Promise<Result<{ id: number }>> {
  return blogRequest<{ id: number }>(`/posts/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function listTerms(kind: TermKind): Promise<Result<TermWithCount[]>> {
  if (!adminAuthStore.getToken()) {
    return listPublicTerms(kind);
  }
  const res = await blogRequest<{ items: TermWithCount[] }>(`/terms/${encodeURIComponent(kind)}`);
  if (!res.ok) return res;
  return ok(res.data.items);
}

export async function createTerm(kind: TermKind, input: unknown): Promise<Result<Term>> {
  const parsed = termInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', 'Fix the highlighted fields.', issuesToErrors(parsed.error));
  }
  return blogRequest<Term>(`/terms/${encodeURIComponent(kind)}`, {
    method: 'POST',
    body: parsed.data,
  });
}

export async function updateTerm(
  kind: TermKind,
  id: number,
  input: unknown,
): Promise<Result<Term>> {
  const parsed = termInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail('VALIDATION', 'Fix the highlighted fields.', issuesToErrors(parsed.error));
  }
  return blogRequest<Term>(`/terms/${encodeURIComponent(kind)}/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: parsed.data,
  });
}

export async function deleteTerm(kind: TermKind, id: number): Promise<Result<{ id: number }>> {
  return blogRequest<{ id: number }>(
    `/terms/${encodeURIComponent(kind)}/${encodeURIComponent(String(id))}`,
    { method: 'DELETE' },
  );
}

export async function uploadImage(file: File): Promise<Result<{ url: string }>> {
  const check = await validateImageFile(file);
  if (!check.ok) return fail('VALIDATION', check.error);

  const formData = new FormData();
  formData.append('image', file);
  const res = await blogRequest<{ url: string }>('/upload-image', {
    method: 'POST',
    formData,
  });
  if (!res.ok) return res;
  return ok({ url: res.data.url });
}

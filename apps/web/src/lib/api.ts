/**
 * Cliente HTTP de la API. Usa cookies httpOnly (mismo origen) y reenvía el token CSRF.
 * Si el token de acceso expiró, intenta renovar la sesión una vez y repite la solicitud.
 */
export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  correlationId?: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiErrorBody,
  ) {
    super(body.message);
  }
  get code() {
    return this.body.code;
  }
  /** Mensajes de detalle (validaciones) listos para mostrar. */
  get details(): string[] {
    return Array.isArray(this.body.details) ? (this.body.details as unknown[]).map(String) : [];
  }
}

const BASE = '/api/v1';

function csrfToken(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith('atylab_csrf='))
    ?.split('=')[1];
}

let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'x-csrf-token': csrfToken() ?? '' },
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export async function api<T>(
  path: string,
  options: { method?: Method; body?: unknown; query?: Record<string, unknown> } = {},
  retry = true,
): Promise<T> {
  const method = options.method ?? 'GET';
  const qs = options.query
    ? '?' +
      new URLSearchParams(
        Object.entries(options.query)
          .filter(([, v]) => v !== undefined && v !== null && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : '';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['x-csrf-token'] = csrfToken() ?? '';

  const res = await fetch(`${BASE}${path}${qs}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (
    res.status === 401 &&
    retry &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/mfa/verify') &&
    !path.startsWith('/auth/refresh')
  ) {
    if (await refreshSession()) return api<T>(path, options, false);
  }
  if (!res.ok) {
    let body: ApiErrorBody;
    try {
      body = await res.json();
    } catch {
      body = {
        statusCode: res.status,
        code: 'ERROR',
        message: 'Error de comunicación con el servidor',
      };
    }
    throw new ApiError(res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

async function rawRequest(path: string, init: RequestInit, retry = true): Promise<Response> {
  const res = await fetch(`${BASE}${path}`, { credentials: 'same-origin', ...init });
  if (res.status === 401 && retry && (await refreshSession())) return rawRequest(path, init, false);
  if (!res.ok) {
    let body: ApiErrorBody;
    try {
      body = await res.json();
    } catch {
      body = { statusCode: res.status, code: 'ERROR', message: 'No se pudo obtener el archivo' };
    }
    throw new ApiError(res.status, body);
  }
  return res;
}

/** Descarga un archivo de la API y lo entrega al navegador con el nombre que indica el servidor. */
export async function downloadFile(path: string): Promise<void> {
  const res = await rawRequest(path, { method: 'GET' });
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? 'archivo';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Envía un archivo con campos adicionales (multipart/form-data). */
export async function uploadFile<T>(
  path: string,
  file: File,
  fields: Record<string, string>,
): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('file', file);
  const res = await rawRequest(path, {
    method: 'POST',
    body: form,
    headers: { 'x-csrf-token': csrfToken() ?? '', Accept: 'application/json' },
  });
  return res.json() as Promise<T>;
}

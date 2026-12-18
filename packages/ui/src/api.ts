export class ApiError extends Error {
  constructor(public status: number, public code: string, public detail: any = null) { super(code); }
}
export type Env = { apiUrl: string; authMode: 'dev' | 'supabase'; supabaseUrl?: string; supabaseAnonKey?: string };

const KEY = 'gu.token';
export const tokenStore = {
  get: () => { try { return sessionStorage.getItem(KEY); } catch { return null; } },
  set: (t: string | null) => { try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* ignore */ } },
};

export function createApi(env: Env, getToken: () => string | null | Promise<string | null> = tokenStore.get) {
  async function request<T = any>(method: string, path: string, body?: unknown, opts: { form?: FormData; idem?: boolean } = {}): Promise<T> {
    const token = await getToken();
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (!opts.form && body !== undefined) headers['content-type'] = 'application/json';
    if (opts.idem && method !== 'GET') headers['idempotency-key'] = crypto.randomUUID();
    const r = await fetch(`${env.apiUrl}${path}`, { method, headers, body: opts.form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
    const text = await r.text();
    const json = text ? safeJson(text) : null;
    if (!r.ok) throw new ApiError(r.status, json?.error?.code ?? 'ERROR', json?.error?.detail ?? null);
    return json as T;
  }
  return {
    get: <T = any>(p: string) => request<T>('GET', p),
    post: <T = any>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}, { idem: true }),
    put: <T = any>(p: string, b?: unknown) => request<T>('PUT', p, b ?? {}, { idem: true }),
    patch: <T = any>(p: string, b?: unknown) => request<T>('PATCH', p, b ?? {}, { idem: true }),
    del: <T = any>(p: string) => request<T>('DELETE', p),
    upload: <T = any>(p: string, form: FormData) => request<T>('POST', p, undefined, { form }),
    download: async (path: string): Promise<Blob> => { const token = await getToken(); const r = await fetch(`${env.apiUrl}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }); if (!r.ok) throw new ApiError(r.status, 'ERROR'); return r.blob(); },
    base: env.apiUrl,
  };
}
export type Api = ReturnType<typeof createApi>;
function safeJson(t: string) { try { return JSON.parse(t); } catch { return null; } }

/** Human readable text for an API error code. Never shows raw codes to people. */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Please try again.';
  const d = e.detail;
  const M: Record<string, string> = {
    UNAUTHENTICATED: 'Your session has ended. Please sign in again.',
    FORBIDDEN: 'You do not have permission to do this.',
    NOT_FOUND: 'This record was not found or you cannot access it.',
    VERSION_CONFLICT: 'Someone else changed this record. Reload and try again.',
    DUPLICATE_ENGAGEMENT: 'This company already has an active lead for this department.',
    INVALID_TRANSITION: 'This action is not available in the current state.',
    NOT_READY_FOR_CONVERSION: 'This lead is not ready for conversion.' + (d?.missing ? ` Missing: ${d.missing.join(', ')}.` : ''),
    INCOMPLETE_OPPORTUNITY: 'The opportunity is incomplete.' + (d?.missing ? ` Missing: ${d.missing.join(', ')}.` : ''),
    VALIDATION_FAILED: 'Please check the highlighted details.' + (d?.fields ? ` (${d.fields.join(', ')})` : '') + (d?.reason ? ` ${d.reason}` : ''),
    NOT_PUBLISHED: 'This opportunity is not open.',
    DEADLINE_PASSED: 'The application deadline has passed.',
    NOT_ELIGIBLE: 'You do not meet the eligibility criteria.',
    MISSING_DOCUMENTS: 'Upload the required documents first.' + (d?.types ? ` Missing: ${d.types.join(', ')}.` : ''),
    ALREADY_APPLIED: 'You have already applied to this opportunity.',
    NO_TEAM_LEAD: 'Your team has no active Team Lead to approve this lead.',
    DOCUMENT_IN_USE: 'This document is used by an active application.',
    HAS_OPEN_ENGAGEMENTS: 'This user still owns open leads. Transfer them first.',
    LEADS_TEAM: 'This user leads a team. Assign another Team Lead first.',
    IS_TEAM_LEAD: 'This user leads a team. Assign another Team Lead first.',
    LAST_ACTIVE_DEPARTMENT: 'At least one department must stay active.',
    PERMISSION_LOCKED: 'This Super Admin permission is locked.',
    RATE_LIMITED: 'Too many requests. Wait a minute and try again.',
  };
  return M[e.code] ?? 'Something went wrong. Please try again.';
}

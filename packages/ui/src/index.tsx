import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createApi, tokenStore, type Api, type Env, ApiError, errorText } from './api';
export * from './api';
export * from './format';

// ---------- environment and auth ----------
export function readEnv(): Env {
  const e = (import.meta as any).env ?? {};
  return { apiUrl: e.VITE_API_URL ?? 'http://localhost:8787', authMode: (e.VITE_AUTH_MODE ?? 'dev') as Env['authMode'], supabaseUrl: e.VITE_SUPABASE_URL, supabaseAnonKey: e.VITE_SUPABASE_ANON_KEY };
}

type AuthCtx = { api: Api; env: Env; ready: boolean; signedIn: boolean; signIn(email: string, password?: string): Promise<void>; signOut(): void };
const Auth = createContext<AuthCtx>(null as any);
export const useAuth = () => useContext(Auth);

let sb: any = null;
async function supabase(env: Env) {
  if (!sb) { const { createClient } = await import('@supabase/supabase-js'); sb = createClient(env.supabaseUrl!, env.supabaseAnonKey!, { auth: { persistSession: true, autoRefreshToken: true } }); }
  return sb;
}

export function AuthProvider({ env, children }: { env: Env; children: React.ReactNode }) {
  const [signedIn, setSignedIn] = useState(false); const [ready, setReady] = useState(false);
  const getToken = useCallback(async () => {
    if (env.authMode === 'supabase') { const c = await supabase(env); const { data } = await c.auth.getSession(); return data.session?.access_token ?? null; }
    return tokenStore.get();
  }, [env]);
  const api = React.useMemo(() => createApi(env, getToken), [env, getToken]);
  useEffect(() => { getToken().then((t) => { setSignedIn(!!t); setReady(true); }); }, [getToken]);
  const signIn = async (email: string, password?: string) => {
    if (env.authMode === 'supabase') {
      const c = await supabase(env); const { error } = await c.auth.signInWithPassword({ email, password: password ?? '' });
      if (error) throw new ApiError(401, 'UNAUTHENTICATED');
    } else {
      const r = await fetch(`${env.apiUrl}/api/v1/dev/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
      if (!r.ok) throw new ApiError(401, 'UNAUTHENTICATED');
      tokenStore.set((await r.json()).accessToken);
    }
    setSignedIn(true);
  };
  const signOut = () => { tokenStore.set(null); if (env.authMode === 'supabase') supabase(env).then((c) => c.auth.signOut()); setSignedIn(false); };
  return <Auth.Provider value={{ api, env, ready, signedIn, signIn, signOut }}>{children}</Auth.Provider>;
}

// ---------- toast ----------
type Toast = { id: number; kind: 'ok' | 'err'; title: string; text?: string };
const ToastCtx = createContext<{ ok(t: string, s?: string): void; fail(e: unknown): void }>(null as any);
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]); const n = useRef(0);
  const push = (t: Omit<Toast, 'id'>) => { const id = ++n.current; setItems((x) => [...x, { ...t, id }]); setTimeout(() => setItems((x) => x.filter((y) => y.id !== id)), 5000); };
  return <ToastCtx.Provider value={{ ok: (title, text) => push({ kind: 'ok', title, text }), fail: (e) => push({ kind: 'err', title: errorText(e) }) }}>
    {children}
    <div aria-live="polite">{items.map((t) => <div key={t.id} className={`toast ${t.kind}`} role="status"><div><div className="t">{t.title}</div>{t.text && <div className="small">{t.text}</div>}</div></div>)}</div>
  </ToastCtx.Provider>;
}

// ---------- small components ----------
export const Badge = ({ tone = 'gray', children }: { tone?: string; children: React.ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) => <div className="empty"><h4>{title}</h4><div className="small">{children}</div></div>;
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose(): void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return <div className="ov" role="dialog" aria-modal="true" aria-label={title}><div className={`modal ${wide ? 'wide' : ''}`}>
    <div className="m-h"><h3>{title}</h3><button className="x" aria-label="Close" onClick={onClose}>×</button></div>
    <div className="m-b">{children}</div>{footer && <div className="m-f">{footer}</div>}</div></div>;
}
export const Field = ({ label, hint, error, children, full }: { label: string; hint?: string; error?: string | null; children: React.ReactNode; full?: boolean }) =>
  <div className={`field ${full ? 'full' : ''}`}><label>{label}</label>{children}{hint && <div className="hint">{hint}</div>}{error && <div className="err-t" role="alert">{error}</div>}</div>;
export const Avatar = ({ name, size }: { name: string; size?: 'lg' }) => {
  const colors = ['#1D4ED8', '#15803D', '#B45309', '#7C3AED', '#BE123C', '#0F766E']; let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 997;
  return <span className={`avatar ${size ?? ''}`} style={{ background: colors[h % colors.length] }} aria-hidden>{name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}</span>;
};
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: unknown; loading: boolean; reload(): void } {
  const [s, set] = useState<{ data: T | null; error: unknown; loading: boolean }>({ data: null, error: null, loading: true }); const [tick, setTick] = useState(0);
  useEffect(() => { let on = true; set((x) => ({ ...x, loading: true })); fn().then((d) => on && set({ data: d, error: null, loading: false }), (e) => on && set({ data: null, error: e, loading: false })); return () => { on = false; }; }, [...deps, tick]); // eslint-disable-line
  return { ...s, reload: () => setTick((t) => t + 1) };
}
export const Loading = () => <div className="muted small" role="status">Loading…</div>;
export const ErrorBox = ({ error }: { error: unknown }) => <div className="alert err" role="alert">{errorText(error)}</div>;
export function LoginForm({ title, subtitle, accounts, onDone }: { title: string; subtitle: string; accounts?: { email: string; label: string }[]; onDone?(): void }) {
  const { signIn, env } = useAuth(); const [email, setEmail] = useState(accounts?.[0]?.email ?? ''); const [pw, setPw] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(null); try { await signIn(email.trim(), pw); onDone?.(); } catch (x) { setErr(errorText(x)); } finally { setBusy(false); } };
  return <form onSubmit={submit} className="box" aria-label="Sign in">
    <h2 style={{ color: 'var(--navy)', fontSize: 22 }}>{title}</h2><p className="muted">{subtitle}</p>
    {env.authMode === 'dev' && accounts ? <Field label="Test account" hint="Local development sign-in. Synthetic identities only."><select className="select" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Test account">{accounts.map((a) => <option key={a.email} value={a.email}>{a.label}</option>)}</select></Field>
      : <><Field label="Email"><input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></Field></>}
    {err && <div className="alert err mb12" role="alert">{err}</div>}
    <button className="btn primary" style={{ width: '100%' }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    <p className="hint mt12">University single sign-on is not enabled yet.</p>
  </form>;
}

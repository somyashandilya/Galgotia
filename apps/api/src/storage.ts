import fs from 'node:fs/promises';
import path from 'node:path';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from './config.js';

export interface Storage {
  put(storagePath: string, data: Buffer): Promise<void>;
  /** Returns a URL valid for 60 seconds. */
  signedUrl(storagePath: string): Promise<string>;
}

/** Development storage on local disk. Reads go through a signed, expiring API URL. */
export class LocalStorage implements Storage {
  constructor(private dir: string, private secret: string, private publicUrl: string) {}
  private full(p: string) {
    const f = path.resolve(this.dir, p);
    if (!f.startsWith(path.resolve(this.dir) + path.sep)) throw new Error('bad path');
    return f;
  }
  async put(p: string, data: Buffer) { const f = this.full(p); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, data); }
  async read(p: string) { return fs.readFile(this.full(p)); }
  private sig(p: string, exp: number) { return createHmac('sha256', this.secret).update(`${p}|${exp}`).digest('hex'); }
  async signedUrl(p: string) {
    const exp = Math.floor(Date.now() / 1000) + 60;
    return `${this.publicUrl}/api/v1/storage/local?p=${encodeURIComponent(p)}&exp=${exp}&sig=${this.sig(p, exp)}`;
  }
  verify(p: string, exp: number, sig: string) {
    if (exp < Date.now() / 1000) return false;
    const a = Buffer.from(this.sig(p, exp)), b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

/** Supabase Storage through its REST API with the service-role key. Used only in deployed environments.
 *  NOT VERIFIED against a live project yet: see docs/progress.md (blocked on credentials). */
export class SupabaseStorage implements Storage {
  constructor(private url: string, private key: string, private bucket: string) {}
  private h() { return { Authorization: `Bearer ${this.key}`, apikey: this.key }; }
  async put(p: string, data: Buffer) {
    const r = await fetch(`${this.url}/storage/v1/object/${this.bucket}/${p}`, { method: 'POST', headers: { ...this.h(), 'Content-Type': 'application/pdf', 'x-upsert': 'false' }, body: data });
    if (!r.ok) throw new Error(`storage upload failed: ${r.status}`);
  }
  async signedUrl(p: string) {
    const r = await fetch(`${this.url}/storage/v1/object/sign/${this.bucket}/${p}`, { method: 'POST', headers: { ...this.h(), 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 60 }) });
    if (!r.ok) throw new Error(`storage sign failed: ${r.status}`);
    const j = (await r.json()) as { signedURL: string };
    return `${this.url}/storage/v1${j.signedURL}`;
  }
}

export function makeStorage(cfg: Config): Storage {
  if (cfg.STORAGE_DRIVER === 'supabase') return new SupabaseStorage(cfg.SUPABASE_URL!, cfg.SUPABASE_SERVICE_ROLE_KEY!, cfg.SUPABASE_STORAGE_BUCKET);
  return new LocalStorage(cfg.STORAGE_LOCAL_DIR, cfg.JWT_SECRET, cfg.PUBLIC_API_URL);
}

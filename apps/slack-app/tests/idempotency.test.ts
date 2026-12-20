import { describe, it, expect } from 'vitest';
import { PlacementApi, withPayload } from '../src/api';

const U = 'b1b1b1b1-0000-4000-8000-000000000001';
function recorder() {
  const keys: string[] = [];
  const f = (async (_u: string, init: any) => { keys.push(init.headers['idempotency-key']); return { ok: true, text: async () => '{}' } as any; }) as any;
  return { keys, api: new PlacementApi('http://x', 'a'.repeat(32), f).as(U) };
}

describe('Slack retry idempotency', () => {
  it('a redelivered payload sends the same key; a different payload or body sends a different one', async () => {
    const { keys, api } = recorder();
    await withPayload('trigger-1', () => api.post('/api/v1/engagements/e1/notes', { body: 'hello' }));
    await withPayload('trigger-1', () => api.post('/api/v1/engagements/e1/notes', { body: 'hello' }));
    await withPayload('trigger-2', () => api.post('/api/v1/engagements/e1/notes', { body: 'hello' }));
    await withPayload('trigger-1', () => api.post('/api/v1/engagements/e1/notes', { body: 'other' }));
    expect(keys[0]).toBe(keys[1]);
    expect(new Set(keys).size).toBe(3);
  });
  it('outside a Slack payload the key stays unique per call', async () => {
    const { keys, api } = recorder();
    await api.post('/api/v1/x', {}); await api.post('/api/v1/x', {});
    expect(keys[0]).not.toBe(keys[1]);
  });
});

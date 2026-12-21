import { createHash, createHmac, randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';

const payloadScope = new AsyncLocalStorage<string>();
/** Runs fn with the Slack payload id (trigger_id) in scope, so every API write made for that payload gets a stable idempotency key. Slack redelivers the same payload on retry. */
export const withPayload = <T>(id: string | undefined, fn: () => Promise<T>): Promise<T> => (id ? payloadScope.run(id, fn) : fn());

export const NIL_USER = '00000000-0000-0000-0000-000000000000';
export class SlackApiError extends Error {
  constructor(public status: number, public code: string, public detail: any = null) { super(code); }
}
export type Fetch = typeof fetch;

/** Talks to the placement API with the Slack service credential. Every call acts as one resolved staff user. */
export class PlacementApi {
  constructor(private base: string, private secret: string, private f: Fetch = fetch) {}
  private cred(acting: string) { const ts = Math.floor(Date.now() / 1000); return `Service ${ts}.${createHmac('sha256', this.secret).update(`${ts}:${acting}`).digest('hex')}`; }
  async request<T = any>(acting: string, method: string, path: string, body?: unknown, idem?: string): Promise<T> {
    const headers: Record<string, string> = { authorization: this.cred(acting), 'x-acting-user': acting };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (method !== 'GET') {
      const scope = payloadScope.getStore();
      headers['idempotency-key'] = idem ?? (scope ? `slack-${createHash('sha256').update([scope, method, path, JSON.stringify(body ?? null)].join('|')).digest('hex').slice(0, 48)}` : `slack-${randomUUID()}`);
    }
    const r = await this.f(`${this.base}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await r.text(); const json = text ? JSON.parse(text) : null;
    if (!r.ok) throw new SlackApiError(r.status, json?.error?.code ?? 'ERROR', json?.error?.detail ?? null);
    return json as T;
  }
  as(userId: string) {
    return {
      id: userId,
      get: <T = any>(p: string) => this.request<T>(userId, 'GET', p),
      post: <T = any>(p: string, b?: unknown, idem?: string) => this.request<T>(userId, 'POST', p, b ?? {}, idem),
      patch: <T = any>(p: string, b?: unknown, idem?: string) => this.request<T>(userId, 'PATCH', p, b ?? {}, idem),
      put: <T = any>(p: string, b?: unknown, idem?: string) => this.request<T>(userId, 'PUT', p, b ?? {}, idem),
    };
  }
  resolveUser(slackUserId: string, email: string) { return this.request<{ userId: string; role: string }>(NIL_USER, 'POST', '/api/v1/internal/slack/resolve-user', { slackUserId, email }); }
}
export type ActingApi = ReturnType<PlacementApi['as']>;

const MESSAGES: Record<string, string> = {
  FORBIDDEN: 'You do not have permission to do that.', NOT_FOUND: 'That record was not found or you cannot access it.',
  VERSION_CONFLICT: 'Someone else changed this record. Open it again and retry.', DUPLICATE_ENGAGEMENT: 'This company already has an active lead for that department.',
  INVALID_TRANSITION: 'That action is not available in the current state.', NOT_READY_FOR_CONVERSION: 'This lead is not ready for conversion.',
  INCOMPLETE_OPPORTUNITY: 'The opportunity is incomplete.', VALIDATION_FAILED: 'Some details are not valid.', NO_TEAM_LEAD: 'Your team has no active Team Lead to approve this lead.',
  RESULTS_PENDING: 'Some students who attended have no result yet. Record results for everyone who attended first.',
  RATE_LIMITED: 'Too many requests. Wait a minute and try again.', NOT_LINKED: 'Your Slack account is not linked to a placement staff account.',
};
const REASONS: Record<string, string> = {
  drive_finalized: 'The final selection for this drive has already been recorded.', drive_finalized_or_missing: 'The final selection for this drive has already been recorded.',
  no_participants: 'There are no students to run this round for yet.', not_planned: 'This round has already been opened.', not_published: 'The opportunity must be published first.',
  previous_round_not_completed: 'Complete the previous round before opening this one.', round_completed: 'This round is already completed.', round_not_open: 'Open the round first.',
  rounds_not_completed: 'Complete every round before the final selection.', drive_managers: 'Only the lead owner, the Team Lead or a Super Admin can run this drive.',
  attendance_required: 'Only students marked present can be given a result.', must_have_cleared_last_round: 'Only students who cleared the last round can be selected.',
  not_a_participant: 'That student is not part of this round.', not_a_participant_or_result_recorded: 'That student is not part of this round.',
};
export function friendly(e: unknown): string {
  if (!(e instanceof SlackApiError)) return 'Something went wrong. Please try again.';
  const d = e.detail; const base = (d?.reason && REASONS[d.reason]) || MESSAGES[e.code] || 'Something went wrong. Please try again.';
  return d?.missing ? `${base} Missing: ${d.missing.join(', ')}.` : base;
}

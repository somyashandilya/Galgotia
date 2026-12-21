/**
 * Local Slack simulator for development and tests. It runs the real handlers against a recording stand-in for Slack's
 * client, so the whole Slack flow can be exercised against the real API without a Slack workspace.
 * It is never imported by main.ts and refuses to start when NODE_ENV is production.
 */
import { PlacementApi } from './api.js';
import { registerHandlers } from './handlers.js';

type Block = Record<string, any>;
export type View = { type?: string; callback_id?: string; title?: { text: string }; submit?: { text: string }; blocks: Block[]; private_metadata?: string; id?: string };

const plain = (t: any) => (t && typeof t === 'object' ? t.text ?? '' : String(t ?? ''));
/** Plain-text rendering of Block Kit, close enough to read a screen: buttons show their action id so they can be clicked from the CLI. */
export function render(view: View): string {
  const out: string[] = [];
  if (view.title) out.push(`=== ${plain(view.title)} ===`);
  for (const b of view.blocks ?? []) {
    if (b.type === 'header') out.push(`# ${plain(b.text)}`);
    else if (b.type === 'section') out.push(plain(b.text) + (b.accessory?.action_id ? `  [${plain(b.accessory.text)}] (${b.accessory.action_id}${b.accessory.value ? ` ${b.accessory.value}` : ''})` : ''));
    else if (b.type === 'context') out.push((b.elements ?? []).map((e: any) => plain(e.text ?? e)).join(' '));
    else if (b.type === 'divider') out.push('---');
    else if (b.type === 'actions') out.push((b.elements ?? []).map((e: any) => `[${plain(e.text)}] (${e.action_id}${e.value ? ` ${e.value}` : ''})`).join('  '));
    else if (b.type === 'input') out.push(`${plain(b.label)}${b.optional ? '' : ' *'}: <${b.block_id}> ${b.element?.type ?? ''}${b.element?.initial_value ? ` = ${b.element.initial_value}` : ''}${Array.isArray(b.element?.options) ? ` {${b.element.options.slice(0, 12).map((o: any) => plain(o.text)).join(' | ')}${b.element.options.length > 12 ? ' | …' : ''}}` : ''}`);
  }
  if (view.submit) out.push(`(submit: ${plain(view.submit)})`);
  return out.join('\n');
}

/** Turns a plain value into the Slack state shape for the element type of that input block. */
export function toState(block: Block | undefined, v: unknown): Record<string, unknown> {
  const t = block?.element?.type as string | undefined;
  if (t === 'datepicker') return { selected_date: String(v) };
  if (t === 'static_select' || t === 'external_select' || t === 'radio_buttons') return { selected_option: { value: String(v) } };
  if (t === 'multi_static_select' || t === 'multi_external_select' || t === 'checkboxes') return { [t === 'checkboxes' ? 'selected_options' : 'selected_options']: (Array.isArray(v) ? v : String(v).split(',')).filter(Boolean).map((x) => ({ value: String(x).trim() })) };
  return { value: v === null || v === undefined ? null : String(v) };
}

export class SlackSimulator {
  readonly handlers: Record<string, any> = {};
  readonly calls: { method: string; arg: any }[] = [];
  /** The modal each member currently has open, and the Home tab last published. */
  readonly modal = new Map<string, View | undefined>();
  /** Slack keeps a stack of modals per member: push adds one, closing or submitting the top one reveals the one below. */
  private readonly stacks = new Map<string, View[]>();
  private sync(user: string) { this.modal.set(user, this.stacks.get(user)?.at(-1)); }
  readonly home = new Map<string, View>();
  private n = 0;

  constructor(api: PlacementApi, private members: Record<string, string>) {
    if (process.env.NODE_ENV === 'production') throw new Error('The Slack simulator must not run in production');
    const app: any = {
      event: (n: string, f: any) => (this.handlers['event:' + n] = f), action: (n: string, f: any) => (this.handlers['action:' + n] = f),
      view: (n: any, f: any) => (this.handlers[typeof n === 'string' ? 'view:' + n : 'view:closed:' + n.callback_id] = f),
      options: (n: string, f: any) => (this.handlers['options:' + n] = f), command: (n: string, f: any) => (this.handlers['command:' + n] = f),
    };
    registerHandlers(app, { api });
  }

  private client(): any {
    const rec = (method: string, fn?: (arg: any) => void) => async (arg: any) => { this.calls.push({ method, arg }); fn?.(arg); return { ok: true }; };
    return {
      users: { info: async ({ user }: any) => ({ user: { is_bot: false, profile: { email: this.members[user] ?? 'nobody@elsewhere.example' } } }) },
      views: {
        publish: rec('publish', (a) => this.home.set(a.user_id, a.view)),
        open: rec('open', (a) => { const u = this.byTrigger(a.trigger_id); this.stacks.set(u, [{ ...a.view, id: `V${++this.n}` }]); this.sync(u); }),
        push: rec('push', (a) => { const u = this.byTrigger(a.trigger_id); this.stacks.set(u, [...(this.stacks.get(u) ?? []), { ...a.view, id: `V${++this.n}` }]); this.sync(u); }),
        update: rec('update', (a) => { for (const [u, st] of this.stacks) { const i = st.findIndex((m) => m.id === a.view_id); if (i >= 0) { st[i] = { ...a.view, id: a.view_id }; this.sync(u); } } }),
      },
    };
  }
  private triggers = new Map<string, string>();
  private byTrigger(t: string) { return this.triggers.get(t) ?? ''; }
  private trigger(user: string) { const t = `T${++this.n}`; this.triggers.set(t, user); return t; }

  /** The text of whatever the member would see now: the open modal, otherwise the Home tab. */
  screen(user: string): string { const m = this.modal.get(user); return m ? render(m) : this.home.has(user) ? render(this.home.get(user)!) : '(nothing yet: use home)'; }

  async openHome(user: string) { await this.handlers['event:app_home_opened']({ event: { user, tab: 'home' }, client: this.client(), logger: console }); return this.screen(user); }

  async click(user: string, actionId: string, value?: string) {
    const m = this.modal.get(user); const ack = async () => undefined;
    const body: any = { user: { id: user }, trigger_id: this.trigger(user), ...(m ? { container: { type: 'view' }, view: { ...m, type: 'modal', state: { values: {} } } } : {}) };
    const h = this.handlers['action:' + actionId]; if (!h) throw new Error(`No handler for action ${actionId}`);
    await h({ ack, body, client: this.client(), action: { action_id: actionId, value } });
    return this.screen(user);
  }

  /** Submits the open modal. `values` maps block ids to plain values; the element type is read from the open view. */
  async submit(user: string, values: Record<string, unknown> = {}) {
    const m = this.modal.get(user); if (!m) throw new Error('No modal is open');
    const state: Record<string, any> = {};
    for (const b of m.blocks) if (b.type === 'input') {
      const given = b.block_id in values ? values[b.block_id] : b.element?.initial_value ?? b.element?.initial_date ?? b.element?.initial_option?.value;
      state[b.block_id] = { v: given === undefined ? {} : toState(b, given) };
    }
    const acks: any[] = [];
    const view = { ...m, state: { values: state }, private_metadata: m.private_metadata ?? '' };
    await this.handlers['view:' + m.callback_id]({ ack: async (x?: any) => acks.push(x), body: { user: { id: user }, trigger_id: this.trigger(user) }, client: this.client(), view });
    const r = acks[0];
    if (r?.response_action === 'errors') return { ok: false, errors: r.errors as Record<string, string>, screen: this.screen(user) };
    if (r?.response_action === 'update') { const st = this.stacks.get(user)!; st[st.length - 1] = { ...r.view, id: m.id }; this.sync(user); return { ok: true, screen: this.screen(user) }; }
    this.stacks.get(user)?.pop(); this.sync(user);
    return { ok: true, screen: this.screen(user) };
  }

  /** Closes the open modal the way Slack does (Cancel or the X). Modals that ask for it get the view_closed event. */
  async close(user: string) {
    const m = this.modal.get(user); if (!m) return;
    const h = this.handlers['view:closed:' + m.callback_id];
    if (h) {
      const state: Record<string, any> = {};
      for (const b of m.blocks) if (b.type === 'input') state[b.block_id] = { v: toState(b, b.element?.initial_value ?? b.element?.initial_date ?? b.element?.initial_option?.value ?? null) };
      await h({ ack: async () => undefined, body: { user: { id: user } }, client: this.client(), view: { ...m, state: { values: state }, private_metadata: m.private_metadata ?? '' }, logger: console });
    }
    this.stacks.get(user)?.pop(); this.sync(user);
  }

  async command(user: string, text: string) {
    const said: string[] = [];
    await this.handlers['command:/placement']({ command: { text, user_id: user, trigger_id: this.trigger(user) }, ack: async () => undefined, client: this.client(), respond: async (r: any) => said.push(r.text) });
    return said.length ? said.join('\n') : this.screen(user);
  }
}

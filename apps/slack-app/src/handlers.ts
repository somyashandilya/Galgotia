import type { App } from '@slack/bolt';
import { PlacementApi, SlackApiError, friendly, withPayload, type ActingApi } from './api.js';
import * as V from './views.js';

type Acting = { userId: string; api: ActingApi };
export type Deps = { api: PlacementApi; now?: () => number };

/** Resolves a Slack member to a placement staff user. The mapping is cached briefly. The role is never cached: the API reads it from the database each call. */
export function makeIdentity(api: PlacementApi, now: () => number = Date.now) {
  const cache = new Map<string, { userId: string; exp: number }>();
  return async (client: any, slackUserId: string): Promise<Acting | null> => {
    const hit = cache.get(slackUserId);
    if (hit && hit.exp > now()) return { userId: hit.userId, api: api.as(hit.userId) };
    const info = await client.users.info({ user: slackUserId });
    const email = info?.user?.profile?.email as string | undefined;
    if (!email || info?.user?.is_bot) return null;
    try {
      const r = await api.resolveUser(slackUserId, email);
      cache.set(slackUserId, { userId: r.userId, exp: now() + 5 * 60_000 });
      return { userId: r.userId, api: api.as(r.userId) };
    } catch (e) { if (e instanceof SlackApiError && e.status === 404) return null; throw e; }
  };
}

export async function loadHome(a: Acting): Promise<V.HomeData> {
  const me = await a.api.get<V.Me>('/api/v1/me'); const p = me.permissions;
  const [mine, approvals, conv, review, drafts, returned, live] = await Promise.all([
    a.api.get<{ items: V.LeadRow[] }>('/api/v1/engagements?limit=30'),
    p.approveLead ? a.api.get<{ items: V.LeadRow[] }>('/api/v1/engagements/queues/pending-approval') : Promise.resolve({ items: [] as V.LeadRow[] }),
    p.convertLead ? a.api.get<{ requested: V.LeadRow[]; confirmed: V.LeadRow[] }>('/api/v1/engagements/queues/conversions') : Promise.resolve({ requested: [], confirmed: [] }),
    p.reviewOpportunity ? a.api.get<{ items: V.OppRow[] }>('/api/v1/opportunities?status=pending_review') : Promise.resolve({ items: [] as V.OppRow[] }),
    p.convertLead ? a.api.get<{ items: V.OppRow[] }>('/api/v1/opportunities?status=draft') : Promise.resolve({ items: [] as V.OppRow[] }),
    p.convertLead ? a.api.get<{ items: V.OppRow[] }>('/api/v1/opportunities?status=returned') : Promise.resolve({ items: [] as V.OppRow[] }),
    a.api.get<{ items: V.OppRow[] }>('/api/v1/opportunities?status=published'),
  ]);
  return { me, mine: mine.items, approvals: approvals.items, conversions: conv, review: review.items, drafts: [...returned.items, ...drafts.items], live: live.items };
}

export function registerHandlers(app: App, deps: Deps) {
  const identify = makeIdentity(deps.api, deps.now);
  const unlinked = V.messageView('Not linked', 'Your Slack account is not linked to a Galgotias placement staff account. Ask a Super Admin to add you, then try again.');

  async function publishHome(client: any, slackUserId: string) {
    const a = await identify(client, slackUserId);
    if (!a) return client.views.publish({ user_id: slackUserId, view: { type: 'home', blocks: [{ type: 'section', text: { type: 'mrkdwn', text: 'Your Slack account is not linked to a placement staff account. Ask a Super Admin to add you.' } }] } });
    await client.views.publish({ user_id: slackUserId, view: V.homeView(await loadHome(a)) });
  }
  const fail = (client: any, trigger: string, e: unknown) => client.views.open({ trigger_id: trigger, view: V.messageView('Could not complete', friendly(e)) }).catch(() => undefined);

  app.event('app_home_opened', async ({ event, client, logger }: any) => {
    if (event.tab !== 'home') return;
    try { await publishHome(client, event.user); } catch (e) { logger.error(e); }
  });

  /** Registers a button action that acts as the resolved user, then refreshes whichever surface it came from. */
  const action = (id: string, fn: (c: { a: Acting; body: any; client: any; value: string }) => Promise<{ view?: any; closeToHome?: boolean } | void>) =>
    app.action(id, async ({ ack, body, client, action: act }: any) => {
      await ack();
      try {
        const a = await identify(client, body.user.id);
        if (!a) return client.views.open({ trigger_id: body.trigger_id, view: unlinked });
        const r = await withPayload(body.trigger_id, () => fn({ a, body, client, value: act.value ?? act.selected_option?.value }));
        const inModal = body.container?.type === 'view' && body.view?.type === 'modal';
        if (r?.view) return inModal ? client.views.push({ trigger_id: body.trigger_id, view: r.view }) : client.views.open({ trigger_id: body.trigger_id, view: r.view });
        if (inModal && body.view?.callback_id === 'lead_detail_modal') {
          const l = await a.api.get('/api/v1/engagements/' + body.view.private_metadata); const me = await a.api.get<V.Me>('/api/v1/me');
          await client.views.update({ view_id: body.view.id, view: { ...V.leadDetailView(l, me), private_metadata: body.view.private_metadata } });
        }
        await publishHome(client, body.user.id);
      } catch (e) { await fail(client, body.trigger_id, e); }
    });

  const openLead = async (a: Acting, id: string) => { const [l, me] = await Promise.all([a.api.get('/api/v1/engagements/' + id), a.api.get<V.Me>('/api/v1/me')]); return { ...V.leadDetailView(l, me), private_metadata: id }; };
  const openOpp = async (a: Acting, id: string) => { const [o, me] = await Promise.all([a.api.get('/api/v1/opportunities/' + id), a.api.get<V.Me>('/api/v1/me')]); return V.oppDetailView(o, me); };

  action('home_refresh', async () => undefined);
  action('lead_create', async ({ a }) => ({ view: V.createLeadView(await a.api.get('/api/v1/lookups')) }));
  action('lead_open', async ({ a, value }) => ({ view: await openLead(a, value) }));
  action('lead_approve', async ({ a, value }) => { await a.api.post(`/api/v1/engagements/${value}/approve`, {}, `slack-approve-${value}-${Date.now() / 60000 | 0}`); });
  action('lead_return', async ({ value }) => ({ view: V.reasonView('return', value) }));
  action('lead_reject', async ({ value }) => ({ view: V.reasonView('reject', value) }));
  action('lead_submit', async ({ a, value }) => { await a.api.post(`/api/v1/engagements/${value}/submit`); });
  action('lead_confirm', async ({ value }) => ({ view: V.confirmView(value) }));
  action('lead_request_conv', async ({ value }) => ({ view: V.conversionView(value) }));
  action('lead_note', async ({ value }) => ({ view: V.noteView(value) }));
  action('lead_activity', async ({ value }) => ({ view: V.activityView(value) }));
  action('lead_contact', async ({ value }) => ({ view: V.contactView(value) }));
  action('lead_outcome', async ({ value }) => ({ view: V.outcomeView(value) }));
  action('lead_convert', async ({ a, value }) => { const o = await a.api.post<{ id: string }>(`/api/v1/engagements/${value}/convert`, {}); return { view: await openOpp(a, o.id) }; });
  const applicants = async (a: Acting, oppId: string) => { const [o, l] = await Promise.all([a.api.get(`/api/v1/opportunities/${oppId}`), a.api.get<{ items: V.Applicant[] }>(`/api/v1/opportunities/${oppId}/applicants`)]); return V.applicantsView(oppId, `${o.company}: ${o.title}`, l.items); };
  action('opp_applicants', async ({ a, value }) => ({ view: await applicants(a, value) }));
  for (const [id, what] of [['app_advance', 'advance'], ['app_reject', 'reject']] as const) {
    action(id, async ({ a, body, client, value }) => {
      await a.api.post(`/api/v1/applications/${value}/${what}`, {});
      const meta = JSON.parse(body.view?.private_metadata || '{}'); if (meta.oppId && body.view?.id) await client.views.update({ view_id: body.view.id, view: await applicants(a, meta.oppId) });
    });
  }
  // ----- placement drive rounds: schedule, open, attendance, results, complete, final selection. Permissions are enforced by the API.
  const roundsData = (a: Acting, oppId: string) => a.api.get<V.Rounds>(`/api/v1/opportunities/${oppId}/rounds`);
  const roundsScreen = async (a: Acting, oppId: string) => {
    const [o, r, me] = await Promise.all([a.api.get(`/api/v1/opportunities/${oppId}`), roundsData(a, oppId), a.api.get<V.Me>('/api/v1/me')]);
    return V.roundsView(oppId, `${o.company}: ${o.title}`, r, me.role !== 'manager');
  };
  const refreshRounds = async (a: Acting, client: any, viewId: string | undefined, oppId: string) => { if (viewId) await client.views.update({ view_id: viewId, view: await roundsScreen(a, oppId) }); };
  const metaOf = (body: any) => JSON.parse(body.view?.private_metadata || '{}') as { oppId?: string };
  const roundOf = async (a: Acting, oppId: string, roundId: string) => { const r = (await roundsData(a, oppId)).rounds.find((x) => x.id === roundId); if (!r) throw new SlackApiError(404, 'NOT_FOUND'); return r; };
  action('opp_rounds', async ({ a, value }) => ({ view: await roundsScreen(a, value) }));
  for (const [id, what] of [['round_open', 'open'], ['round_complete', 'complete']] as const) {
    action(id, async ({ a, body, client, value }) => { await a.api.post(`/api/v1/rounds/${value}/${what}`, {}); await refreshRounds(a, client, body.view?.id, metaOf(body).oppId ?? ''); });
  }
  action('round_add', async ({ body, value }) => ({ view: V.roundFormView(value, body.view?.id) }));
  action('round_edit', async ({ a, body, value }) => { const oppId = metaOf(body).oppId ?? ''; return { view: V.roundFormView(oppId, body.view?.id, await roundOf(a, oppId, value)) }; });
  action('round_attendance', async ({ a, body, value }) => { const oppId = metaOf(body).oppId ?? ''; return { view: V.attendanceView(await roundOf(a, oppId, value), oppId, body.view?.id) }; });
  action('round_results', async ({ a, body, value }) => { const oppId = metaOf(body).oppId ?? ''; return { view: V.resultsView(await roundOf(a, oppId, value), oppId, body.view?.id) }; });
  action('round_finalize', async ({ a, body, value }) => { const rs = (await roundsData(a, value)).rounds; return { view: V.finalizeView(value, rs[rs.length - 1], body.view?.id) }; });
  action('opp_open', async ({ a, value }) => ({ view: await openOpp(a, value) }));
  action('opp_edit', async ({ a, value }) => { const [o, lk] = await Promise.all([a.api.get('/api/v1/opportunities/' + value), a.api.get('/api/v1/lookups')]); return { view: V.oppStepView(o, lk, 1) }; });

  // ----- three-step opportunity editor. The draft is saved on Next, Back and when the modal is closed.
  const stepView = async (a: Acting, id: string, step: 1 | 2 | 3) => {
    const [o, lk, miss] = await Promise.all([a.api.get<any>('/api/v1/opportunities/' + id), a.api.get('/api/v1/lookups'), step === 3 ? a.api.get<{ missing: string[] }>(`/api/v1/opportunities/${id}/missing`) : Promise.resolve({ missing: [] as string[] })]);
    return V.oppStepView(o, lk as any, step, miss.missing);
  };
  /** Saves one step. With lenient set, invalid values (a past deadline) are skipped instead of reported, so closing never loses the rest. */
  const saveStep = async (a: Acting, meta: { id: string; version: number; step: number }, values: any, lenient: boolean) => {
    const body: Record<string, unknown> = V.parseOppStep(meta.step, values);
    const today = new Date().toISOString().slice(0, 10);
    if (body.deadline && String(body.deadline) < today) { if (lenient) delete body.deadline; else return { error: { deadline: 'The deadline cannot be in the past.' } }; }
    if (meta.step === 1 && !lenient && !body.title) return { error: { title: 'Enter a title.' } };
    const saved = await a.api.patch<{ version: number }>(`/api/v1/opportunities/${meta.id}`, { ...body, version: meta.version });
    return { saved };
  };
  app.view('opp_wizard_modal', async ({ ack, view, body, client }: any) => {
    const a = await identify(client, body.user.id);
    if (!a) return ack({ response_action: 'errors', errors: { [view.blocks.find((b: any) => b.type === 'input')?.block_id ?? 'x']: 'Your Slack account is not linked to a placement staff account.' } });
    const meta = JSON.parse(view.private_metadata); const first = view.blocks.find((b: any) => b.type === 'input')?.block_id as string;
    try {
      const r = await withPayload(body.trigger_id ?? view.id, () => saveStep(a, meta, view.state.values, false));
      if (r.error) return ack({ response_action: 'errors', errors: r.error });
      if (meta.step < V.OPP_STEPS) return ack({ response_action: 'update', view: await stepView(a, meta.id, (meta.step + 1) as 2 | 3) });
      await ack(); await publishHome(client, body.user.id);
    } catch (e) { return ack({ response_action: 'errors', errors: { [first]: friendly(e) } }); }
  });
  app.view({ callback_id: 'opp_wizard_modal', type: 'view_closed' } as any, async ({ ack, view, body, client, logger }: any) => {
    await ack();
    try {
      const a = await identify(client, body.user.id); if (!a) return;
      await withPayload(view.id, () => saveStep(a, JSON.parse(view.private_metadata), view.state.values, true));
      await publishHome(client, body.user.id);
    } catch (e) { logger?.warn?.(e); }
  });
  app.action('opp_wizard_back', async ({ ack, body, client }: any) => {
    await ack();
    try {
      const a = await identify(client, body.user.id); if (!a) return;
      const meta = JSON.parse(body.view.private_metadata);
      await withPayload(body.trigger_id, () => saveStep(a, meta, body.view.state.values, true)).catch(() => undefined);
      await client.views.update({ view_id: body.view.id, view: await stepView(a, meta.id, (meta.step - 1) as 1 | 2) });
    } catch (e) { await fail(client, body.trigger_id, e); }
  });
  action('opp_submit', async ({ a, value }) => { await a.api.post(`/api/v1/opportunities/${value}/submit`); });
  action('opp_approve', async ({ a, value }) => { await a.api.post(`/api/v1/opportunities/${value}/review`, { action: 'approve' }); });
  action('opp_return', async ({ value }) => ({ view: V.oppReturnView(value) }));

  // ----- company typeahead. The API applies the same rules as the Admin Console.
  app.options('company_search', async ({ options, body, client, ack }: any) => {
    try {
      const a = await identify(client, body.user.id); if (!a) return ack({ options: [] });
      const r = await a.api.get<{ options: any[] }>(`/api/v1/internal/slack/options/companies?query=${encodeURIComponent(String(options.value ?? '').slice(0, 100))}`);
      return ack({ options: r.options.slice(0, 100) });
    } catch { return ack({ options: [] }); }
  });

  // ----- modal submissions
  const submit = (callback: string, fn: (c: { a: Acting; view: any; values: any; meta: any; client: any; user: string }) => Promise<Record<string, string> | void>) =>
    app.view(callback, async ({ ack, view, body, client }: any) => {
      const a = await identify(client, body.user.id);
      if (!a) return ack({ response_action: 'errors', errors: { [view.blocks.find((b: any) => b.type === 'input')?.block_id ?? 'x']: 'Your Slack account is not linked to a placement staff account.' } });
      const first = view.blocks.find((b: any) => b.type === 'input')?.block_id as string;
      try {
        const errors = await withPayload(body.trigger_id ?? view.id, () => fn({ a, view, values: view.state.values, meta: view.private_metadata ? JSON.parse(view.private_metadata) : {}, client, user: body.user.id }));
        if (errors && Object.keys(errors).length) return ack({ response_action: 'errors', errors });
        await ack(); await publishHome(client, body.user.id);
      } catch (e) { return ack({ response_action: 'errors', errors: { [first]: friendly(e) } }); }
    });

  submit('lead_create_modal', async ({ a, values }) => {
    const p = V.parseCreateLead(values); if (Object.keys(p.errors).length) return p.errors;
    if (!p.body.contact?.name) return { contact_name: 'Enter the recruiter name.' };
    const dup = await a.api.post<{ exists: boolean; mine: boolean }>('/api/v1/companies/duplicate-check', { companyName: p.companyName, departmentId: p.body.departmentId });
    if (dup.exists) return { [values.company_pick?.v?.selected_option ? 'company_pick' : 'company_new']: dup.mine ? 'You already have a lead for this company and department.' : 'This company already has an active lead for this department. Speak to your Team Lead.' };
    const created = await a.api.post<{ id: string }>('/api/v1/engagements', p.body);
    if (p.submit) await a.api.post(`/api/v1/engagements/${created.id}/submit`);
  });
  submit('lead_reason_modal', async ({ a, values, meta }) => {
    const reason = String(values.reason.v.value ?? '').trim(); if (!reason) return { reason: 'A reason is required.' };
    await a.api.post(`/api/v1/engagements/${meta.id}/${meta.action}`, { reason });
  });
  submit('lead_confirm_modal', async ({ a, values, meta }) => {
    const date = values.date.v.selected_date; if (!date) return { date: 'Choose a date.' };
    await a.api.post(`/api/v1/engagements/${meta.id}/confirmation`, { confirmedOn: date, mode: values.mode?.v?.selected_option?.value, details: String(values.details.v.value ?? '').trim() });
  });
  submit('lead_conv_modal', async ({ a, values, meta }) => {
    const n = Number(values.openings.v.value); if (!Number.isInteger(n) || n < 1) return { openings: 'Enter a whole number of openings.' };
    await a.api.post(`/api/v1/engagements/${meta.id}/conversion-request`, { roles: String(values.roles.v.value ?? '').trim(), openings: n, timeline: String(values.timeline?.v?.value ?? '').trim() || undefined, note: String(values.note?.v?.value ?? '').trim() || undefined });
  });
  submit('lead_activity_modal', async ({ a, values, meta }) => {
    const text = String(values.text.v.value ?? '').trim(); if (!text) return { text: 'Describe what happened.' };
    await a.api.post(`/api/v1/engagements/${meta.id}/activities`, { type: values.type.v.selected_option?.value ?? 'other', text });
  });
  submit('lead_contact_modal', async ({ a, values, meta }) => {
    const name = String(values.name.v.value ?? '').trim(); if (!name) return { name: 'Enter the recruiter name.' };
    const v = (k: string) => String(values[k]?.v?.value ?? '').trim() || undefined;
    await a.api.post(`/api/v1/engagements/${meta.id}/contacts`, { name, title: v('title'), email: v('email'), phone: v('phone') });
  });
  submit('lead_outcome_modal', async ({ a, values, meta }) => {
    const text = String(values.text.v.value ?? '').trim(); if (!text) return { text: 'Describe the outcome.' };
    await a.api.post(`/api/v1/engagements/${meta.id}/outcomes`, { text, recordedOn: values.date?.v?.selected_date ?? undefined });
  });
  submit('lead_note_modal', async ({ a, values, meta }) => { await a.api.post(`/api/v1/engagements/${meta.id}/notes`, { body: String(values.body.v.value ?? '').trim() }); });
  const picked = (values: any, id: string): string[] => (values[id]?.v?.selected_options ?? []).map((o: any) => String(o.value));
  submit('round_form_modal', async ({ a, values, meta, client }): Promise<Record<string, string> | void> => {
    const name = String(values.name.v.value ?? '').trim(); if (!name) return { name: 'Enter a round name.' };
    const sch = V.parseRoundSchedule(values.date?.v?.selected_date, values.time?.v?.selected_time); if (sch.error) return { date: sch.error };
    const body = { name, kind: values.kind.v.selected_option?.value ?? 'other', scheduledAt: sch.at, venue: String(values.venue?.v?.value ?? '').trim() || null };
    if (meta.roundId) await a.api.put(`/api/v1/rounds/${meta.roundId}`, body); else await a.api.post(`/api/v1/opportunities/${meta.oppId}/rounds`, body);
    await refreshRounds(a, client, meta.parentViewId, meta.oppId);
  });
  submit('round_attendance_modal', async ({ a, values, meta, client }) => {
    const here = new Set(picked(values, 'present')); const round = await roundOf(a, meta.oppId, meta.roundId);
    await a.api.post(`/api/v1/rounds/${meta.roundId}/attendance`, { entries: round.participants.map((p) => ({ applicationId: p.applicationId, attended: here.has(p.applicationId) })) });
    await refreshRounds(a, client, meta.parentViewId, meta.oppId);
  });
  submit('round_results_modal', async ({ a, values, meta, client }) => {
    const passed = new Set(picked(values, 'passed')); const present: string[] = meta.present ?? [];
    await a.api.post(`/api/v1/rounds/${meta.roundId}/results`, { entries: present.map((id) => ({ applicationId: id, result: passed.has(id) ? 'passed' : 'failed' })) });
    await refreshRounds(a, client, meta.parentViewId, meta.oppId);
  });
  submit('round_finalize_modal', async ({ a, values, meta, client }) => {
    await a.api.post(`/api/v1/opportunities/${meta.oppId}/finalize`, { applicationIds: picked(values, 'selected') });
    await refreshRounds(a, client, meta.parentViewId, meta.oppId);
  });
  submit('opp_return_modal', async ({ a, values, meta }) => {
    const note = String(values.note.v.value ?? '').trim(); if (!note) return { note: 'A note is required.' };
    await a.api.post(`/api/v1/opportunities/${meta.id}/review`, { action: 'return', note });
  });

  app.command('/placement', async ({ command, ack, client, respond }: any) => {
    await ack();
    const a = await identify(client, command.user_id);
    if (!a) return respond({ response_type: 'ephemeral', text: 'Your Slack account is not linked to a placement staff account.' });
    if (command.text.trim().toLowerCase() === 'lead') return client.views.open({ trigger_id: command.trigger_id, view: V.createLeadView(await a.api.get('/api/v1/lookups')) });
    const m = /^search\s+(.{2,100})$/i.exec(command.text.trim());
    if (m) { const r = await a.api.get<{ engagements: any[]; opportunities: any[] }>(`/api/v1/search?q=${encodeURIComponent(m[1])}`); return respond({ response_type: 'ephemeral', text: V.searchText(m[1], r) }); }
    return respond({ response_type: 'ephemeral', text: 'Open the *Galgotias Placement* app and use its Home tab. `/placement lead` opens the lead form. `/placement search <text>` finds leads and opportunities you can see.' });
  });
}

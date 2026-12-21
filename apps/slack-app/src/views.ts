import { APPROVAL, EMPLOYMENT, INDUSTRIES, OPP, SOURCES, STATUS, clip, fmtDate } from './text.js';

export type Me = { id: string; fullName: string; role: string; teamName: string | null; permissions: Record<string, boolean>; unread: number };
type Block = Record<string, any>;
const md = (text: string): Block => ({ type: 'section', text: { type: 'mrkdwn', text: clip(text, 3000) } });
const ctx = (text: string): Block => ({ type: 'context', elements: [{ type: 'mrkdwn', text: clip(text, 3000) }] });
const header = (t: string): Block => ({ type: 'header', text: { type: 'plain_text', text: clip(t, 150) } });
const btn = (text: string, action_id: string, value?: string, style?: 'primary' | 'danger'): Block => ({ type: 'button', text: { type: 'plain_text', text: clip(text, 75) }, action_id, ...(value ? { value } : {}), ...(style ? { style } : {}) });
const opt = (text: string, value: string) => ({ text: { type: 'plain_text', text: clip(text, 75) }, value });
const input = (block_id: string, label: string, element: Block, optional = true, hint?: string): Block => ({ type: 'input', block_id, optional, label: { type: 'plain_text', text: clip(label, 2000) }, ...(hint ? { hint: { type: 'plain_text', text: hint } } : {}), element: { action_id: 'v', ...element } });
const text = (placeholder?: string, multiline = false, max?: number): Block => ({ type: 'plain_text_input', multiline, ...(max ? { max_length: max } : {}), ...(placeholder ? { placeholder: { type: 'plain_text', text: placeholder } } : {}) });
export const modal = (callback_id: string, title: string, blocks: Block[], submit: string | null = 'Submit', metadata?: unknown) => ({
  type: 'modal' as const, callback_id, title: { type: 'plain_text' as const, text: clip(title, 24) }, ...(submit ? { submit: { type: 'plain_text' as const, text: clip(submit, 24) } } : {}),
  close: { type: 'plain_text' as const, text: submit ? 'Cancel' : 'Close' }, blocks: blocks.slice(0, 100), ...(metadata !== undefined ? { private_metadata: JSON.stringify(metadata).slice(0, 3000) } : {}),
});

// ------------------------------------------------------------------ Home
export type LeadRow = { id: string; code: string; company: string; department: string; owner: string; approval: string; status: string; conversion: string };
export type OppRow = { id: string; code: string; company: string; title: string; status: string; deadline: string | null };
export type HomeData = { me: Me; mine: LeadRow[]; approvals: LeadRow[]; conversions: { requested: LeadRow[]; confirmed: LeadRow[] }; review: OppRow[]; drafts: OppRow[]; live?: OppRow[] };

const leadLine = (l: LeadRow, withOwner = false) => `*${l.company}* · ${l.department}  \`${l.code}\`\n${APPROVAL[l.approval]} · ${STATUS[l.status]}${l.conversion === 'requested' ? ' · conversion requested' : ''}${withOwner ? ` · owner ${l.owner}` : ''}`;

export function homeView(d: HomeData) {
  const p = d.me.permissions; const b: Block[] = [header('Galgotias Placement'),
    ctx(`Signed in as *${d.me.fullName}* · ${d.me.role === 'superadmin' ? 'Super Admin' : d.me.role === 'manager' ? 'Placement Manager' : d.me.role === 'teamlead' ? 'Team Lead' : 'Placement Coordinator'}${d.me.teamName ? ` · ${d.me.teamName}` : ''}`)];
  const actions: Block[] = []; if (p.createLead) actions.push(btn('Create lead', 'lead_create', undefined, 'primary')); actions.push(btn('Refresh', 'home_refresh'));
  b.push({ type: 'actions', elements: actions });
  if (p.approveLead) {
    b.push({ type: 'divider' }, md(`*Awaiting your approval* (${d.approvals.length})`));
    if (!d.approvals.length) b.push(ctx('Nothing waiting.'));
    for (const l of d.approvals.slice(0, 10)) b.push(md(leadLine(l, true)), { type: 'actions', elements: [btn('Approve', 'lead_approve', l.id, 'primary'), btn('Return', 'lead_return', l.id), btn('Reject', 'lead_reject', l.id, 'danger'), btn('Open', 'lead_open', l.id)] });
  }
  if (p.convertLead) {
    b.push({ type: 'divider' }, md(`*Conversion requests* (${d.conversions.requested.length})`));
    if (!d.conversions.requested.length) b.push(ctx('No requests.'));
    for (const l of d.conversions.requested.slice(0, 10)) b.push(md(leadLine(l, true)), { type: 'actions', elements: [btn('Convert to opportunity', 'lead_convert', l.id, 'primary'), btn('Open', 'lead_open', l.id)] });
  }
  if (p.reviewOpportunity) {
    b.push({ type: 'divider' }, md(`*Opportunities to review* (${d.review.length})`));
    if (!d.review.length) b.push(ctx('Nothing to review.'));
    for (const o of d.review.slice(0, 10)) b.push(md(`*${o.company}* · ${o.title}  \`${o.code}\`\nCloses ${fmtDate(o.deadline)}`), { type: 'actions', elements: [btn('Open', 'opp_open', o.id), btn('Approve and publish', 'opp_approve', o.id, 'primary'), btn('Return', 'opp_return', o.id)] });
  }
  if (p.convertLead && d.drafts.length) {
    b.push({ type: 'divider' }, md(`*Draft and returned opportunities* (${d.drafts.length})`));
    for (const o of d.drafts.slice(0, 8)) b.push(md(`*${o.company}* · ${o.title || 'Untitled'}  \`${o.code}\`\n${OPP[o.status]}`), { type: 'actions', elements: [btn('Open', 'opp_open', o.id)] });
  }
  if (d.live?.length) {
    b.push({ type: 'divider' }, md(`*Published opportunities* (${d.live.length})`));
    for (const o of d.live.slice(0, 8)) b.push(md(`*${o.company}* · ${o.title}  \`${o.code}\`\nCloses ${fmtDate(o.deadline)}`), { type: 'actions', elements: [btn('Applications', 'opp_applicants', o.id), btn('Drive rounds', 'opp_rounds', o.id), btn('Open', 'opp_open', o.id)] });
    if (d.live.length > 8) b.push(ctx(`Showing 8 of ${d.live.length}. Use \`/placement search\` or the Admin Console for the rest.`));
  }
  b.push({ type: 'divider' }, md(`*${p.viewManagement || d.me.role === 'teamlead' ? 'Leads in your scope' : 'My leads'}* (${d.mine.length})`));
  if (!d.mine.length) b.push(ctx(p.createLead ? 'No leads yet. Use Create lead to register a company.' : 'No leads in your scope.'));
  for (const l of d.mine.slice(0, 15)) b.push({ type: 'section', text: { type: 'mrkdwn', text: leadLine(l, d.me.role !== 'coordinator') }, accessory: btn('Open', 'lead_open', l.id) });
  if (d.mine.length > 15) b.push(ctx(`Showing 15 of ${d.mine.length}. Use the Admin Console for the full list.`));
  return { type: 'home' as const, blocks: b.slice(0, 100) };
}

// ------------------------------------------------------------------ Create lead
export type Lookups = { departments: { id: string; name: string; active: boolean }[] };
export function createLeadView(lk: Lookups) {
  const depts = lk.departments.filter((d) => d.active).map((d) => opt(d.name, d.id));
  return modal('lead_create_modal', 'Create lead', [
    md('Pick an existing company, or enter a new one. Each department engagement is tracked separately and stays private to you and your Team Lead.'),
    { type: 'input', block_id: 'company_pick', optional: true, label: { type: 'plain_text', text: 'Existing company' }, element: { type: 'external_select', action_id: 'company_search', min_query_length: 2, placeholder: { type: 'plain_text', text: 'Type at least 2 letters' } } },
    input('company_new', 'Or new company name', text(undefined, false, 200)),
    input('department', 'Department', { type: 'static_select', options: depts, placeholder: { type: 'plain_text', text: 'Select a department' } }, false),
    input('industry', 'Industry (new companies)', { type: 'static_select', options: INDUSTRIES.map(([v, l]) => opt(l, v)) }),
    input('hq_city', 'Headquarters city (new companies)', text(undefined, false, 100)),
    input('source', 'Source', { type: 'static_select', options: SOURCES.map(([v, l]) => opt(l, v)) }),
    input('summary', 'Summary', text('What is the opportunity?', true, 2000)),
    { type: 'divider' },
    input('contact_name', 'Recruiter name', text(undefined, false, 200), false),
    input('contact_title', 'Recruiter title', text(undefined, false, 200)),
    input('contact_email', 'Recruiter email', { type: 'email_text_input' }),
    input('contact_phone', 'Recruiter phone', text(undefined, false, 40)),
    { type: 'input', block_id: 'submit_now', optional: true, label: { type: 'plain_text', text: 'Approval' }, element: { type: 'checkboxes', action_id: 'v', options: [opt('Submit to my Team Lead for approval now', 'yes')] } },
  ], 'Create lead');
}
type Values = Record<string, Record<string, any>>;
const val = (v: Values, k: string) => v[k]?.v;
export function parseCreateLead(v: Values) {
  const picked = val(v, 'company_pick')?.selected_option; const newName = String(val(v, 'company_new')?.value ?? '').trim();
  const errors: Record<string, string> = {};
  if (!picked && !newName) errors.company_new = 'Choose an existing company or enter a new name.';
  if (picked && newName) errors.company_new = 'Use either an existing company or a new name, not both.';
  const email = String(val(v, 'contact_email')?.value ?? '').trim();
  const body: any = {
    company: picked ? { id: picked.value } : { name: newName, industry: val(v, 'industry')?.selected_option?.value, hqCity: String(val(v, 'hq_city')?.value ?? '').trim() || undefined },
    departmentId: val(v, 'department')?.selected_option?.value, source: val(v, 'source')?.selected_option?.value, summary: String(val(v, 'summary')?.value ?? '').trim() || undefined,
    contact: { name: String(val(v, 'contact_name')?.value ?? '').trim(), title: String(val(v, 'contact_title')?.value ?? '').trim() || undefined, email: email || undefined, phone: String(val(v, 'contact_phone')?.value ?? '').trim() || undefined },
  };
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  return { errors, body, companyName: picked ? String(picked.text?.text ?? '') : newName, submit: (val(v, 'submit_now')?.selected_options ?? []).length > 0 };
}

// ------------------------------------------------------------------ Lead detail
export function leadDetailView(l: any, me: Me) {
  const p = me.permissions; const owner = l.ownerId === me.id; const b: Block[] = [
    md(`*${l.company.name}* · ${l.department}  \`${l.code}\`\n${APPROVAL[l.approval]} · ${STATUS[l.status]}${l.conversion !== 'none' ? ` · conversion ${l.conversion}` : ''}\nOwner ${l.owner} · ${l.team ?? 'no team'}`)];
  if (l.decision?.reason) b.push({ type: 'section', text: { type: 'mrkdwn', text: `*${l.approval === 'rejected' ? 'Rejected' : 'Returned'} by ${l.decision.decidedBy}:* ${l.decision.reason}` } });
  if (l.summary) b.push(md(l.summary));
  b.push(ctx(l.contacts.map((c: any) => [c.name + (c.title ? `, ${c.title}` : ''), c.email, c.phone].filter(Boolean).join(' · ')).join('\n') || 'No contacts'));
  if (l.confirmation) b.push(md(`*Participation confirmed ${fmtDate(l.confirmation.confirmedOn)}* (${l.confirmation.mode ?? 'n/a'})\n${l.confirmation.details}`));
  if (l.conversion === 'requested') b.push(md(`*Conversion requested:* ${l.conversionInfo.roles}, ${l.conversionInfo.openings} openings${l.conversionInfo.timeline ? `\n${l.conversionInfo.timeline}` : ''}`));
  const acts: Block[] = [];
  if (owner && p.createLead && ['draft', 'returned'].includes(l.approval)) acts.push(btn('Submit for approval', 'lead_submit', l.id, 'primary'));
  if (p.approveLead && l.approval === 'pending_approval') acts.push(btn('Approve', 'lead_approve', l.id, 'primary'), btn('Return', 'lead_return', l.id), btn('Reject', 'lead_reject', l.id, 'danger'));
  if (l.approval === 'approved' && !['converted', 'closed'].includes(l.status)) {
    acts.push(btn('Add note', 'lead_note', l.id), btn('Record confirmation', 'lead_confirm', l.id));
    if (owner) acts.push(btn('Log activity', 'lead_activity', l.id), btn('Add contact', 'lead_contact', l.id), btn('Record outcome', 'lead_outcome', l.id));
    if (p.requestConversion && l.status === 'participation_confirmed' && l.conversion === 'none') acts.push(btn('Request conversion', 'lead_request_conv', l.id, 'primary'));
    if (p.convertLead && l.status === 'participation_confirmed' && l.conversion !== 'converted') acts.push(btn('Convert to opportunity', 'lead_convert', l.id, 'primary'));
  }
  if (acts.length) b.push({ type: 'actions', elements: acts.slice(0, 25) });
  b.push({ type: 'divider' }, md('*Recent activity*'), ctx(l.activities.slice(0, 6).map((a: any) => `${fmtDate(a.occurredAt)} · ${a.actor ?? 'System'}: ${a.text}`).join('\n') || 'No activity yet.'));
  return modal('lead_detail_modal', `${l.code}`, b, null);
}

export const reasonView = (action: 'return' | 'reject', id: string) => modal('lead_reason_modal', action === 'return' ? 'Return lead' : 'Reject lead',
  [input('reason', 'Reason (required)', text('Explain what needs to change', true, 2000), false)], action === 'return' ? 'Return' : 'Reject', { id, action });
export const confirmView = (id: string) => modal('lead_confirm_modal', 'Record confirmation', [
  input('date', 'Confirmed on', { type: 'datepicker' }, false),
  input('mode', 'How was it confirmed?', { type: 'static_select', options: ['Email', 'Call', 'Meeting', 'Message'].map((m) => opt(m, m)) }),
  input('details', 'Details', text('What did the company confirm?', true, 4000), false)], 'Save', { id });
export const conversionView = (id: string) => modal('lead_conv_modal', 'Request conversion', [
  input('roles', 'Roles', text(undefined, false, 500), false), input('openings', 'Openings', { type: 'number_input', is_decimal_allowed: false, min_value: '1' }, false),
  input('timeline', 'Timeline', text(undefined, false, 500)), input('note', 'Note', text(undefined, true, 2000))], 'Send request', { id });
export const activityView = (id: string) => modal('lead_activity_modal', 'Log activity', [
  input('type', 'Type', { type: 'static_select', initial_option: opt('Call', 'call'), options: [['Call', 'call'], ['Email', 'email'], ['Meeting', 'meeting'], ['Message', 'message'], ['Other', 'other']].map(([t, v]) => opt(t, v)) }, false),
  input('text', 'What happened', text(undefined, true, 4000), false)], 'Save', { id });
export const contactView = (id: string) => modal('lead_contact_modal', 'Add recruiter contact', [
  input('name', 'Name', text(undefined, false, 200), false), input('title', 'Title', text(undefined, false, 200)),
  input('email', 'Email', { type: 'email_text_input' }), input('phone', 'Phone', text(undefined, false, 50))], 'Save', { id });
export const outcomeView = (id: string) => modal('lead_outcome_modal', 'Record outcome', [
  input('date', 'Recorded on', { type: 'datepicker' }), input('text', 'Outcome', text('What was the result?', true, 4000), false)], 'Save', { id });
export const noteView = (id: string) => modal('lead_note_modal', 'Add note', [input('body', 'Note', text(undefined, true, 4000), false)], 'Save', { id });

// ------------------------------------------------------------------ Opportunity
export function oppDetailView(o: any, me: Me) {
  const p = me.permissions; const c = o.criteria ?? {};
  const b: Block[] = [md(`*${o.company}* · ${o.title || 'Untitled'}  \`${o.code}\`\n${OPP[o.status]}${o.deadline ? ` · closes ${fmtDate(o.deadline)}` : ''}\n${[o.location, o.compensationLabel, o.openings ? `${o.openings} openings` : null].filter(Boolean).join(' · ')}`)];
  if (o.reviewNote && o.status === 'returned') b.push(md(`*Returned:* ${o.reviewNote}`));
  b.push(md(o.jd || '_No job description yet._'));
  b.push(ctx(`Departments: ${o.departments.map((d: any) => d.name).join(', ') || 'none'}\nMin CGPA ${c.minCgpa ?? 'n/a'} · Class 10 ${c.class10Min ?? 'n/a'}% · Class 12 ${c.class12Min ?? 'n/a'}% · Backlogs ${c.maxActiveBacklogs ?? 'n/a'} active, ${c.maxHistoricalBacklogs ?? 'n/a'} historical · Year ${c.graduationYear ?? 'n/a'}`));
  const acts: Block[] = [];
  if (p.convertLead && ['draft', 'returned'].includes(o.status)) acts.push(btn('Edit details', 'opp_edit', o.id), btn('Submit for review', 'opp_submit', o.id, 'primary'));
  if (p.reviewOpportunity && o.status === 'pending_review') acts.push(btn('Approve and publish', 'opp_approve', o.id, 'primary'), btn('Return', 'opp_return', o.id));
  if (o.status === 'published') acts.push(btn('Applications', 'opp_applicants', o.id), btn('Drive rounds', 'opp_rounds', o.id));
  if (acts.length) b.push({ type: 'actions', elements: acts });
  return modal('opp_detail_modal', o.code, b, null);
}
// Three-step opportunity editor. Each step saves to the draft when the user moves on, goes back or closes the modal.
export const OPP_STEPS = 3;
const STEP_TITLE = ['Step 1 of 3: Role', 'Step 2 of 3: Eligibility', 'Step 3 of 3: Review'];
export function oppStepView(o: any, lk: Lookups, step: 1 | 2 | 3, missing: string[] = []) {
  const c = o.criteria ?? {}; const init = (v: unknown) => (v === null || v === undefined ? {} : { initial_value: String(v) });
  const num = (v: unknown, extra: Block) => ({ ...extra, ...(v != null ? { initial_value: String(v) } : {}) });
  let blocks: Block[] = [];
  if (step === 1) {
    blocks = [
      input('title', 'Title', { ...text(undefined, false, 300), ...init(o.title) }, false),
      input('employment', 'Employment type', { type: 'static_select', options: EMPLOYMENT.map(([v, l]) => opt(l, v)), initial_option: opt(EMPLOYMENT.find(([v]) => v === o.employmentType)?.[1] ?? 'Full-time', o.employmentType ?? 'full_time') }),
      input('jd', 'Job description', { ...text(undefined, true, 3000), ...init(o.jd) }),
      input('location', 'Location', { ...text(undefined, false, 200), ...init(o.location) }), input('compensation', 'Compensation', { ...text(undefined, false, 100), ...init(o.compensationLabel) }),
      input('openings', 'Openings', num(o.openings, { type: 'number_input', is_decimal_allowed: false, min_value: '1' })),
      input('deadline', 'Application deadline', { type: 'datepicker', ...(o.deadline ? { initial_date: String(o.deadline).slice(0, 10) } : {}) }),
    ];
  } else if (step === 2) {
    const depts = lk.departments.filter((d) => d.active).map((d) => opt(d.name, d.id)); const selected = depts.filter((d) => (c.departmentIds ?? []).includes(d.value));
    blocks = [
      input('departments', 'Eligible departments', { type: 'multi_static_select', options: depts, ...(selected.length ? { initial_options: selected } : {}) }),
      input('cgpa', 'Minimum CGPA', num(c.minCgpa, { type: 'number_input', is_decimal_allowed: true, min_value: '0', max_value: '10' })),
      input('c10', 'Class 10 minimum %', num(c.class10Min, { type: 'number_input', is_decimal_allowed: true, min_value: '0', max_value: '100' })),
      input('c12', 'Class 12 minimum %', num(c.class12Min, { type: 'number_input', is_decimal_allowed: true, min_value: '0', max_value: '100' })),
      input('active_backlogs', 'Maximum active backlogs', num(c.maxActiveBacklogs, { type: 'number_input', is_decimal_allowed: false, min_value: '0' })),
      input('hist_backlogs', 'Maximum historical backlogs', num(c.maxHistoricalBacklogs, { type: 'number_input', is_decimal_allowed: false, min_value: '0' })),
      input('grad_year', 'Graduation year', num(c.graduationYear, { type: 'number_input', is_decimal_allowed: false, min_value: '2000', max_value: '2100' })),
      md('By default every course of the chosen departments is eligible. Courses and required documents can be adjusted in the Admin Console.'),
    ];
  } else {
    blocks = [
      input('skills', 'Required skills (comma separated, informational)', { ...text(undefined, false, 500), ...init((c.requiredSkills ?? []).join(', ') || null) }),
      input('additional', 'Additional criteria (informational)', { ...text(undefined, true, 1000), ...init(c.additionalCriteria) }),
      md(`*${o.title || 'Untitled'}*\n${[o.location, o.compensationLabel, o.openings ? `${o.openings} openings` : null, o.deadline ? `closes ${fmtDate(o.deadline)}` : null].filter(Boolean).join(' · ') || '_No role details yet._'}`),
      ctx(`Departments: ${(o.departments ?? []).map((d: any) => d.name).join(', ') || 'none'} · Min CGPA ${c.minCgpa ?? 'n/a'} · Class 10 ${c.class10Min ?? 'n/a'}% · Class 12 ${c.class12Min ?? 'n/a'}%`),
      missing.length ? md(`*Still needed before you can submit for review:* ${missing.join(', ')}`) : md('All required details are filled in. Close this window and choose *Submit for review*.'),
    ];
  }
  if (step > 1) blocks.push({ type: 'actions', block_id: 'wizard_nav', elements: [btn('Back', 'opp_wizard_back', o.id)] });
  return { ...modal('opp_wizard_modal', STEP_TITLE[step - 1], blocks, step === OPP_STEPS ? 'Save draft' : 'Next', { id: o.id, version: o.version, step }), notify_on_close: true };
}
/** Reads the fields of one step. Only that step's keys are returned so saving one step never touches another. */
export function parseOppStep(step: number, v: Values) {
  const num = (k: string) => { const s = val(v, k)?.value; return s === undefined || s === null || s === '' ? null : Number(s); };
  const s = (k: string) => { const x = String(val(v, k)?.value ?? '').trim(); return x === '' ? null : x; };
  if (step === 1) return { ...(s('title') ? { title: s('title') as string } : {}), employmentType: val(v, 'employment')?.selected_option?.value, jd: s('jd'), location: s('location'), compensationLabel: s('compensation'), openings: num('openings'), deadline: val(v, 'deadline')?.selected_date ?? null };
  if (step === 2) return { departmentIds: (val(v, 'departments')?.selected_options ?? []).map((o: any) => o.value), minCgpa: num('cgpa'), class10Min: num('c10'), class12Min: num('c12'), maxActiveBacklogs: num('active_backlogs'), maxHistoricalBacklogs: num('hist_backlogs'), graduationYear: num('grad_year') };
  return { requiredSkills: (s('skills') ?? '').split(',').map((x) => x.trim()).filter(Boolean), additionalCriteria: s('additional') };
}
export const oppReturnView = (id: string) => modal('opp_return_modal', 'Return opportunity', [input('note', 'What needs to change (required)', text(undefined, true, 2000), false)], 'Return', { id });
export const messageView = (title: string, message: string) => modal('message_modal', title, [md(message)], null);

// ------------------------------------------------------------------ Applications
export type Applicant = { id: string; studentName: string; universityId: string; course: string | null; cgpa: number | string; currentStage: number; outcome: string };
export const STAGE_NAMES = ['Applied', 'Resume Screening', 'Online Assessment', 'Technical Interview', 'HR Interview', 'Selected'];
export function applicantsView(oppId: string, title: string, items: Applicant[]) {
  const b: Block[] = [md(`*${title}*\n${items.length} application${items.length === 1 ? '' : 's'}`)];
  for (const a of items.slice(0, 33)) {
    const state = a.outcome === 'rejected' ? 'Not selected' : a.currentStage === 5 ? 'Selected' : STAGE_NAMES[a.currentStage];
    b.push(md(`*${a.studentName}* \`${a.universityId}\`\n${a.course ?? ''} · CGPA ${a.cgpa} · ${state}`));
    if (a.outcome === 'active' && a.currentStage < 5) b.push({ type: 'actions', elements: [btn(`Move to ${STAGE_NAMES[a.currentStage + 1]}`, 'app_advance', a.id, 'primary'), btn('Not selected', 'app_reject', a.id, 'danger')] });
  }
  if (items.length > 33) b.push(ctx(`Showing 33 of ${items.length}. Open the Admin Console for the full list.`));
  return modal('applicants_modal', 'Applications', b, null, { oppId, title });
}

// ------------------------------------------------------------------ Search
export function searchText(q: string, r: { engagements: any[]; opportunities: any[] }) {
  const lines = [...r.engagements.slice(0, 10).map((l) => `Lead · *${l.company}* ${l.department} \`${l.code}\` · ${APPROVAL[l.approval]}, ${STATUS[l.status]} · ${l.owner}`),
    ...r.opportunities.slice(0, 10).map((o) => `Opportunity · *${o.company}* ${o.title || 'Untitled'} \`${o.code}\` · ${OPP[o.status]}`)];
  return lines.length ? `Results for "${q}":\n${lines.join('\n')}` : `No results for "${q}".`;
}

// ------------------------------------------------------------------ Drive rounds
export type RoundParticipant = { applicationId: string; studentName: string; universityId: string; attended: boolean | null; result: 'pending' | 'passed' | 'failed' };
export type Round = { id: string; seq: number; name: string; kind: string; scheduledAt: string | null; venue: string | null; status: 'planned' | 'open' | 'completed'; participants: RoundParticipant[] };
export type Rounds = { finalized: boolean; rounds: Round[] };
const ROUND_KIND: Record<string, string> = { aptitude: 'Aptitude', group_discussion: 'Group discussion', technical: 'Technical', hr: 'HR', other: 'Other' };
const ROUND_STATUS: Record<string, string> = { planned: 'Planned', open: 'Open', completed: 'Completed' };
/** Slack's multi-select holds at most 100 options. Larger groups are handled in the Admin Console. */
export const ROUND_PICK_LIMIT = 100;
const fmtWhen = (s: string | null) => {
  if (!s) return 'not scheduled';
  const d = new Date(s); if (Number.isNaN(d.getTime())) return 'not scheduled';
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${fmtDate(s)} ${time}`;
};
const person = (p: RoundParticipant) => opt(`${p.studentName} (${p.universityId})`, p.applicationId);

export function roundsView(oppId: string, title: string, data: Rounds, canRun: boolean) {
  const rs = data.rounds;
  const b: Block[] = [md(`*${title}*\n${rs.length} round${rs.length === 1 ? '' : 's'}${data.finalized ? ' · final selection recorded' : ''}`)];
  if (!rs.length) b.push(ctx(canRun ? 'No rounds yet. Add the first round. Applicants who are still active join round 1 when it opens.' : 'No rounds have been set up for this drive.'));
  for (const r of rs) {
    const present = r.participants.filter((p) => p.attended === true).length, passed = r.participants.filter((p) => p.result === 'passed').length, failed = r.participants.filter((p) => p.result === 'failed').length;
    b.push(md(`*Round ${r.seq}: ${r.name}* · ${ROUND_KIND[r.kind] ?? r.kind} · ${ROUND_STATUS[r.status]}\n${fmtWhen(r.scheduledAt)}${r.venue ? ` · ${r.venue}` : ''}`));
    if (r.participants.length) b.push(ctx(`${r.participants.length} students · ${present} present · ${passed} cleared · ${failed} not cleared`));
    if (canRun && !data.finalized) {
      const e: Block[] = [];
      if (r.status === 'planned') e.push(btn('Edit', 'round_edit', r.id), btn('Open round', 'round_open', r.id, 'primary'));
      if (r.status === 'open') e.push(btn('Attendance', 'round_attendance', r.id), btn('Results', 'round_results', r.id), btn('Complete round', 'round_complete', r.id, 'primary'));
      if (e.length) b.push({ type: 'actions', elements: e });
    }
  }
  if (canRun && !data.finalized) {
    const e: Block[] = [btn('Add round', 'round_add', oppId)];
    if (rs.length && rs.every((r) => r.status === 'completed')) e.push(btn('Final selection', 'round_finalize', oppId, 'primary'));
    b.push({ type: 'actions', elements: e });
  }
  return modal('rounds_modal', 'Drive rounds', b, null, { oppId, title });
}

export const ROUND_KINDS = Object.entries(ROUND_KIND).map(([v, t]) => opt(t, v));
export function roundFormView(oppId: string, parentViewId: string | undefined, round?: Round) {
  const when = round?.scheduledAt ? new Date(round.scheduledAt) : null;
  const ist = when ? new Date(when.getTime() + 330 * 60_000).toISOString() : '';
  return modal('round_form_modal', round ? 'Edit round' : 'Add round', [
    input('name', 'Round name', { ...text('For example, Online aptitude test'), ...(round ? { initial_value: round.name } : {}) }, false),
    input('kind', 'Type', { type: 'static_select', options: ROUND_KINDS, initial_option: ROUND_KINDS.find((o) => o.value === (round?.kind ?? 'aptitude')) }, false),
    input('date', 'Date', { type: 'datepicker', ...(ist ? { initial_date: ist.slice(0, 10) } : {}) }),
    input('time', 'Time (India time)', { type: 'timepicker', ...(ist ? { initial_time: ist.slice(11, 16) } : {}) }),
    input('venue', 'Venue or meeting link', { ...text(), ...(round?.venue ? { initial_value: round.venue } : {}) }),
  ], round ? 'Save' : 'Add round', { oppId, roundId: round?.id, parentViewId });
}
/** Date and time pickers to an ISO instant in India time, or null when neither is given. A time without a date is an error. */
export function parseRoundSchedule(date?: string | null, time?: string | null): { at: string | null; error?: string } {
  if (!date && !time) return { at: null };
  if (!date) return { at: null, error: 'Choose a date as well as a time.' };
  return { at: `${date}T${time || '09:00'}:00+05:30` };
}

export function attendanceView(round: Round, oppId: string, parentViewId: string | undefined) {
  if (round.participants.length > ROUND_PICK_LIMIT) return messageView('Too many students', `This round has ${round.participants.length} students. Record attendance for groups above ${ROUND_PICK_LIMIT} in the Admin Console.`);
  const sel = round.participants.filter((p) => p.attended === true).map(person);
  return modal('round_attendance_modal', `Attendance: round ${round.seq}`, [
    md(`*${round.name}*\nSelect everyone who attended. Students you leave out are recorded as absent and are not shortlisted for the next round.`),
    input('present', 'Present', { type: 'multi_static_select', options: round.participants.map(person), ...(sel.length ? { initial_options: sel } : {}), placeholder: { type: 'plain_text', text: 'Select students' } }),
  ], 'Save attendance', { oppId, roundId: round.id, parentViewId });
}

export function resultsView(round: Round, oppId: string, parentViewId: string | undefined) {
  const present = round.participants.filter((p) => p.attended === true);
  if (!present.length) return messageView('Record attendance first', 'Results can only be recorded for students marked present. Record attendance for this round first.');
  if (present.length > ROUND_PICK_LIMIT) return messageView('Too many students', `${present.length} students are present. Record results for groups above ${ROUND_PICK_LIMIT} in the Admin Console.`);
  const sel = present.filter((p) => p.result === 'passed').map(person);
  return modal('round_results_modal', `Results: round ${round.seq}`, [
    md(`*${round.name}*\nSelect the students who cleared this round. Every other student who attended is recorded as not cleared and is marked not selected.`),
    input('passed', 'Cleared the round', { type: 'multi_static_select', options: present.map(person), ...(sel.length ? { initial_options: sel } : {}), placeholder: { type: 'plain_text', text: 'Select students' } }),
  ], 'Save results', { oppId, roundId: round.id, parentViewId, present: present.map((p) => p.applicationId) });
}

export function finalizeView(oppId: string, last: Round, parentViewId: string | undefined) {
  const finalists = last.participants.filter((p) => p.result === 'passed');
  if (!finalists.length) return messageView('No finalists', 'Nobody cleared the last round, so nobody can be selected. Everyone in this drive stays not selected.');
  if (finalists.length > ROUND_PICK_LIMIT) return messageView('Too many finalists', `${finalists.length} students cleared the last round. Record the final selection for groups above ${ROUND_PICK_LIMIT} in the Admin Console.`);
  return modal('round_finalize_modal', 'Final selection', [
    md(`*Last round: ${last.name}*\nChoose who is selected from those who cleared it. Everyone else in this drive is marked not selected. This cannot be undone.`),
    input('selected', 'Selected students', { type: 'multi_static_select', options: finalists.map(person), initial_options: finalists.map(person), placeholder: { type: 'plain_text', text: 'Select students' } }, false),
  ], 'Record selection', { oppId, parentViewId });
}

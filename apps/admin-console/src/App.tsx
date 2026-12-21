import React, { useState } from 'react';
import { Avatar, Badge, Empty, ErrorBox, Field, LoginForm, Loading, Modal, SkipLink, useAuth, useLoad, useToast, fmtDate, fmtDateTime, STAGES, APPROVAL_LABEL, STATUS_LABEL, OPP_LABEL, ROLE_LABEL, EMP_LABEL, SOURCE_LABEL, DOC_LABEL, INDUSTRY_LABEL, badgeFor, type Api } from '@gu/ui';

type Me = { id: string; fullName: string; role: string; teamName: string | null; title: string | null; permissions: Record<string, boolean>; unread: number };

const DEV_ACCOUNTS = [
  ['somya.sharma', 'Somya Sharma (Super Admin)'], ['manager.test', 'Manager Test (Placement Manager)'], ['team.lead.1', 'Team Lead 1'], ['team.lead.2', 'Team Lead 2'],
  ['coordinator.a', 'Coordinator A'], ['coordinator.b', 'Coordinator B'], ['coordinator.c', 'Coordinator C'], ['coordinator.d', 'Coordinator D'], ['coordinator.e', 'Coordinator E'],
].map(([l, label]) => ({ email: `${l}@placement-test.example`, label }));

type NavItem = { id: string; label: string; show(p: Me['permissions'], role: string): boolean };
const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', show: () => true },
  { id: 'notifications', label: 'Notifications', show: () => true },
  { id: 'leads', label: 'Leads', show: () => true },
  { id: 'opportunities', label: 'Opportunities', show: () => true },
  { id: 'reports', label: 'Reports', show: (p, r) => p.viewManagement || r === 'teamlead' },
  { id: 'students', label: 'Students', show: (p) => p.manageUsers || p.viewManagement },
  { id: 'companies', label: 'Company master', show: (p) => p.manageUsers || p.viewManagement },
  { id: 'users', label: 'Users', show: (p) => p.manageUsers },
  { id: 'teams', label: 'Teams and hierarchy', show: (p) => p.manageUsers },
  { id: 'departments', label: 'Departments and courses', show: (p) => p.configSystem },
  { id: 'permissions', label: 'Roles and permissions', show: (p) => p.manageUsers },
  { id: 'settings', label: 'Settings', show: (p) => p.configSystem },
  { id: 'audit', label: 'Audit log', show: (p) => p.manageUsers || p.viewManagement },
];

export function App() {
  const { signedIn, ready, api, signOut } = useAuth();
  const [page, setPage] = useState('overview');
  const me = useLoad<Me | null>(() => (signedIn ? api.get('/api/v1/me') : Promise.resolve(null)), [signedIn]);
  if (!ready) return <Loading />;
  if (!signedIn || (me.error as any)?.status === 403) {
    return <div className="st-login"><div className="st-hero"><div className="row"><div className="logo" style={{ background: '#fff', color: '#0B1F4B' }}>GU</div><b>Galgotias University</b></div>
      <div><h1>Placement Admin Console</h1><p>Users, teams, departments, permissions and the audit trail for the placement platform.</p></div><div className="small">Synthetic test data only</div></div>
      <div className="st-form"><LoginForm title="Sign in" subtitle="Placement staff only." accounts={DEV_ACCOUNTS} />
        {(me.error as any)?.status === 403 && <div className="alert err" role="alert">This account is not a placement staff account.</div>}</div></div>;
  }
  if (me.loading || !me.data) return me.error ? <ErrorBox error={me.error} /> : <Loading />;
  const m = me.data; const items = NAV.filter((n) => n.show(m.permissions, m.role));
  const cur = items.find((n) => n.id === page) ? page : 'overview';
  return <div className="ad" style={{ height: '100vh' }}>
    <SkipLink />
    <header className="ad-top"><div className="brand"><div className="logo">GU</div>Placement Admin Console</div><div className="spacer" />
      <div className="row"><Avatar name={m.fullName} /><div><div className="strong small">{m.fullName}</div><div className="xs muted">{ROLE_LABEL[m.role]}{m.teamName ? `, ${m.teamName}` : ''}</div></div>
        <button className="btn sm" onClick={signOut}>Sign out</button></div></header>
    <div className="ad-body"><nav className="ad-side" aria-label="Main">{items.map((n) => <button key={n.id} className={`nav-i ${cur === n.id ? 'on' : ''}`} aria-current={cur === n.id ? 'page' : undefined} onClick={() => setPage(n.id)}>{n.label}</button>)}</nav>
      <main className="ad-main" id="main-content" tabIndex={0} aria-label="Page content"><div className="ad-in"><Page id={cur} me={m} api={api} go={setPage} /></div></main></div></div>;
}

function Page({ id, me, api, go }: { id: string; me: Me; api: Api; go(p: string): void }) {
  switch (id) {
    case 'overview': return <Overview me={me} api={api} />;
    case 'notifications': return <Notifications api={api} go={go} />;
    case 'leads': return <Leads me={me} api={api} />;
    case 'opportunities': return <Opportunities me={me} api={api} />;
    case 'reports': return <Reports api={api} me={me} />;
    case 'students': return <Students api={api} me={me} />;
    case 'companies': return <Companies api={api} />;
    case 'users': return <Users api={api} />;
    case 'teams': return <Teams api={api} />;
    case 'departments': return <Departments api={api} />;
    case 'permissions': return <Permissions api={api} me={me} />;
    case 'settings': return <Settings api={api} />;
    case 'audit': return <Audit api={api} me={me} />;
    default: return null;
  }
}

/** Downloads a server-side CSV export. The server limits rows to what the signed-in person may see and records the export in the audit log. */
function useCsvExport(api: Api) {
  const t = useToast();
  return async (path: string) => {
    try { const b = await api.download(path); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = path.split('?')[0].split('/').pop() + '.csv'; a.click(); URL.revokeObjectURL(a.href); t.ok('Export downloaded'); } catch (e) { t.fail(e); }
  };
}
const PageH = ({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) => <div className="page-h"><div><h2>{title}</h2>{sub && <div className="muted small">{sub}</div>}</div><div className="row">{children}</div></div>;
const Tile = ({ v, l, s }: { v: React.ReactNode; l: string; s?: string }) => <div className="tile"><div className="v">{v}</div><div className="l">{l}</div>{s && <div className="s">{s}</div>}</div>;

// ---------------------------------------------------------------- Overview
function Overview({ me, api }: { me: Me; api: Api }) {
  const s = useLoad(() => api.get('/api/v1/reports/summary'), []);
  const o = useLoad(() => (me.permissions.manageUsers ? api.get('/api/v1/admin/overview') : Promise.resolve(null)), []);
  const dep = useLoad(() => (me.permissions.viewManagement ? api.get('/api/v1/reports/department-progress') : Promise.resolve(null)), []);
  const tm = useLoad(() => (me.permissions.viewManagement ? api.get('/api/v1/reports/team-comparison') : Promise.resolve(null)), []);
  const bars = (rows: { label: string; n: number }[]) => { const total = rows.reduce((a, r) => a + r.n, 0); return rows.map((r) => <div className="mb12" key={r.label}><div className="row between small"><b>{r.label}</b><span className="muted">{r.n}</span></div><div className="bar" role="img" aria-label={`${r.label}: ${r.n} of ${total} leads`}><i style={{ width: `${total ? (r.n / total) * 100 : 0}%` }} /></div></div>); };
  return <>
    <PageH title="Overview" sub={`Welcome, ${me.fullName}. Figures follow your own visibility.`} />
    {s.error ? <ErrorBox error={s.error} /> : !s.data ? <Loading /> : <div className="grid c4">
      <Tile v={s.data.leads} l="Leads in scope" /><Tile v={s.data.awaitingApproval} l="Awaiting approval" /><Tile v={s.data.conversionRequests} l="Conversion requests" />
      <Tile v={s.data.opportunitiesInReview} l="Opportunities in review" /><Tile v={s.data.published} l="Published opportunities" /><Tile v={s.data.applications} l="Applications" />
      <Tile v={s.data.confirmed} l="Participation confirmed" /><Tile v={s.data.selected} l="Students selected" /></div>}
    {dep.data && tm.data && <div className="grid c2 mt16"><div className="card"><div className="card-h"><h3>Leads by department</h3></div>{bars(dep.data.items.map((r: any) => ({ label: r.department, n: Number(r.leads) })))}</div>
      <div className="card"><div className="card-h"><h3>Leads by team</h3></div>{bars(tm.data.items.map((r: any) => ({ label: r.team, n: Number(r.leads) })))}<div className="small muted">Leads owned by coordinators who are not in a team are not counted.</div></div></div>}
    {o.data && <div className="grid c2 mt16"><div className="card"><div className="card-h"><h3>Platform</h3></div>
      <dl className="kv"><dt>Users</dt><dd>{o.data.counts.users}</dd><dt>Teams</dt><dd>{o.data.counts.teams}</dd><dt>Active departments</dt><dd>{o.data.counts.departments}</dd><dt>Students</dt><dd>{o.data.counts.students}</dd></dl></div>
      <div className="card"><div className="card-h"><h3>Recent activity</h3></div>{o.data.recentAudit.map((a: any) => <div className="msg" key={a.id}><div className="body"><div className="small"><b>{a.actor ?? 'System'}</b> {a.action}</div><div className="xs muted">{a.targetLabel} · {fmtDateTime(a.at)}</div></div></div>)}</div></div>}
  </>;
}

// ---------------------------------------------------------------- Leads
function Leads({ me, api }: { me: Me; api: Api }) {
  const exportCsv = useCsvExport(api);
  const [q, setQ] = useState(''); const [approval, setApproval] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const list = useLoad(() => api.get(`/api/v1/engagements?limit=100${q ? `&q=${encodeURIComponent(q)}` : ''}${approval ? `&approval=${approval}` : ''}`), [q, approval]);
  return <>
    <PageH title="Leads" sub="Private by design: coordinators see their own leads, Team Leads see their team, Manager and Super Admin see all."><button className="btn" onClick={() => exportCsv('/api/v1/exports/leads')}>Export CSV</button></PageH>
    <div className="row mb12"><input className="input" style={{ maxWidth: 320 }} placeholder="Search company, code, department, recruiter" aria-label="Search leads" value={q} onChange={(e) => setQ(e.target.value)} />
      <select className="select" style={{ maxWidth: 220 }} aria-label="Approval state" value={approval} onChange={(e) => setApproval(e.target.value)}><option value="">All approval states</option>{Object.entries(APPROVAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    {list.error ? <ErrorBox error={list.error} /> : !list.data ? <Loading /> : list.data.items.length === 0 ? <Empty title="No leads in your scope">Nothing matches these filters.</Empty> :
      <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Code</th><th>Company</th><th>Department</th><th>Owner</th><th>Team</th><th>Approval</th><th>Status</th></tr></thead><tbody>
        {list.data.items.map((l: any) => <tr key={l.id} className="hov"><td className="mono">{l.code}</td><td><button className="lnk" onClick={() => setOpen(l.id)}>{l.company}</button></td><td>{l.department}</td><td>{l.owner}</td><td>{l.team}</td>
          <td><Badge tone={badgeFor('approval', l.approval)}>{APPROVAL_LABEL[l.approval]}</Badge></td><td><Badge tone={badgeFor('status', l.status)}>{STATUS_LABEL[l.status]}</Badge></td></tr>)}</tbody></table></div>}
    {open && <LeadDetail id={open} me={me} api={api} onClose={() => { setOpen(null); list.reload(); }} />}
  </>;
}

function LeadDetail({ id, me, api, onClose }: { id: string; me: Me; api: Api; onClose(): void }) {
  const d = useLoad(() => api.get(`/api/v1/engagements/${id}`), [id]); const t = useToast(); const [dlg, setDlg] = useState<null | 'return' | 'reject' | 'convert' | 'request'>(null); const [own, setOwn] = useState<null | 'activity' | 'contact' | 'outcome' | 'note' | 'confirm'>(null); const [of, setOf] = useState<Record<string, string>>({}); const [rq, setRq] = useState({ roles: '', openings: '', timeline: '', note: '' }); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); try { await fn(); t.ok(msg); setDlg(null); setReason(''); d.reload(); } catch (e) { t.fail(e); } finally { setBusy(false); } };
  const l = d.data;
  return <Modal title={l ? `${l.code} · ${l.company.name} / ${l.department}` : 'Lead'} wide onClose={onClose}>
    {d.error ? <ErrorBox error={d.error} /> : !l ? <Loading /> : <>
      <div className="row wrap mb12"><Badge tone={badgeFor('approval', l.approval)}>{APPROVAL_LABEL[l.approval]}</Badge><Badge tone={badgeFor('status', l.status)}>{STATUS_LABEL[l.status]}</Badge>
        {l.conversion !== 'none' && <Badge tone="navy">Conversion {l.conversion}</Badge>}<span className="muted small">Owner {l.owner} · {l.team}</span></div>
      {l.decision?.reason && <div className="alert warn mb12"><div><b>{l.approval === 'rejected' ? 'Rejected' : 'Returned'} by {l.decision.decidedBy}:</b> {l.decision.reason}</div></div>}
      <p>{l.summary}</p>
      <dl className="kv mb12"><dt>Industry</dt><dd>{INDUSTRY_LABEL[l.company.industry] ?? ''}</dd><dt>Headquarters</dt><dd>{l.company.hqCity}</dd><dt>Source</dt><dd>{SOURCE_LABEL[l.source] ?? ''}</dd><dt>Submitted</dt><dd>{fmtDate(l.submittedAt)}</dd></dl>
      <h4 className="mb8">Contacts</h4>{l.contacts.map((c: any) => <div key={c.id} className="small">{[c.name + (c.title ? `, ${c.title}` : ''), c.email, c.phone].filter(Boolean).join(' · ')}</div>)}
      {l.confirmation && <div className="alert ok mt12"><div><b>Participation confirmed {fmtDate(l.confirmation.confirmedOn)}</b> ({l.confirmation.mode}). {l.confirmation.details}</div></div>}
      {l.conversion === 'requested' && <div className="alert info mt12"><div><b>Conversion requested:</b> {l.conversionInfo.roles}, {l.conversionInfo.openings} openings. {l.conversionInfo.timeline}</div></div>}
      {l.outcomes.length > 0 && <><h4 className="mt16 mb8">Outcomes</h4>{l.outcomes.map((o: any) => <div className="small" key={o.id}>{fmtDate(o.recordedOn)} · {o.text} <span className="muted">({o.recordedBy})</span></div>)}</>}
      {l.notes.length > 0 && <><h4 className="mt16 mb8">Notes</h4>{l.notes.map((n: any) => <div className="small" key={n.id}>{n.body} <span className="muted">({n.author}, {fmtDateTime(n.createdAt)})</span></div>)}</>}
      <h4 className="mt16 mb8">Approval trail</h4>{l.approvals.length === 0 ? <div className="muted small">No decisions yet.</div> : l.approvals.map((a: any) => <div className="small" key={a.id}>{fmtDateTime(a.at)} · {a.actor} · <b>{a.action}</b>{a.reason ? `: ${a.reason}` : ''}</div>)}
      <h4 className="mt16 mb8">Activity</h4>{l.activities.map((a: any) => <div className="msg" key={a.id}><div className="body"><div className="small">{a.text}</div><div className="xs muted">{a.actor ?? 'System'} · {fmtDateTime(a.occurredAt)}</div></div></div>)}
      {l.isOwner && l.approval === 'approved' && l.status !== 'converted' && <div className="row wrap mt16"><b className="small">Manage this lead</b>
        <button className="btn sm" onClick={() => { setOf({ type: 'call' }); setOwn('activity'); }}>Log activity</button>
        <button className="btn sm" onClick={() => { setOf({}); setOwn('contact'); }}>Add recruiter contact</button>
        <button className="btn sm" onClick={() => { setOf({}); setOwn('outcome'); }}>Record outcome</button>
        <button className="btn sm" onClick={() => { setOf({}); setOwn('note'); }}>Add note</button>
        {l.status !== 'participation_confirmed' && <button className="btn sm" onClick={() => { setOf({ mode: 'Email' }); setOwn('confirm'); }}>Record confirmation</button>}
        {l.status !== 'participation_confirmed' && <select className="select" style={{ width: 'auto' }} aria-label="Change status" value="" onChange={(e) => e.target.value && act(() => api.post(`/api/v1/engagements/${id}/status`, { status: e.target.value }), 'Status updated')}><option value="">Change status…</option>{['identified', 'contacted', 'in_discussion', 'on_hold', 'closed'].filter((x) => x !== l.status).map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}</select>}</div>}
      <div className="row end mt16">
        {l.approval === 'pending_approval' && me.permissions.approveLead && <>
          <button className="btn green" disabled={busy} onClick={() => act(() => api.post(`/api/v1/engagements/${id}/approve`), 'Lead approved')}>Approve</button>
          <button className="btn" onClick={() => setDlg('return')}>Return for modification</button><button className="btn danger" onClick={() => setDlg('reject')}>Reject</button></>}
        {me.permissions.requestConversion && !me.permissions.convertLead && l.status === 'participation_confirmed' && l.conversion === 'none' && <button className="btn primary" onClick={() => setDlg('request')}>Request conversion</button>}
        {me.permissions.convertLead && l.status === 'participation_confirmed' && l.conversion !== 'converted' && <button className="btn primary" onClick={() => setDlg('convert')}>Convert to opportunity</button>}
      </div>
      {own && <Modal title={{ activity: 'Log activity', contact: 'Add recruiter contact', outcome: 'Record outcome', note: 'Add note', confirm: 'Record company confirmation' }[own]} onClose={() => setOwn(null)} footer={<><button className="btn" onClick={() => setOwn(null)}>Cancel</button>
        <button className="btn primary" disabled={busy || ({ activity: !of.text?.trim(), contact: !of.name?.trim(), outcome: !of.text?.trim(), note: !of.text?.trim(), confirm: !of.date || !of.text?.trim() }[own])} onClick={() => {
          const v = (k: string) => (of[k] ?? '').trim() || undefined;
          const call = { activity: () => api.post(`/api/v1/engagements/${id}/activities`, { type: of.type, text: of.text }), contact: () => api.post(`/api/v1/engagements/${id}/contacts`, { name: of.name, title: v('title'), email: v('email'), phone: v('phone') }),
            outcome: () => api.post(`/api/v1/engagements/${id}/outcomes`, { text: of.text, recordedOn: v('date') }), note: () => api.post(`/api/v1/engagements/${id}/notes`, { body: of.text }),
            confirm: () => api.post(`/api/v1/engagements/${id}/confirmation`, { confirmedOn: of.date, mode: of.mode, details: of.text }) }[own];
          act(call, 'Saved').then(() => setOwn(null)); }}>Save</button></>}>
        {own === 'activity' && <Field label="Type"><select className="select" aria-label="Activity type" value={of.type} onChange={(e) => setOf({ ...of, type: e.target.value })}>{['call', 'email', 'meeting', 'message', 'other'].map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select></Field>}
        {own === 'contact' && <><Field label="Name"><input className="input" aria-label="Contact name" value={of.name ?? ''} onChange={(e) => setOf({ ...of, name: e.target.value })} /></Field><Field label="Title"><input className="input" aria-label="Contact title" value={of.title ?? ''} onChange={(e) => setOf({ ...of, title: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" aria-label="Contact email" value={of.email ?? ''} onChange={(e) => setOf({ ...of, email: e.target.value })} /></Field><Field label="Phone"><input className="input" aria-label="Contact phone" value={of.phone ?? ''} onChange={(e) => setOf({ ...of, phone: e.target.value })} /></Field></>}
        {(own === 'confirm' || own === 'outcome') && <Field label={own === 'confirm' ? 'Confirmed on' : 'Recorded on (optional)'}><input className="input" type="date" aria-label="Date" value={of.date ?? ''} onChange={(e) => setOf({ ...of, date: e.target.value })} /></Field>}
        {own === 'confirm' && <Field label="How was it confirmed?"><select className="select" aria-label="Confirmation mode" value={of.mode} onChange={(e) => setOf({ ...of, mode: e.target.value })}>{['Email', 'Call', 'Meeting', 'Message'].map((x) => <option key={x}>{x}</option>)}</select></Field>}
        {own !== 'contact' && <Field label={{ activity: 'What happened', outcome: 'Outcome', note: 'Note', confirm: 'What did the company confirm?' }[own]}><textarea className="textarea" aria-label="Details" value={of.text ?? ''} onChange={(e) => setOf({ ...of, text: e.target.value })} /></Field>}</Modal>}
      {(dlg === 'return' || dlg === 'reject') && <Modal title={dlg === 'return' ? 'Return for modification' : 'Reject lead'} onClose={() => setDlg(null)} footer={<><button className="btn" onClick={() => setDlg(null)}>Cancel</button>
        <button className={`btn ${dlg === 'reject' ? 'danger' : 'primary'}`} disabled={busy || !reason.trim()} onClick={() => act(() => api.post(`/api/v1/engagements/${id}/${dlg}`, { reason }), dlg === 'return' ? 'Lead returned' : 'Lead rejected')}>{dlg === 'return' ? 'Return' : 'Reject'}</button></>}>
        <Field label="Reason (required)"><textarea className="textarea" aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></Modal>}
      {dlg === 'request' && <Modal title="Request conversion" onClose={() => setDlg(null)} footer={<><button className="btn" onClick={() => setDlg(null)}>Cancel</button>
        <button className="btn primary" disabled={busy || !rq.roles.trim() || !Number(rq.openings)} onClick={() => act(() => api.post(`/api/v1/engagements/${id}/conversion-request`, { roles: rq.roles, openings: Number(rq.openings), timeline: rq.timeline || undefined, note: rq.note || undefined }), 'Conversion requested')}>Send request</button></>}>
        <Field label="Roles"><input className="input" aria-label="Roles" value={rq.roles} onChange={(e) => setRq({ ...rq, roles: e.target.value })} /></Field>
        <Field label="Openings"><input className="input" type="number" aria-label="Openings" value={rq.openings} onChange={(e) => setRq({ ...rq, openings: e.target.value })} /></Field>
        <Field label="Timeline"><input className="input" aria-label="Timeline" value={rq.timeline} onChange={(e) => setRq({ ...rq, timeline: e.target.value })} /></Field></Modal>}
      {dlg === 'convert' && <Modal title="Convert to opportunity" onClose={() => setDlg(null)} footer={<><button className="btn" onClick={() => setDlg(null)}>Cancel</button>
        <button className="btn primary" disabled={busy} onClick={() => act(() => api.post(`/api/v1/engagements/${id}/convert`, {}), 'Opportunity created as a draft')}>Create draft opportunity</button></>}>
        <p>This creates a draft opportunity linked to this lead. You then complete the job details and eligibility and submit it for leadership review.</p></Modal>}
    </>}</Modal>;
}

// ---------------------------------------------------------------- Opportunities
function Opportunities({ me, api }: { me: Me; api: Api }) {
  const [status, setStatus] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const list = useLoad(() => api.get(`/api/v1/opportunities${status ? `?status=${status}` : ''}`), [status]);
  return <>
    <PageH title="Opportunities" sub="Only published opportunities are ever visible to students." />
    <div className="row mb12"><select className="select" style={{ maxWidth: 240 }} aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(OPP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    {list.error ? <ErrorBox error={list.error} /> : !list.data ? <Loading /> : list.data.items.length === 0 ? <Empty title="No opportunities in your scope" /> :
      <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Code</th><th>Company</th><th>Role</th><th>Department</th><th>Deadline</th><th>Applications</th><th>Status</th></tr></thead><tbody>
        {list.data.items.map((o: any) => <tr key={o.id} className="hov"><td className="mono">{o.code}</td><td><button className="lnk" onClick={() => setOpen(o.id)}>{o.company}</button></td><td>{o.title}</td><td>{o.department}</td><td>{fmtDate(o.deadline)}</td><td>{o.applications}</td>
          <td><Badge tone={badgeFor('opp', o.status)}>{OPP_LABEL[o.status]}</Badge></td></tr>)}</tbody></table></div>}
    {open && <OppDetail id={open} me={me} api={api} onClose={() => { setOpen(null); list.reload(); }} />}
  </>;
}

function OppDetail({ id, me, api, onClose }: { id: string; me: Me; api: Api; onClose(): void }) {
  const d = useLoad(() => api.get(`/api/v1/opportunities/${id}`), [id]); const t = useToast(); const [note, setNote] = useState(''); const [ret, setRet] = useState(false); const [edit, setEdit] = useState(false);
  const run = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); t.ok(msg); setRet(false); setNote(''); d.reload(); } catch (e) { t.fail(e); } };
  const o = d.data; const c = o?.criteria;
  return <Modal title={o ? `${o.code} · ${o.company}: ${o.title}` : 'Opportunity'} wide onClose={onClose}>
    {d.error ? <ErrorBox error={d.error} /> : !o ? <Loading /> : <>
      <div className="row wrap mb12"><Badge tone={badgeFor('opp', o.status)}>{OPP_LABEL[o.status]}</Badge><span className="muted small">{EMP_LABEL[o.employmentType]} · {o.location} · {o.compensationLabel} · {o.openings} openings · closes {fmtDate(o.deadline)}</span></div>
      {o.reviewNote && o.status === 'returned' && <div className="alert warn mb12"><div><b>Returned:</b> {o.reviewNote}</div></div>}
      <p style={{ whiteSpace: 'pre-wrap' }}>{o.jd || <span className="muted">No job description yet.</span>}</p>
      <h4 className="mt12 mb8">Eligibility</h4><dl className="kv"><dt>Departments</dt><dd>{o.departments.map((x: any) => x.name).join(', ')}</dd><dt>Courses</dt><dd>{o.courses.map((x: any) => x.name).join(', ') || 'All courses of the departments'}</dd>
        <dt>Minimum CGPA</dt><dd>{c?.minCgpa}</dd><dt>Class 10 / 12</dt><dd>{c?.class10Min}% / {c?.class12Min}%</dd><dt>Backlogs</dt><dd>Active up to {c?.maxActiveBacklogs}, historical up to {c?.maxHistoricalBacklogs}</dd><dt>Graduation year</dt><dd>{c?.graduationYear}</dd>
        <dt>Skills</dt><dd>{(c?.requiredSkills ?? []).join(', ')}</dd><dt>Documents</dt><dd>{o.requiredDocuments.map((x: string) => DOC_LABEL[x]).join(', ')}</dd></dl>
      {o.status === 'published' && <Applicants id={id} api={api} />}
      {o.status === 'published' && <Rounds id={id} me={me} api={api} />}
      <h4 className="mt16 mb8">Review trail</h4>{o.reviews.map((r: any, i: number) => <div className="small" key={i}>{fmtDateTime(r.at)} · {r.actor} · <b>{r.action}</b>{r.note ? `: ${r.note}` : ''}</div>)}
      <div className="row end mt16">
        {me.permissions.convertLead && ['draft', 'returned'].includes(o.status) && <><button className="btn" onClick={() => setEdit(true)}>Edit details</button><button className="btn primary" onClick={() => run(() => api.post(`/api/v1/opportunities/${id}/submit`), 'Submitted for review')}>Submit for review</button></>}
        {me.permissions.reviewOpportunity && o.status === 'pending_review' && <><button className="btn green" onClick={() => run(() => api.post(`/api/v1/opportunities/${id}/review`, { action: 'approve' }), 'Opportunity published')}>Approve and publish</button><button className="btn" onClick={() => setRet(true)}>Return for changes</button></>}
      </div>
      {ret && <Modal title="Return for changes" onClose={() => setRet(false)} footer={<><button className="btn" onClick={() => setRet(false)}>Cancel</button><button className="btn primary" disabled={!note.trim()} onClick={() => run(() => api.post(`/api/v1/opportunities/${id}/review`, { action: 'return', note }), 'Returned for changes')}>Return</button></>}>
        <Field label="What needs to change (required)"><textarea className="textarea" aria-label="Review note" value={note} onChange={(e) => setNote(e.target.value)} /></Field></Modal>}
      {edit && <OppEdit o={o} api={api} onClose={() => { setEdit(false); d.reload(); }} />}
    </>}</Modal>;
}

function Applicants({ id, api }: { id: string; api: Api }) {
  const t = useToast(); const [tick, setTick] = useState(0); const d = useLoad(() => api.get(`/api/v1/opportunities/${id}/applicants`), [id, tick]);
  const move = async (appId: string, what: 'advance' | 'reject') => { try { await api.post(`/api/v1/applications/${appId}/${what}`, {}); t.ok(what === 'advance' ? 'Application advanced' : 'Application marked not selected'); setTick((n) => n + 1); } catch (e) { t.fail(e); } };
  const exportCsv = useCsvExport(api);
  return <><div className="row between mt16 mb8"><h4>Applicants</h4>{d.data && d.data.items.length > 0 && <button className="btn sm" onClick={() => exportCsv(`/api/v1/exports/applicants?opportunityId=${id}`)}>Export CSV</button>}</div>{d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.length === 0 ? <div className="muted small">No applications yet.</div> :
    <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Course</th><th>CGPA</th><th>Stage</th><th /></tr></thead><tbody>
      {d.data.items.map((a: any) => <tr key={a.id}><td>{a.studentName} <span className="muted xs">{a.universityId}</span></td><td>{a.course}</td><td>{a.cgpa}</td>
        <td>{a.outcome === 'rejected' ? <Badge tone="red">Not selected</Badge> : a.currentStage === 5 ? <Badge tone="green">Selected</Badge> : <Badge tone="blue">{STAGES[a.currentStage]}</Badge>}</td>
        <td style={{ textAlign: 'right' }}>{a.outcome === 'active' && a.currentStage < 5 && <div className="row"><button className="btn sm primary" onClick={() => move(a.id, 'advance')}>Move to {STAGES[a.currentStage + 1]}</button><button className="btn sm danger" onClick={() => move(a.id, 'reject')}>Not selected</button></div>}</td></tr>)}</tbody></table></div>}</>;
}

const ROUND_KINDS: [string, string][] = [['aptitude', 'Aptitude test'], ['group_discussion', 'Group discussion'], ['technical', 'Technical interview'], ['hr', 'HR interview'], ['other', 'Other']];
const toLocalInput = (v?: string | null) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

function Rounds({ id, me, api }: { id: string; me: Me; api: Api }) {
  const t = useToast(); const exportCsv = useCsvExport(api); const [tick, setTick] = useState(0); const d = useLoad(() => api.get(`/api/v1/opportunities/${id}/rounds`), [id, tick]);
  const [form, setForm] = useState<any>(null); const [sel, setSel] = useState<string[]>([]);
  const can = me.role !== 'manager';
  const run = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); t.ok(msg); setTick((x) => x + 1); } catch (e) { t.fail(e); } };
  const save = async () => {
    const body = { name: form.name, kind: form.kind, venue: form.venue || null, scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null };
    await run(() => (form.id ? api.put(`/api/v1/rounds/${form.id}`, body) : api.post(`/api/v1/opportunities/${id}/rounds`, body)), form.id ? 'Round updated' : 'Round added'); setForm(null);
  };
  const rounds: any[] = d.data?.rounds ?? []; const last = rounds[rounds.length - 1]; const finalized = d.data?.finalized;
  const canFinalize = can && !finalized && rounds.length > 0 && rounds.every((r) => r.status === 'completed');
  const finalists = canFinalize ? last.participants.filter((p: any) => p.result === 'passed') : [];
  return <><div className="row between mt16 mb8"><h4>Drive rounds</h4><div className="row">{d.data && d.data.rounds.length > 0 && <button className="btn sm" onClick={() => exportCsv(`/api/v1/exports/drive-rounds?opportunityId=${id}`)}>Export CSV</button>}{can && !finalized && <button className="btn sm" onClick={() => setForm({ name: '', kind: 'aptitude', venue: '', scheduledAt: '' })}>Add round</button>}</div></div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : rounds.length === 0 ? <div className="muted small">No rounds set up yet.</div> :
      rounds.map((r) => <div className="card mb12" key={r.id} data-testid={`round-${r.seq}`}>
        <div className="row between"><div><span className="strong">Round {r.seq}: {r.name}</span> <Badge tone={r.status === 'completed' ? 'green' : r.status === 'open' ? 'blue' : 'gray'}>{r.status === 'planned' ? 'Planned' : r.status === 'open' ? 'Open' : 'Completed'}</Badge>
          <div className="muted small">{r.scheduledAt ? fmtDateTime(r.scheduledAt) : 'Time to be announced'}{r.venue ? `, ${r.venue}` : ''}</div></div>
          {can && !finalized && <div className="row">{r.status !== 'completed' && <button className="btn sm" onClick={() => setForm({ id: r.id, name: r.name, kind: r.kind, venue: r.venue ?? '', scheduledAt: toLocalInput(r.scheduledAt) })}>Edit round {r.seq}</button>}
            {r.status === 'planned' && <button className="btn sm primary" onClick={() => run(() => api.post(`/api/v1/rounds/${r.id}/open`, {}), 'Round opened and students notified')}>Open round {r.seq}</button>}
            {r.status === 'open' && <button className="btn sm primary" onClick={() => run(() => api.post(`/api/v1/rounds/${r.id}/complete`, {}), 'Round completed')}>Complete round {r.seq}</button>}</div>}</div>
        {r.participants.length > 0 && <div className="tbl-wrap mt8"><table className="tbl"><thead><tr><th>Student</th><th>Attendance</th><th>Result</th></tr></thead><tbody>
          {r.participants.map((p: any) => <tr key={p.applicationId}><td>{p.studentName} <span className="muted xs">{p.universityId}</span></td>
            <td>{r.status === 'open' && can && p.result === 'pending' ? <div className="row"><button className={`btn sm ${p.attended === true ? 'primary' : ''}`} aria-label={`Mark ${p.studentName} present`} onClick={() => run(() => api.post(`/api/v1/rounds/${r.id}/attendance`, { entries: [{ applicationId: p.applicationId, attended: true }] }), 'Attendance saved')}>Present</button>
              <button className={`btn sm ${p.attended === false ? 'primary' : ''}`} aria-label={`Mark ${p.studentName} absent`} onClick={() => run(() => api.post(`/api/v1/rounds/${r.id}/attendance`, { entries: [{ applicationId: p.applicationId, attended: false }] }), 'Attendance saved')}>Absent</button></div>
              : p.attended === null ? <span className="muted">Not marked</span> : p.attended ? 'Present' : 'Absent'}</td>
            <td>{r.status === 'open' && can && p.attended === true ? <div className="row"><button className={`btn sm ${p.result === 'passed' ? 'green' : ''}`} aria-label={`Pass ${p.studentName}`} onClick={() => run(() => api.post(`/api/v1/rounds/${r.id}/results`, { entries: [{ applicationId: p.applicationId, result: 'passed' }] }), 'Result saved')}>Pass</button>
              <button className={`btn sm ${p.result === 'failed' ? 'red' : ''}`} aria-label={`Fail ${p.studentName}`} onClick={() => run(() => api.post(`/api/v1/rounds/${r.id}/results`, { entries: [{ applicationId: p.applicationId, result: 'failed' }] }), 'Result saved')}>Fail</button></div>
              : <Badge tone={p.result === 'passed' ? 'green' : p.result === 'failed' ? 'red' : 'gray'}>{p.result === 'pending' ? 'Pending' : p.result === 'passed' ? 'Passed' : 'Not cleared'}</Badge>}</td></tr>)}</tbody></table></div>}</div>)}
    {canFinalize && <div className="card"><div className="strong mb8">Final selection</div><div className="muted small mb8">Choose who is selected from those who cleared the last round. Everyone else in this drive is marked not selected.</div>
      {finalists.map((p: any) => <label className="chk" key={p.applicationId}><input type="checkbox" checked={sel.includes(p.applicationId)} onChange={() => setSel((x) => (x.includes(p.applicationId) ? x.filter((i) => i !== p.applicationId) : [...x, p.applicationId]))} /> {p.studentName}</label>)}
      {finalists.length === 0 && <div className="muted small">No one cleared the last round.</div>}
      <button className="btn primary mt8" onClick={() => run(() => api.post(`/api/v1/opportunities/${id}/finalize`, { applicationIds: sel }), 'Final selection recorded')}>Confirm final selection</button></div>}
    {finalized && <div className="alert info mt8">Final selection has been recorded for this drive.</div>}
    {form && <Modal title={form.id ? 'Edit round' : 'Add round'} onClose={() => setForm(null)} footer={<><button className="btn" onClick={() => setForm(null)}>Cancel</button><button className="btn primary" disabled={!form.name.trim()} onClick={save}>Save</button></>}>
      <div className="fgrid"><Field label="Round name"><input className="input" aria-label="Round name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Type"><select className="select" aria-label="Round type" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{ROUND_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Date and time"><input className="input" type="datetime-local" aria-label="Round date and time" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} /></Field>
        <Field label="Venue or link"><input className="input" aria-label="Round venue" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} /></Field></div></Modal>}</>;
}

function OppEdit({ o, api, onClose }: { o: any; api: Api; onClose(): void }) {
  const t = useToast(); const lk = useLoad(() => api.get('/api/v1/lookups'), []); const c = o.criteria ?? {};
  const [f, setF] = useState<any>({ title: o.title, jd: o.jd ?? '', location: o.location ?? '', compensationLabel: o.compensationLabel ?? '', openings: o.openings ?? '', deadline: o.deadline?.slice(0, 10) ?? '', employmentType: o.employmentType,
    minCgpa: c.minCgpa ?? '', class10Min: c.class10Min ?? '', class12Min: c.class12Min ?? '', maxActiveBacklogs: c.maxActiveBacklogs ?? '', maxHistoricalBacklogs: c.maxHistoricalBacklogs ?? '', graduationYear: c.graduationYear ?? '', skills: (c.requiredSkills ?? []).join(', '), additionalCriteria: c.additionalCriteria ?? '', departmentIds: c.departmentIds ?? [], courseIds: c.courseIds ?? [] });
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const num = (v: any) => (v === '' || v === null ? null : Number(v));
  const save = async () => { try { await api.patch(`/api/v1/opportunities/${o.id}`, { version: o.version, title: f.title, jd: f.jd, location: f.location, compensationLabel: f.compensationLabel, openings: num(f.openings), deadline: f.deadline || null, employmentType: f.employmentType,
    minCgpa: num(f.minCgpa), class10Min: num(f.class10Min), class12Min: num(f.class12Min), maxActiveBacklogs: num(f.maxActiveBacklogs), maxHistoricalBacklogs: num(f.maxHistoricalBacklogs), graduationYear: num(f.graduationYear), requiredSkills: f.skills.split(',').map((s: string) => s.trim()).filter(Boolean), additionalCriteria: f.additionalCriteria, departmentIds: f.departmentIds, courseIds: f.courseIds }); t.ok('Opportunity saved'); onClose(); } catch (e) { t.fail(e); } };
  const toggle = (k: string, id: string) => set(k, f[k].includes(id) ? f[k].filter((x: string) => x !== id) : [...f[k], id]);
  const input = (k: string, label: string, type = 'text') => <Field label={label}><input className="input" aria-label={label} type={type} value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>;
  return <Modal title="Edit opportunity" wide onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
    <div className="fgrid">{input('title', 'Title')}<Field label="Employment type"><select className="select" aria-label="Employment type" value={f.employmentType} onChange={(e) => set('employmentType', e.target.value)}>{Object.entries(EMP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Job description" full><textarea className="textarea" aria-label="Job description" value={f.jd} onChange={(e) => set('jd', e.target.value)} /></Field>
      {input('location', 'Location')}{input('compensationLabel', 'Compensation')}{input('openings', 'Openings', 'number')}{input('deadline', 'Deadline', 'date')}
      {input('minCgpa', 'Minimum CGPA', 'number')}{input('class10Min', 'Class 10 minimum %', 'number')}{input('class12Min', 'Class 12 minimum %', 'number')}{input('graduationYear', 'Graduation year', 'number')}
      {input('maxActiveBacklogs', 'Maximum active backlogs', 'number')}{input('maxHistoricalBacklogs', 'Maximum historical backlogs', 'number')}
      <Field label="Required skills" hint="Comma separated. Informational: they never block an application." full><input className="input" aria-label="Required skills" value={f.skills} onChange={(e) => set('skills', e.target.value)} /></Field>
      <Field label="Additional criteria (informational)" full><textarea className="textarea" aria-label="Additional criteria" value={f.additionalCriteria} onChange={(e) => set('additionalCriteria', e.target.value)} /></Field></div>
    <Field label="Eligible departments">{lk.data?.departments.filter((d: any) => d.active).map((d: any) => <label className="chk" key={d.id}><input type="checkbox" checked={f.departmentIds.includes(d.id)} onChange={() => toggle('departmentIds', d.id)} />{d.name}</label>)}</Field>
    <Field label="Eligible courses" hint="Leave empty to include every course of the selected departments.">{lk.data?.departments.filter((d: any) => f.departmentIds.includes(d.id)).flatMap((d: any) => d.courses).map((k: any) => <label className="chk" key={k.id}><input type="checkbox" checked={f.courseIds.includes(k.id)} onChange={() => toggle('courseIds', k.id)} />{k.name}</label>)}</Field>
  </Modal>;
}

// ---------------------------------------------------------------- Reports, companies
function Reports({ api, me }: { api: Api; me: Me }) {
  const d = useLoad(() => api.get('/api/v1/reports/department-progress'), []); const tcomp = useLoad(() => (me.permissions.viewManagement ? api.get('/api/v1/reports/team-comparison') : Promise.resolve(null)), []);
  const cols = [['leads', 'Leads'], ['awaitingApproval', 'Awaiting approval'], ['active', 'Active'], ['confirmed', 'Confirmed'], ['converted', 'Converted'], ['inReview', 'In review'], ['published', 'Published'], ['applications', 'Applications'], ['selected', 'Selected']];
  const exportCsv = useCsvExport(api);
  return <><PageH title="Reports" sub="Department-wise progress within your visibility."><button className="btn" onClick={() => exportCsv('/api/v1/exports/reports/department-progress')}>Export CSV</button></PageH>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : <div className="tbl-wrap"><table className="tbl mx"><thead><tr><th>Department</th>{cols.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead><tbody>
      {d.data.items.map((r: any) => <tr key={r.department}><td>{r.department}</td>{cols.map(([k]) => <td key={k}>{r[k]}</td>)}</tr>)}</tbody></table></div>}
    {tcomp.data && <><h3 className="mt24 mb8">Team comparison</h3><div className="tbl-wrap"><table className="tbl mx"><thead><tr><th>Team</th><th>Leads</th><th>Approved</th><th>Converted</th><th>Published</th><th>Applications</th></tr></thead><tbody>
      {tcomp.data.items.map((r: any) => <tr key={r.team}><td>{r.team}</td><td>{r.leads}</td><td>{r.approved}</td><td>{r.converted}</td><td>{r.published}</td><td>{r.applications}</td></tr>)}</tbody></table></div></>}</>;
}
// ---------------------------------------------------------------- Students
function Students({ api, me }: { api: Api; me: Me }) {
  const t = useToast(); const exportCsv = useCsvExport(api);
  const [f, setF] = useState({ q: '', departmentId: '', graduationYear: '', status: '' }); const [open, setOpen] = useState<string | null>(null);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const depts = useLoad(() => api.get('/api/v1/admin/departments'), []);
  const d = useLoad(() => api.get(`/api/v1/admin/students${qs ? `?${qs}` : ''}`), [qs]);
  const toggle = async (s: any) => { try { await api.post(`/api/v1/admin/students/${s.id}/status`, { status: s.status === 'active' ? 'inactive' : 'active' }); t.ok(s.status === 'active' ? 'Student deactivated' : 'Student activated'); d.reload(); } catch (e) { t.fail(e); } };
  const years = [...new Set<number>((d.data?.items ?? []).map((s: any) => s.graduationYear))].sort();
  return <><PageH title="Students" sub="Records come from the university. Academic data is read-only here; the Super Admin can deactivate or reactivate a student account."><button className="btn" onClick={() => exportCsv(`/api/v1/exports/students${qs ? `?${qs}` : ''}`)}>Export CSV</button></PageH>
    <div className="row mb12"><input className="input" style={{ maxWidth: 280 }} placeholder="Search name, ID or email" aria-label="Search students" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      <select className="select" style={{ maxWidth: 200 }} aria-label="Department" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })}><option value="">All departments</option>{(depts.data?.items ?? []).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <select className="select" style={{ maxWidth: 160 }} aria-label="Graduation year" value={f.graduationYear} onChange={(e) => setF({ ...f, graduationYear: e.target.value })}><option value="">All years</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      <select className="select" style={{ maxWidth: 160 }} aria-label="Account status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
      {(f.q || f.departmentId || f.graduationYear || f.status) && <button className="btn" onClick={() => setF({ q: '', departmentId: '', graduationYear: '', status: '' })}>Clear filters</button>}</div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.length === 0 ? <Empty title="No students match">Change or clear the filters.</Empty> :
      <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Department</th><th>Graduation</th><th>CGPA</th><th>Backlogs</th><th>Applications</th><th>Status</th><th /></tr></thead><tbody>
        {d.data.items.map((s: any) => <tr key={s.id}><td><div className="strong">{s.fullName}</div><div className="xs muted">{s.universityId} · {s.email}</div></td><td>{s.department}</td><td>{s.graduationYear}</td><td>{s.cgpa}</td><td>{s.activeBacklogs}</td><td>{s.applications}{s.selected > 0 && <> <Badge tone="green">{s.selected} selected</Badge></>}</td>
          <td><Badge tone={s.status === 'active' ? 'green' : 'gray'}>{s.status === 'active' ? 'Active' : 'Inactive'}</Badge></td>
          <td style={{ textAlign: 'right' }}><div className="row"><button className="btn sm" aria-label={`View ${s.fullName}`} onClick={() => setOpen(s.id)}>View</button>{me.permissions.manageUsers && <button className="btn sm" aria-label={`${s.status === 'active' ? 'Deactivate' : 'Activate'} ${s.fullName}`} onClick={() => toggle(s)}>{s.status === 'active' ? 'Deactivate' : 'Activate'}</button>}</div></td></tr>)}</tbody></table></div>}
    {open && <StudentDetail id={open} api={api} onClose={() => setOpen(null)} />}</>;
}
function StudentDetail({ id, api, onClose }: { id: string; api: Api; onClose(): void }) {
  const d = useLoad(() => api.get(`/api/v1/admin/students/${id}`), [id]); const s = d.data;
  return <Modal title={s ? s.fullName : 'Student'} onClose={onClose} wide footer={<button className="btn" onClick={onClose}>Close</button>}>
    {d.error ? <ErrorBox error={d.error} /> : !s ? <Loading /> : <>
      <div className="muted small mb12">{s.universityId} · {s.email}{s.phone ? ` · ${s.phone}` : ''}</div>
      <div className="grid c3 mb12"><Tile v={s.cgpa} l="CGPA" /><Tile v={s.activeBacklogs} l="Active backlogs" s={`${s.historicalBacklogs} cleared`} /><Tile v={`${s.class10Pct}% / ${s.class12Pct}%`} l="Class 10 / 12" /></div>
      <p className="small"><span className="strong">{s.department}</span> · {s.course} · graduating {s.graduationYear}</p>
      <h4 className="mt16 mb8">Skills</h4>{s.skills.length ? <div className="row">{s.skills.map((k: string) => <Badge key={k}>{k}</Badge>)}</div> : <div className="muted small">None added.</div>}
      <h4 className="mt16 mb8">Documents</h4>{s.documents.length ? <ul className="small">{s.documents.map((x: any) => <li key={x.docType}>{x.docType}: {x.fileName} <span className="muted">({fmtDateTime(x.uploadedAt)})</span></li>)}</ul> : <div className="muted small">No documents uploaded.</div>}
      <h4 className="mt16 mb8">Applications</h4>{s.applications.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Opportunity</th><th>Company</th><th>Stage</th><th>Applied</th></tr></thead><tbody>
        {s.applications.map((a: any) => <tr key={a.id}><td>{a.title}</td><td>{a.company}</td><td>{a.outcome === 'rejected' ? <Badge tone="red">Not selected</Badge> : a.currentStage === 5 ? <Badge tone="green">Selected</Badge> : <Badge tone="blue">{STAGES[a.currentStage]}</Badge>}</td><td className="small">{fmtDateTime(a.appliedAt)}</td></tr>)}</tbody></table></div> : <div className="muted small">No applications yet.</div>}</>}
  </Modal>;
}

function Companies({ api }: { api: Api }) {
  const d = useLoad(() => api.get('/api/v1/admin/companies'), []);
  return <><PageH title="Company master" sub="One record per company. Engagements are independent per department and stay private." />
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Company</th><th>Industry</th><th>Headquarters</th><th>Visibility</th><th>Engagements</th></tr></thead><tbody>
      {d.data.items.map((c: any) => <tr key={c.id}><td>{c.name}</td><td>{INDUSTRY_LABEL[c.industry] ?? ''}</td><td>{c.hqCity}</td><td><Badge tone={c.visibility === 'published' ? 'green' : 'gray'}>{c.visibility === 'published' ? 'Published' : 'Unpublished'}</Badge></td><td>{c.engagements}</td></tr>)}</tbody></table></div>}</>;
}

// ---------------------------------------------------------------- Notifications
const NOTE_TARGET: Record<string, string> = { engagement: 'leads', opportunity: 'opportunities' };
function Notifications({ api, go }: { api: Api; go(p: string): void }) {
  const t = useToast(); const [tick, setTick] = useState(0); const d = useLoad(() => api.get('/api/v1/notifications'), [tick]);
  const mark = async (id?: string) => { try { await api.post(id ? `/api/v1/notifications/${id}/read` : '/api/v1/notifications/read-all', {}); setTick((n) => n + 1); } catch (e) { t.fail(e); } };
  const unread = d.data ? d.data.items.filter((n: any) => !n.readAt).length : 0;
  return <><PageH title="Notifications" sub="Everything sent to you about leads, conversions and opportunities. Slack direct messages carry the same notices.">{unread > 0 && <button className="btn" onClick={() => mark()}>Mark all as read</button>}</PageH>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.length === 0 ? <Empty title="No notifications yet" /> : <div className="tbl-wrap"><table className="tbl"><thead><tr><th>When</th><th>Notice</th><th /></tr></thead><tbody>
      {d.data.items.map((n: any) => <tr key={n.id} style={n.readAt ? undefined : { fontWeight: 600 }}><td className="small">{fmtDateTime(n.createdAt)}</td><td>{n.body}</td>
        <td style={{ textAlign: 'right' }}><div className="row">{NOTE_TARGET[n.linkType] && <button className="btn sm" onClick={() => go(NOTE_TARGET[n.linkType])}>Open {NOTE_TARGET[n.linkType]}</button>}{!n.readAt && <button className="btn sm" onClick={() => mark(n.id)}>Mark as read</button>}</div></td></tr>)}</tbody></table></div>}</>;
}

// ---------------------------------------------------------------- Users, teams
function Users({ api }: { api: Api }) {
  const t = useToast(); const [q, setQ] = useState(''); const d = useLoad(() => api.get(`/api/v1/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]); const teams = useLoad(() => api.get('/api/v1/admin/teams'), []);
  const [edit, setEdit] = useState<any | null>(null); const [xfer, setXfer] = useState<any | null>(null);
  const toggle = async (u: any) => { try { await api.post(`/api/v1/admin/users/${u.id}/${u.status === 'active' ? 'deactivate' : 'activate'}`); t.ok(u.status === 'active' ? 'User deactivated' : 'User activated'); d.reload(); } catch (e) { t.fail(e); } };
  return <><PageH title="Users" sub="Hierarchy and roles. Permissions are managed separately."><button className="btn primary" onClick={() => setEdit({})}>Add user</button></PageH>
    <div className="row mb12"><input className="input" style={{ maxWidth: 320 }} placeholder="Search name or email" aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Name</th><th>Role</th><th>Team</th><th>Open leads</th><th>Slack</th><th>Status</th><th /></tr></thead><tbody>
      {d.data.items.map((u: any) => <tr key={u.id}><td><div className="row"><Avatar name={u.fullName} /><div><div className="strong">{u.fullName}</div><div className="xs muted">{u.email}</div></div></div></td><td>{ROLE_LABEL[u.role]}</td><td>{u.team ?? ''}</td><td>{u.openEngagements}</td>
        <td>{u.slackLinked ? <Badge tone="green">Linked</Badge> : <Badge>Not linked</Badge>}</td><td><Badge tone={u.status === 'active' ? 'green' : 'gray'}>{u.status === 'active' ? 'Active' : 'Inactive'}</Badge></td>
        <td className="row end"><button className="btn sm" onClick={() => setEdit(u)}>Edit</button>{u.role === 'coordinator' && u.openEngagements > 0 && <button className="btn sm" onClick={() => setXfer(u)}>Transfer leads</button>}<button className="btn sm" onClick={() => toggle(u)}>{u.status === 'active' ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table></div>}
    {edit && <UserEdit u={edit} teams={teams.data?.items ?? []} api={api} onClose={() => { setEdit(null); d.reload(); }} />}
    {xfer && <Transfer from={xfer} users={d.data?.items ?? []} api={api} onClose={() => { setXfer(null); d.reload(); }} />}</>;
}
function UserEdit({ u, teams, api, onClose }: { u: any; teams: any[]; api: Api; onClose(): void }) {
  const t = useToast(); const [f, setF] = useState({ fullName: u.fullName ?? '', email: u.email ?? '', role: u.role ?? 'coordinator', teamId: u.teamId ?? '', title: u.title ?? '' });
  const save = async () => { try { const body = { ...f, teamId: ['manager', 'superadmin'].includes(f.role) ? null : f.teamId || null }; if (u.id) await api.patch(`/api/v1/admin/users/${u.id}`, body); else await api.post('/api/v1/admin/users', body); t.ok('User saved'); onClose(); } catch (e) { t.fail(e); } };
  return <Modal title={u.id ? 'Edit user' : 'Add user'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
    <Field label="Full name"><input className="input" aria-label="Full name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
    <Field label="Email"><input className="input" aria-label="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
    <Field label="Role"><select className="select" aria-label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    {['coordinator', 'teamlead'].includes(f.role) && <Field label="Team"><select className="select" aria-label="Team" value={f.teamId} onChange={(e) => setF({ ...f, teamId: e.target.value })}><option value="">Unassigned</option>{teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
    <Field label="Title"><input className="input" aria-label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field></Modal>;
}
function Transfer({ from, users, api, onClose }: { from: any; users: any[]; api: Api; onClose(): void }) {
  const t = useToast(); const targets = users.filter((x) => x.role === 'coordinator' && x.status === 'active' && x.id !== from.id); const [to, setTo] = useState(targets[0]?.id ?? '');
  return <Modal title={`Transfer leads from ${from.fullName}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={async () => { try { const r = await api.post(`/api/v1/admin/users/${from.id}/transfer-engagements`, { toUserId: to }); t.ok(`${r.transferred} lead(s) transferred`); onClose(); } catch (e) { t.fail(e); } }}>Transfer</button></>}>
    <p>Open leads move to the new owner. Leads follow the new owner's team, so Team Lead visibility changes with them.</p>
    <Field label="New owner"><select className="select" aria-label="New owner" value={to} onChange={(e) => setTo(e.target.value)}>{targets.map((x) => <option key={x.id} value={x.id}>{x.fullName} ({x.team ?? 'no team'})</option>)}</select></Field></Modal>;
}
/** Read-only picture of who reports to whom: Super Admin, Placement Manager, then each Team Lead with their coordinators. */
function Hierarchy({ teams, users }: { teams: any[]; users: any[] }) {
  const active = (role: string) => users.filter((u) => u.role === role && u.status === 'active').map((u) => u.fullName).join(', ') || 'Not assigned';
  return <div className="card mb12"><div className="card-h"><h3>Reporting hierarchy</h3></div><div className="tree" role="group" aria-label="Reporting hierarchy">
    <div className="tn sa">{active('superadmin')}<small>Super Admin</small></div><div className="tline" /><div className="tn mg">{active('manager')}<small>Placement Manager</small></div><div className="tline" />
    <div className="tbranch">{teams.map((t) => <div className="tcol" key={t.id}><div className="tline" /><div className="tn tl">{t.leadUserId ? (users.find((u) => u.id === t.leadUserId)?.fullName ?? 'Team Lead') : 'No Team Lead'}<small>{t.name}</small></div>
      {t.coordinators.filter((c: any) => c.status !== 'inactive').map((c: any) => <div className="tn" key={c.id}>{c.fullName}<small>Coordinator</small></div>)}
      {t.coordinators.filter((c: any) => c.status !== 'inactive').length === 0 && <div className="small muted">No coordinators in this team</div>}</div>)}</div></div></div>;
}
/** Coordinators who belong to no team cannot submit leads for approval, so they are listed with a way to place them. */
function Unassigned({ users, teams, run, api }: { users: any[]; teams: any[]; run(fn: () => Promise<unknown>, m: string): void; api: Api }) {
  const list = users.filter((u) => u.role === 'coordinator' && u.status === 'active' && !u.teamId);
  return <div className="card mb12"><div className="card-h"><h3>Unassigned coordinators</h3><Badge tone={list.length ? 'amber' : 'green'}>{list.length}</Badge></div>
    {list.length === 0 ? <div className="muted small">Every active coordinator belongs to a team.</div> : <>
      <div className="hint mb8">These coordinators are not in a team, so their leads have no Team Lead to approve them. Choose a team for each.</div>
      {list.map((u) => <div className="row between mb8" key={u.id}><span>{u.fullName}</span>
        <select className="select" style={{ maxWidth: 240 }} aria-label={`Assign ${u.fullName} to a team`} value="" onChange={(e) => e.target.value && run(() => api.post(`/api/v1/admin/teams/${e.target.value}/coordinators`, { userId: u.id }), 'Coordinator assigned')}><option value="">Select a team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>)}</>}</div>;
}
function Teams({ api }: { api: Api }) {
  const t = useToast(); const d = useLoad(() => api.get('/api/v1/admin/teams'), []); const users = useLoad(() => api.get('/api/v1/admin/users'), []); const [name, setName] = useState('');
  const run = async (fn: () => Promise<unknown>, m: string) => { try { await fn(); t.ok(m); d.reload(); users.reload(); } catch (e) { t.fail(e); } };
  return <><PageH title="Teams and hierarchy" sub="Each team has one Team Lead and its coordinators. Moving a coordinator moves their leads." />
    <div className="row mb12"><input className="input" style={{ maxWidth: 260 }} placeholder="New team name" aria-label="New team name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn primary" disabled={!name.trim()} onClick={() => run(() => api.post('/api/v1/admin/teams', { name }).then(() => setName('')), 'Team created')}>Create team</button></div>
    {d.data && users.data && <Hierarchy teams={d.data.items} users={users.data.items} />}
    {users.data && <Unassigned users={users.data.items} teams={d.data?.items ?? []} run={run} api={api} />}
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : <div className="grid c2">{d.data.items.map((tm: any) => <div className="card" key={tm.id}><div className="card-h"><h3>{tm.name}</h3><Badge>{tm.leads} leads</Badge></div>
      <div className="small muted mb8">{tm.note}</div>
      <Field label="Team Lead"><select className="select" aria-label={`Team Lead for ${tm.name}`} value={tm.leadUserId ?? ''} onChange={(e) => run(() => api.put(`/api/v1/admin/teams/${tm.id}/lead`, { userId: e.target.value }), 'Team Lead updated')}>
        <option value="" disabled>Select a Team Lead</option>{(users.data?.items ?? []).filter((u: any) => u.role === 'teamlead' && u.status === 'active').map((u: any) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></Field>
      <div className="lbl mb8">Coordinators</div>{tm.coordinators.map((c: any) => <div className="row between small" key={c.id}><span>{c.fullName}{c.status === 'inactive' ? ' (inactive)' : ''}</span></div>)}
      <Field label="Move a coordinator here"><select className="select" aria-label={`Move a coordinator to ${tm.name}`} value="" onChange={(e) => e.target.value && run(() => api.post(`/api/v1/admin/teams/${tm.id}/coordinators`, { userId: e.target.value }), 'Coordinator moved')}>
        <option value="">Select a coordinator</option>{(users.data?.items ?? []).filter((u: any) => u.role === 'coordinator' && u.status === 'active' && u.teamId !== tm.id).map((u: any) => <option key={u.id} value={u.id}>{u.fullName} ({u.team ?? 'no team'})</option>)}</select></Field></div>)}</div>}</>;
}

// ---------------------------------------------------------------- Departments, permissions, settings, audit
function Departments({ api }: { api: Api }) {
  const t = useToast(); const d = useLoad(() => api.get('/api/v1/admin/departments'), []); const [f, setF] = useState({ code: '', name: '', courses: '' });
  const run = async (fn: () => Promise<unknown>, m: string) => { try { await fn(); t.ok(m); d.reload(); } catch (e) { t.fail(e); } };
  return <><PageH title="Departments and courses" sub="Deactivating a department keeps its existing leads and stops new ones." />
    <div className="card mb12"><div className="card-h"><h3>Add a department</h3></div><div className="fgrid"><Field label="Code"><input className="input" aria-label="Department code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field><Field label="Name"><input className="input" aria-label="Department name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Courses (one per line)" full><textarea className="textarea" aria-label="Courses" value={f.courses} onChange={(e) => setF({ ...f, courses: e.target.value })} /></Field></div>
      <button className="btn primary" disabled={!f.code.trim() || !f.name.trim()} onClick={() => run(() => api.post('/api/v1/admin/departments', { code: f.code, name: f.name, courses: f.courses.split('\n').map((s) => s.trim()).filter(Boolean) }).then(() => setF({ code: '', name: '', courses: '' })), 'Department added')}>Add department</button></div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.map((x: any) => <div className="card mb12" key={x.id}><div className="card-h"><h3>{x.name} <span className="muted small">({x.code})</span></h3>
      <button className="btn sm" onClick={() => run(() => api.patch(`/api/v1/admin/departments/${x.id}`, { active: !x.active }), x.active ? 'Department deactivated' : 'Department activated')}>{x.active ? 'Deactivate' : 'Activate'}</button></div>
      <div className="row wrap">{x.courses.map((c: any) => <span className="chip" key={c.id}>{c.name}</span>)}</div></div>)}</>;
}
function Permissions({ api, me }: { api: Api; me: Me }) {
  const t = useToast(); const d = useLoad(() => api.get('/api/v1/admin/permissions'), []); const roles = ['superadmin', 'manager', 'teamlead', 'coordinator'];
  const set = async (role: string, key: string, allowed: boolean) => { try { await api.put('/api/v1/admin/permissions', { role, key, allowed }); t.ok('Permission updated'); d.reload(); } catch (e) { t.fail(e); d.reload(); } };
  return <><PageH title="Roles and permissions" sub="Capabilities can be switched per role. Who can see which leads is fixed by the hierarchy and is not configurable." />
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : <><div className="tbl-wrap"><table className="tbl mx"><thead><tr><th>Permission</th>{roles.map((r) => <th key={r}>{ROLE_LABEL[r]}</th>)}</tr></thead><tbody>
      {d.data.catalog.map((p: any) => <tr key={p.key}><td><div className="strong">{p.label}</div><div className="xs muted">{p.description}</div></td>{roles.map((r) => { const cell = d.data.matrix.find((m: any) => m.role === r && m.key === p.key); const locked = r === 'superadmin' && cell?.allowed;
        return <td key={r}>{locked ? <span className="chip lock" title="Locked">Locked on</span> : <input type="checkbox" aria-label={`${ROLE_LABEL[r]}: ${p.label}`} checked={!!cell?.allowed} disabled={!me.permissions.configSystem} onChange={(e) => set(r, p.key, e.target.checked)} />}</td>; })}</tr>)}</tbody></table></div>
      <h3 className="mt24 mb8">Fixed visibility rules</h3><div className="card flat">{d.data.visibilityRules.map((v: any) => <div className="row between small" key={v.role}><b>{ROLE_LABEL[v.role] ?? 'Student'}</b><span>{v.sees}</span></div>)}<div className="hint mt8">Locked. Change the hierarchy, not permissions, to change who sees what.</div></div></>}</>;
}
function Settings({ api }: { api: Api }) {
  const t = useToast(); const d = useLoad(() => api.get('/api/v1/admin/settings'), []); const [a, setA] = useState({ title: '', body: '' });
  const set = async (k: string, v: any) => { try { await api.put('/api/v1/admin/settings', { [k]: v }); t.ok('Setting saved'); d.reload(); } catch (e) { t.fail(e); } };
  if (d.error) return <ErrorBox error={d.error} />; if (!d.data) return <Loading />; const s = d.data;
  const tog = (k: string, label: string) => <label className="chk mb8"><input type="checkbox" checked={!!s[k]} onChange={(e) => set(k, e.target.checked)} />{label}</label>;
  return <><PageH title="Settings" />
    <div className="grid c2"><div className="card"><div className="card-h"><h3>Academic year</h3></div><Field label="Current academic year" hint="Used by the duplicate rule: one active lead per company, department and year."><input className="input" aria-label="Academic year" defaultValue={s.academic_year} onBlur={(e) => e.target.value !== s.academic_year && set('academic_year', e.target.value)} /></Field>
      <Field label="Deadline reminder (days before)"><input className="input" type="number" aria-label="Deadline reminder days" defaultValue={s.deadline_reminder_days} onBlur={(e) => set('deadline_reminder_days', Number(e.target.value))} /></Field></div>
      <div className="card"><div className="card-h"><h3>Notifications</h3></div>{tog('notify_approvals', 'Approval requests')}{tog('notify_decisions', 'Decisions on leads and opportunities')}{tog('notify_students', 'Student notifications')}</div></div>
    <div className="card mt16"><div className="card-h"><h3>Post an announcement to students</h3></div><Field label="Title"><input className="input" aria-label="Announcement title" value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} /></Field>
      <Field label="Message"><textarea className="textarea" aria-label="Announcement message" value={a.body} onChange={(e) => setA({ ...a, body: e.target.value })} /></Field>
      <button className="btn primary" disabled={!a.title.trim() || !a.body.trim()} onClick={async () => { try { await api.post('/api/v1/admin/announcements', a); t.ok('Announcement posted'); setA({ title: '', body: '' }); } catch (e) { t.fail(e); } }}>Post announcement</button></div></>;
}
function Audit({ api, me }: { api: Api; me: Me }) {
  const t = useToast(); const [q, setQ] = useState(''); const d = useLoad(() => api.get(`/api/v1/admin/audit?limit=50${q ? `&q=${encodeURIComponent(q)}` : ''}`), [q]);
  const exportCsv = async () => { try { const b = await api.download('/api/v1/admin/audit/export'); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'audit.csv'; a.click(); t.ok('Export downloaded'); } catch (e) { t.fail(e); } };
  return <><PageH title="Audit log" sub="Append-only. Every workflow action is recorded with who, what and when.">{me.permissions.manageUsers && <button className="btn" onClick={exportCsv}>Export CSV</button>}</PageH>
    <div className="row mb12"><input className="input" style={{ maxWidth: 320 }} placeholder="Search action or target" aria-label="Search audit log" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : <div className="tbl-wrap"><table className="tbl"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead><tbody>
      {d.data.items.map((a: any) => <tr key={a.id}><td className="small">{fmtDateTime(a.at)}</td><td>{a.actor ?? 'System'}</td><td className="mono">{a.action}</td><td>{a.targetLabel}</td></tr>)}</tbody></table></div>}</>;
}

import React, { useRef, useState } from 'react';
import { Avatar, Badge, Empty, ErrorBox, Field, LoginForm, Loading, Modal, SkipLink, useAuth, useLoad, useToast, fmtDate, fmtDateTime, EMP_LABEL, DOC_LABEL, STAGES, type Api } from '@gu/ui';

const DEV_ACCOUNTS = [
  ['priya.nair', 'Priya Nair (MBA)'], ['vikram.chauhan', 'Vikram Chauhan (MBA)'], ['sneha.reddy', 'Sneha Reddy (MBA)'], ['arjun.malhotra', 'Arjun Malhotra (MBA)'],
  ['rahul.sharma', 'Rahul Sharma (Technology)'], ['aditya.singh', 'Aditya Singh (Technology)'], ['meera.joshi', 'Meera Joshi (Technology)'], ['neha.gupta', 'Neha Gupta (Technology)'],
  ['pooja.yadav', 'Pooja Yadav (Technology)'], ['siddharth.rao', 'Siddharth Rao (Technology)'],
  ['ananya.verma', 'Ananya Verma (Law)'], ['ishita.bansal', 'Ishita Bansal (Law)'], ['kabir.sethi', 'Kabir Sethi (Law)'], ['rohan.kapoor', 'Rohan Kapoor (Law)'],
].map(([l, label]) => ({ email: `${l}@placement-test.example`, label }));

type Profile = { id: string; universityId: string; fullName: string; email: string; phone: string | null; department: string; course: string; graduationYear: number; cgpa: number; class10Pct: number; class12Pct: number; activeBacklogs: number; historicalBacklogs: number; careerInterest: string | null; skills: string[]; documents: any[]; completion: number };
const TABS = [['dashboard', 'Dashboard'], ['opportunities', 'Opportunities'], ['applications', 'My applications'], ['drives', 'Drives'], ['profile', 'Profile'], ['notifications', 'Notifications']] as const;

export function App() {
  const { signedIn, ready, api, signOut } = useAuth(); const [tab, setTab] = useState<string>('dashboard'); const [oppId, setOppId] = useState<string | null>(null);
  const me = useLoad<Profile | null>(() => (signedIn ? api.get('/api/v1/student/me') : Promise.resolve(null)), [signedIn]);
  if (!ready) return <Loading />;
  if (!signedIn || (me.error as any)?.status === 403) return <div className="st-login"><div className="st-hero"><div className="row"><div className="logo" style={{ background: '#fff', color: '#0B1F4B' }}>GU</div><b>Galgotias University</b></div>
    <div><h1>Placement Portal</h1><p>See the opportunities you are eligible for, apply, and follow your applications.</p></div><div className="small">Synthetic test data only</div></div>
    <div className="st-form"><LoginForm title="Student sign in" subtitle="Use your university account." accounts={DEV_ACCOUNTS} />
      {(me.error as any)?.status === 403 && <div className="alert err" role="alert">This account is not a student account.</div>}</div></div>;
  if (me.loading || !me.data) return me.error ? <ErrorBox error={me.error} /> : <Loading />;
  const p = me.data;
  return <div className="st"><SkipLink /><header className="st-top"><div className="brand"><div className="logo">GU</div>Placement Portal</div>
    <nav className="st-nav" aria-label="Main">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); setOppId(null); }}>{l}</button>)}</nav><div className="spacer" />
    <div className="row"><Avatar name={p.fullName} /><span className="small strong">{p.fullName}</span><button className="btn sm" onClick={signOut}>Sign out</button></div></header>
    <main className="st-wrap" id="main-content" tabIndex={-1}>{oppId ? <OppDetail id={oppId} api={api} profile={p} back={() => setOppId(null)} onApplied={() => { me.reload(); }} />
      : tab === 'dashboard' ? <Dashboard api={api} open={(id) => { setTab('opportunities'); setOppId(id); }} go={setTab} />
      : tab === 'opportunities' ? <Opps api={api} open={setOppId} />
      : tab === 'applications' ? <Applications api={api} />
      : tab === 'drives' ? <Drives api={api} />
      : tab === 'profile' ? <ProfilePage api={api} p={p} reload={me.reload} />
      : <Notifications api={api} />}</main></div>;
}

const Ring = ({ pct }: { pct: number }) => <div className="ring" role="img" aria-label={`${pct}% complete`} style={{ ['--p' as any]: pct }}><b>{pct}%</b></div>;

function Dashboard({ api, open, go }: { api: Api; open(id: string): void; go(t: string): void }) {
  const d = useLoad(() => api.get('/api/v1/student/dashboard'), []);
  if (d.error) return <ErrorBox error={d.error} />; if (!d.data) return <Loading />; const x = d.data;
  return <>
    <div className="page-h"><div><h2>Welcome, {x.profile.fullName.split(' ')[0]}</h2><div className="muted small">{x.profile.department}, {x.profile.course}</div></div></div>
    <div className="grid c4"><div className="tile"><div className="v">{x.counts.open}</div><div className="l">Open opportunities</div></div><div className="tile"><div className="v">{x.counts.eligible}</div><div className="l">You are eligible for</div></div>
      <div className="tile"><div className="v">{x.counts.applications}</div><div className="l">Applications</div></div><div className="tile"><div className="v">{x.counts.active}</div><div className="l">Still in process</div></div></div>
    {x.profile.completion < 100 && <div className="alert warn mt16"><div><b>Your profile is {x.profile.completion}% complete.</b> Upload your resume and the required documents to apply. <button className="lnk" onClick={() => go('profile')}>Go to profile</button></div></div>}
    <div className="grid c2 mt16"><div className="card"><div className="card-h"><h3>Opportunities for you</h3></div>
      {x.eligibleOpportunities.length === 0 ? <Empty title="Nothing new right now">New opportunities appear here once the placement team publishes them.</Empty> : x.eligibleOpportunities.map((o: any) => <div className="row between mb8" key={o.id}><div><div className="strong">{o.company}</div><div className="small muted">{o.title} · closes {fmtDate(o.deadline)}</div></div><button className="btn sm" onClick={() => open(o.id)}>View</button></div>)}</div>
      <div className="card"><div className="card-h"><h3>Upcoming drives</h3></div>{x.upcomingDrives.length === 0 ? <Empty title="No drives scheduled" /> : x.upcomingDrives.map((v: any) => <div className="mb8" key={v.code}><div className="strong">{v.company}</div><div className="small muted">{fmtDate(v.driveDate)} · {v.venue ?? v.link ?? ''}</div></div>)}</div></div>
    <div className="card mt16"><div className="card-h"><h3>Announcements</h3></div>{x.announcements.length === 0 ? <div className="muted small">No announcements.</div> : x.announcements.map((a: any) => <div key={a.id} className="mb8"><div className="strong">{a.title}</div><div className="small">{a.body}</div><div className="xs muted">{fmtDate(a.publishedAt)}</div></div>)}</div></>;
}

function Opps({ api, open }: { api: Api; open(id: string): void }) {
  const [q, setQ] = useState(''); const [filter, setFilter] = useState('all');
  const d = useLoad(() => api.get(`/api/v1/student/opportunities?filter=${filter}${q ? `&q=${encodeURIComponent(q)}` : ''}`), [q, filter]);
  return <><div className="page-h"><div><h2>Opportunities</h2><div className="muted small">Only roles published by the placement team are listed.</div></div></div>
    <div className="row mb12"><input className="input" style={{ maxWidth: 320 }} placeholder="Search company, role or location" aria-label="Search opportunities" value={q} onChange={(e) => setQ(e.target.value)} />
      <select className="select" style={{ maxWidth: 220 }} aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All opportunities</option><option value="eligible">I am eligible</option><option value="applied">Applied</option></select>{(q || filter !== 'all') && <button className="btn sm" onClick={() => { setQ(''); setFilter('all'); }}>Clear filters</button>}</div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.length === 0 ? <Empty title="No opportunities match" /> : d.data.items.map((o: any) => <div className="opp-card" key={o.id}>
      <div className="row between"><div><div className="strong" style={{ fontSize: 16 }}>{o.company}</div><div>{o.title}</div><div className="small muted">{EMP_LABEL[o.employmentType]} · {o.location} · {o.compensationLabel} · {o.openings} openings</div></div>
        <div className="right"><div className="small muted">Closes {fmtDate(o.deadline)}</div><div className="mt8">{o.applied ? <Badge tone="blue">Applied</Badge> : o.closed ? <Badge>Closed</Badge> : o.eligible ? <Badge tone="green">Eligible</Badge> : <Badge tone="amber">Not eligible</Badge>}</div></div></div>
      {!o.eligible && !o.applied && o.failing?.length > 0 && <div className="small muted mt8">Does not meet: {o.failing.join(', ')}</div>}
      <div className="mt12"><button className="btn sm" onClick={() => open(o.id)}>View details</button></div></div>)}</>;
}

function OppDetail({ id, api, profile, back, onApplied }: { id: string; api: Api; profile: Profile; back(): void; onApplied(): void }) {
  const d = useLoad(() => api.get(`/api/v1/student/opportunities/${id}`), [id]); const t = useToast(); const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState(false);
  const o = d.data; const have = new Set(profile.documents.map((x: any) => x.docType)); const missing: string[] = o ? o.requiredDocuments.filter((x: string) => !have.has(x)) : [];
  const apply = async () => { setBusy(true); try { await api.post(`/api/v1/student/opportunities/${id}/apply`, {}); t.ok('Application submitted'); setConfirm(false); d.reload(); onApplied(); } catch (e) { t.fail(e); setConfirm(false); } finally { setBusy(false); } };
  return <><button className="btn sm mb12" onClick={back}>Back to opportunities</button>
    {d.error ? <ErrorBox error={d.error} /> : !o ? <Loading /> : <div className="grid c2-1">
      <div className="card"><h2>{o.company}</h2><div className="strong">{o.title}</div><div className="small muted mb12">{EMP_LABEL[o.employmentType]} · {o.location} · {o.compensationLabel} · {o.openings} openings · closes {fmtDate(o.deadline)}</div>
        <p style={{ whiteSpace: 'pre-wrap' }}>{o.jd}</p>
        <h4 className="mt16 mb8">Required documents</h4><div className="row wrap">{o.requiredDocuments.map((x: string) => <span key={x} className={`chip ${have.has(x) ? 'ok' : ''}`}>{DOC_LABEL[x]}{have.has(x) ? ' · uploaded' : ' · missing'}</span>)}</div>
        {o.requiredSkills.length > 0 && <><h4 className="mt16 mb8">Skills the employer looks for</h4><div className="row wrap">{o.requiredSkills.map((s: string) => <span className="chip" key={s}>{s}</span>)}</div></>}
        {o.additionalCriteria && <p className="small muted mt12">{o.additionalCriteria}</p>}</div>
      <div className="card"><h3 className="mb8">Your eligibility</h3>
        {o.checks.map((c: any) => <div key={c.key} className="crit"><span className={c.informational ? 'muted' : c.pass ? 'ok' : 'no'} aria-hidden>{c.informational ? 'i' : c.pass ? '✓' : '×'}</span>
          <div><div className="strong small">{c.label}{c.informational ? ' (not blocking)' : ''}</div><div className="xs muted">You: {c.value} · Required: {c.required}</div></div></div>)}
        <div className="mt16">{o.applied ? <div className="alert ok"><div>You have applied to this opportunity.</div></div> : o.closed ? <div className="alert warn"><div>The deadline has passed.</div></div> : !o.eligible ? <div className="alert err"><div>You do not meet the required criteria.</div></div> : missing.length > 0 ? <div className="alert warn"><div>Upload {missing.map((m) => DOC_LABEL[m]).join(', ')} in your profile to apply.</div></div>
          : <button className="btn primary" style={{ width: '100%' }} onClick={() => setConfirm(true)}>Apply now</button>}</div></div></div>}
    {confirm && o && <Modal title={`Apply to ${o.company}`} onClose={() => setConfirm(false)} footer={<><button className="btn" onClick={() => setConfirm(false)}>Cancel</button><button className="btn primary" disabled={busy} onClick={apply}>Submit application</button></>}>
      <p>Your current resume and profile details will be shared with the placement team for <b>{o.title}</b>. You cannot apply twice.</p></Modal>}</>;
}

function Applications({ api }: { api: Api }) {
  const d = useLoad(() => api.get('/api/v1/student/applications'), []); const [open, setOpen] = useState<string | null>(null);
  return <><div className="page-h"><div><h2>My applications</h2></div></div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.length === 0 ? <Empty title="No applications yet">Apply to an opportunity and track it here.</Empty> : d.data.items.map((a: any) => <div className="card mb12" key={a.id}>
      <div className="row between"><div><div className="strong">{a.company}</div><div className="small muted">{a.title} · {a.code} · applied {fmtDate(a.appliedAt)}</div></div>
        <div>{a.outcome === 'rejected' ? <Badge tone="red">Not selected</Badge> : a.currentStage === 5 ? <Badge tone="green">Selected</Badge> : <Badge tone="blue">{a.stageName}</Badge>}</div></div>
      <div className="stl" role="list" aria-label="Application stages">{STAGES.map((s, i) => <div role="listitem" key={s} className={`s ${a.outcome === 'rejected' && i === a.currentStage ? 'bad' : i < a.currentStage || (i === 5 && a.currentStage === 5) ? 'done' : i === a.currentStage ? 'cur' : ''}`}>{s}</div>)}</div>
      <button className="btn sm mt12" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? 'Hide history' : 'View history'}</button>
      {open === a.id && <div className="mt8">{a.history.map((h: any, i: number) => <div className="small" key={i}>{fmtDate(h.at)} · {h.stageName}{h.outcome === 'rejected' ? ' (not selected)' : ''}</div>)}</div>}</div>)}</>;
}

function Drives({ api }: { api: Api }) {
  const d = useLoad(() => api.get('/api/v1/student/drives'), []); const rd = useLoad(() => api.get('/api/v1/student/drive-rounds'), []);
  const RES: Record<string, string> = { pending: 'Result awaited', passed: 'Cleared', failed: 'Not cleared' };
  return <><div className="page-h"><div><h2>Drives</h2><div className="muted small">Drives you applied to or are eligible for.</div></div></div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.length === 0 ? <Empty title="No drives scheduled yet" /> : d.data.items.map((v: any) => <div className="card mb12" key={v.code}>
      <div className="row between"><div><div className="strong">{v.company}</div><div className="small muted">{v.title}</div></div><div className="right"><div className="strong">{fmtDate(v.driveDate)}</div><div className="small muted">{v.mode === 'online' ? 'Online' : 'On campus'}{v.venue ? `, ${v.venue}` : ''}</div></div></div>
      {v.instructions && <p className="small mt8">{v.instructions}</p>}
      {v.schedule.length > 0 && <div className="mt8">{v.schedule.map((s: any, i: number) => <div className="small" key={i}><b>{s.time}</b> · {s.label}</div>)}</div>}
      {v.link && <div className="mt8 small">Joining link: <a href={v.link} target="_blank" rel="noopener noreferrer">{v.link}</a></div>}</div>)}
    {rd.data?.items.length > 0 && <><h3 className="mt24 mb8">Your selection rounds</h3>{rd.data.items.map((o: any) => <div className="card mb12" key={o.opportunityId}>
      <div className="strong">{o.company}</div><div className="small muted mb8">{o.title}</div>
      {o.rounds.map((r: any) => <div className="row between small mt8" key={r.seq} data-testid="student-round"><div><b>Round {r.seq}: {r.name}</b><div className="muted">{r.scheduledAt ? fmtDateTime(r.scheduledAt) : 'Time to be announced'}{r.venue ? `, ${r.venue}` : ''}</div></div>
        <div>{!r.participating ? <span className="muted">You were not in this round</span> : r.status === 'completed' || r.result !== 'pending' ? <span className="badge blue">{RES[r.result]}</span> : <span className="badge gray">Scheduled</span>}</div></div>)}</div>)}</>}</>;
}

function ProfilePage({ api, p, reload }: { api: Api; p: Profile; reload(): void }) {
  const t = useToast(); const [phone, setPhone] = useState(p.phone ?? ''); const [interest, setInterest] = useState(p.careerInterest ?? ''); const [skills, setSkills] = useState(p.skills.join(', '));
  const [docType, setDocType] = useState('resume'); const file = useRef<HTMLInputElement>(null);
  const save = async () => { try { await api.patch('/api/v1/student/me', { phone: phone || null, careerInterest: interest || null }); await api.put('/api/v1/student/me/skills', { skills: skills.split(',').map((s) => s.trim()).filter(Boolean) }); t.ok('Profile saved'); reload(); } catch (e) { t.fail(e); } };
  const upload = async () => { const f = file.current?.files?.[0]; if (!f) return t.fail(new Error('no file')); const fd = new FormData(); fd.append('docType', docType); fd.append('file', f); try { await api.upload('/api/v1/student/documents', fd); t.ok('Document uploaded'); if (file.current) file.current.value = ''; reload(); } catch (e) { t.fail(e); } };
  const view = async (id: string) => { try { const r = await api.get(`/api/v1/student/documents/${id}/url`); window.open(r.url.startsWith('http') ? r.url : `${api.base}${r.url}`, '_blank', 'noopener'); } catch (e) { t.fail(e); } };
  const remove = async (id: string) => { try { await api.del(`/api/v1/student/documents/${id}`); t.ok('Document removed'); reload(); } catch (e) { t.fail(e); } };
  const hasResume = p.documents.some((x: any) => x.docType === 'resume');
  const items: [string, number, boolean][] = [['Contact phone number', 25, !!p.phone], ['At least one skill', 25, p.skills.length > 0], ['Resume uploaded (PDF)', 35, hasResume], ['Career interest', 15, !!p.careerInterest]];
  return <><div className="page-h"><div><h2>Profile</h2></div><Ring pct={p.completion} /></div>
    <div className="card mb12"><div className="card-h"><h3>Profile completion</h3></div><div className="hint mb8">Your academic details come from the university. Complete the rest to be able to apply.</div>
      {items.map(([label, w, done]) => <div className="crit" key={label}><span className={done ? 'ok' : 'muted'} aria-hidden>{done ? '✓' : '○'}</span><div><div className="strong small">{label}</div><div className="xs muted">{done ? 'Done' : 'Still to do'} · {w}% of your profile</div></div></div>)}</div>
    <div className="grid c2"><div className="card"><div className="card-h"><h3>Academic record</h3></div><div className="hint mb8">Maintained by the university. Contact the placement office for corrections.</div>
      <dl className="kv"><dt>University ID</dt><dd>{p.universityId}</dd><dt>Department</dt><dd>{p.department}</dd><dt>Course</dt><dd>{p.course}</dd><dt>Graduation year</dt><dd>{p.graduationYear}</dd><dt>CGPA</dt><dd>{p.cgpa}</dd>
        <dt>Class 10 / 12</dt><dd>{p.class10Pct}% / {p.class12Pct}%</dd><dt>Backlogs</dt><dd>{p.activeBacklogs} active, {p.historicalBacklogs} historical</dd></dl></div>
      <div className="card"><div className="card-h"><h3>Your details</h3></div><Field label="Phone"><input className="input" aria-label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Field label="Career interest"><input className="input" aria-label="Career interest" value={interest} onChange={(e) => setInterest(e.target.value)} /></Field>
        <Field label="Skills" hint="Comma separated. Skills never block an application."><input className="input" aria-label="Skills" value={skills} onChange={(e) => setSkills(e.target.value)} /></Field><button className="btn primary" onClick={save}>Save details</button></div></div>
    <div className="card mt16"><div className="card-h"><h3>Documents</h3></div><div className="hint mb8">PDF only, up to 5 MB. Uploading a new file replaces the current one of that type.</div>
      {p.documents.length === 0 ? <div className="muted small mb8">No documents uploaded.</div> : p.documents.map((d: any) => <div className="row between mb8" key={d.id}><div><div className="strong small">{DOC_LABEL[d.docType]}</div><div className="xs muted">{d.fileName} · {Math.round(d.sizeBytes / 1024)} KB · {fmtDateTime(d.uploadedAt)}</div></div>
        <div className="row"><button className="btn sm" onClick={() => view(d.id)}>View</button><button className="btn sm danger" onClick={() => remove(d.id)}>Remove</button></div></div>)}
      <div className="row mt12"><select className="select" style={{ maxWidth: 240 }} aria-label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)}>{Object.entries(DOC_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input ref={file} type="file" accept="application/pdf,.pdf" aria-label="Choose PDF file" /><button className="btn" onClick={upload}>Upload</button></div></div></>;
}

function Notifications({ api }: { api: Api }) {
  const d = useLoad(() => api.get('/api/v1/student/notifications'), []); const t = useToast();
  const read = async (id: string) => { try { await api.post(`/api/v1/student/notifications/${id}/read`); d.reload(); } catch (e) { t.fail(e); } };
  return <><div className="page-h"><div><h2>Notifications</h2></div></div>
    {d.error ? <ErrorBox error={d.error} /> : !d.data ? <Loading /> : d.data.items.length === 0 ? <Empty title="No notifications" /> : d.data.items.map((n: any) => <div className="card mb8" key={n.id} style={{ opacity: n.readAt ? 0.7 : 1 }}>
      <div className="row between"><div><div className="small">{n.body}</div><div className="xs muted">{fmtDateTime(n.createdAt)}</div></div>{!n.readAt && <button className="btn sm" onClick={() => read(n.id)}>Mark as read</button>}</div></div>)}</>;
}

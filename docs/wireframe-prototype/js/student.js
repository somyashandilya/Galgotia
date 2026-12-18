/* Student Placement Portal */
(function (G) {
  'use strict';
  const esc = G.esc, S = () => G.ui.student, A = G.A, opts = G.opts;
  const stu = () => G.student(G.S.session.studentId);
  const days = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
  const PREFS = ['Consulting', 'Technology', 'Legal and Compliance', 'Finance', 'Analytics', 'Human Resources', 'Marketing'];
  const myApp = (s, o) => G.S.applications.find(a => a.studentId === s.id && a.oppId === o.id);
  const openOpps = () => G.S.opportunities.filter(o => o.status === 'Published');
  const profileItems = (s) => [['Academic details from the university', true, null], ['Contact phone number', !!s.phone, 'Add a phone number'], ['At least three skills', s.skills.length >= 3, 'Add skills'], ['Resume uploaded (PDF)', !!s.resume, 'Upload your resume'], ['Career interest selected', !!s.prefs, 'Choose a career interest']];
  const pct = (s) => { const it = profileItems(s); return Math.round(it.filter(x => x[1]).length / it.length * 100); };
  const upcomingDrives = (s) => G.S.drives.filter(d => { const o = G.opp(d.oppId); return o && o.status === 'Published' && (G.eligibility(s, o).eligible || myApp(s, o)); });

  G.studentHTML = function () {
    const s = S();
    if (!G.S.session.studentId || s.view === 'login') return login();
    const st = stu(); const V = { dashboard, profile, opportunities, opportunity, applications, drives };
    const nav = [['dashboard', 'Dashboard'], ['opportunities', 'Opportunities'], ['applications', 'My Applications'], ['drives', 'Placement Drives'], ['profile', 'Profile']];
    const act = s.view === 'opportunity' ? 'opportunities' : s.view;
    return `<div class="st" data-keep="st"><header class="st-top"><div class="brand"><span class="logo">GU</span>Placement Portal</div>
      <button class="btn st-burger" data-a="stBurger" aria-label="Toggle navigation" aria-expanded="${s.nav}">Menu</button>
      <nav class="st-nav ${s.nav ? 'open' : ''}" aria-label="Student navigation">${nav.map(([k, l]) => `<button class="${act === k ? 'on' : ''}" ${act === k ? 'aria-current="page"' : ''} data-a="stNav" data-view="${k}">${l}</button>`).join('')}</nav>
      <div class="row">${G.avatar(st.name)}<span class="small strong">${esc(st.name)}</span><button class="btn sm" data-a="stLogout">Sign out</button></div></header>
      <div class="st-wrap">${(V[s.view] || dashboard)(st)}</div>${s.modal ? modal(st) : ''}</div>`;
  };

  function login() {
    const l = S().login, all = G.S.students;
    return `<div class="st" data-keep="st"><div class="st-login"><section class="st-hero"><div><div class="row"><span class="logo" style="width:36px;height:36px">GU</span><b style="font-size:17px">Galgotias University</b></div>
      <h1>Placement Portal</h1><p>Check which opportunities you are eligible for, apply in a few clicks and follow every interview stage in one place.</p>
      <ul style="color:#CFDBF8;padding-left:18px;line-height:1.9"><li>Eligibility is checked against your university record</li><li>Applications and interview stages tracked live</li><li>Placement drive schedules and instructions</li></ul></div><div class="small" style="color:#9FB4E3">UI prototype with mock data. Not a live system.</div></section>
      <section class="st-form"><div class="box"><h2 style="font-size:24px;color:var(--navy)">Sign in</h2><p class="muted small">Use your university email or student ID.</p>
      <div class="field"><label for="lg-id">University email or Student ID</label><input id="lg-id" class="input" data-set="login.id" data-enter="stLogin" autocomplete="username" placeholder="GU23TEC301 or name@${G.DOMAIN}" value="${esc(l.id)}"></div>
      <div class="field"><label for="lg-pw">Password</label><input id="lg-pw" class="input" type="password" placeholder="Not checked in this prototype" data-set="login.pw" data-enter="stLogin" autocomplete="current-password"></div>
      ${l.err ? `<div class="mb12" role="alert">${G.alert('err', `<div>${esc(l.err)}</div>`)}</div>` : ''}
      <button class="btn primary" style="width:100%;padding:10px" data-a="stLogin">Sign in</button>
      <div class="row mt12 mb8"><hr style="flex:1;border:0;border-top:1px solid var(--line)"><span class="xs muted">or</span><hr style="flex:1;border:0;border-top:1px solid var(--line)"></div>
      <button class="btn" style="width:100%;padding:10px" data-a="stSso">${G.icon('shield')}Continue with University SSO</button><div class="hint mt8">SSO is a placeholder. It signs in as the demo student selected below.</div>
      <div class="card flat mt16"><div class="lbl mb8">Demo student</div><select class="select" data-set="login.pick" data-norr aria-label="Demo student">${opts(all.map(x => [x.id, x.name + ' (' + G.deptName(x.dept) + ', CGPA ' + x.cgpa.toFixed(1) + (x.backlogs ? ', ' + x.backlogs + ' backlog' : '') + ')']), l.pick || 'GU23TEC301')}</select></div></div></section></div></div>`;
  }
  A.stLogin = () => {
    const l = S().login, v = (l.id || '').trim().toLowerCase();
    if (!v) { l.err = 'Enter your university email or student ID.'; G.render(); return; }
    const s = G.S.students.find(x => x.id.toLowerCase() === v || x.email.toLowerCase() === v);
    if (!s) { l.err = 'We could not find "' + l.id.trim() + '". Check your student ID or university email. Demo IDs look like GU23TEC301.'; G.render(); return; }
    signIn(s.id);
  };
  A.stSso = () => signIn(S().login.pick || 'GU23TEC301');
  function signIn(id) { G.S.session.studentId = id; S().login = { id: '', err: '' }; G.nav(() => { S().view = 'dashboard'; S().id = null; S().modal = null; S().nav = false; }); G.toast('Signed in as ' + G.student(id).name + '.', { kind: 'ok' }); }
  A.stLogout = () => { G.S.session.studentId = null; G.nav(() => { S().view = 'login'; S().modal = null; }); };
  A.stBurger = () => { S().nav = !S().nav; G.render(); };
  A.stNav = (d) => G.nav(() => { S().view = d.view; S().id = d.id || null; S().nav = false; S().modal = null; });

  const oppCard = (o, s) => {
    const c = G.oppCompany(o), e = G.eligibility(s, o), a = myApp(s, o), closed = G.oppClosed(o);
    const badge = a ? G.badge('Applied', 'blue') : (closed ? G.badge('Closed', 'gray') : (e.eligible ? G.badge('Eligible', 'green') : G.badge('Not eligible', 'red')));
    return `<article class="opp-card"><div class="row between" style="align-items:flex-start"><div class="row">${G.coLogo(c.name)}<div><h3>${esc(o.title)}</h3><div class="small muted">${esc(c.name)}</div></div></div>${badge}</div>
      <div class="meta"><div><b>${o.criteria.depts.map(G.deptName).join(', ')}</b>Department</div><div><b>${esc(o.location)}</b>Location</div><div><b>${esc(o.ctc)}</b>Compensation</div><div><b>${G.fmtDate(o.deadline)}</b>Apply by</div></div>
      ${!e.eligible && !a ? `<div class="small" style="color:var(--red)">${e.checks.filter(x => !x.ok).map(x => esc(x.mine)).join(' &middot; ')}</div>` : ''}
      <div><button class="btn sm ${e.eligible && !a && !closed ? 'primary' : ''}" data-a="stNav" data-view="opportunity" data-id="${o.id}">View details</button></div></article>`;
  };

  function dashboard(s) {
    const opps = openOpps().filter(o => !G.oppClosed(o)), elig = opps.filter(o => G.eligibility(s, o).eligible), mine = G.S.applications.filter(a => a.studentId === s.id), dr = upcomingDrives(s).filter(d => d.date).sort((a, b) => a.date.localeCompare(b.date)), p = pct(s), items = profileItems(s);
    return `<div class="mb12"><h2>Welcome back, ${esc(s.name.split(' ')[0])}</h2><div class="muted">${esc(s.course)} &middot; ${esc(G.deptName(s.dept))} &middot; Batch ${s.gradYear} &middot; <span class="mono">${s.id}</span></div></div>
    <div class="grid g-dash"><div class="card"><div class="row gap16"><div class="ring" style="--p:${p}" role="img" aria-label="Profile ${p} percent complete"><b>${p}%</b></div><div><h3>Profile completion</h3><div class="small muted">Complete profiles apply faster.</div></div></div>
      <div class="mt12">${items.map(i => `<div class="row small" style="padding:3px 0"><span style="color:${i[1] ? 'var(--green)' : 'var(--mut)'};font-weight:700">${i[1] ? '&#10003;' : '&#9675;'}</span><span ${i[1] ? '' : 'class="strong"'}>${i[0]}</span></div>`).join('')}</div>${p < 100 ? `<button class="btn primary sm mt12" data-a="stNav" data-view="profile">Complete profile</button>` : ''}</div>
      <div class="grid c2">${G.tile('Available opportunities', opps.length)}${G.tile('Eligible for you', elig.length, 'Based on your academic record')}${G.tile('Applications submitted', mine.length, mine.filter(a => a.outcome === 'active').length + ' in progress')}${G.tile('Upcoming drives', dr.length)}</div></div>
    <div class="card mt16"><div class="card-h"><h3>Opportunities you are eligible for</h3><button class="btn sm ghost" data-a="stNav" data-view="opportunities">View all</button></div>${elig.length ? `<div class="grid c3">${elig.slice(0, 3).map(o => oppCard(o, s)).join('')}</div>` : G.empty('No eligible opportunities right now', 'New opportunities appear after the placement team publishes them. Check the full list to see why you may not qualify.', `<button class="btn" data-a="stNav" data-view="opportunities">Browse all opportunities</button>`)}</div>
    <div class="grid c2 mt16"><div class="card"><div class="card-h"><h3>My applications</h3><button class="btn sm ghost" data-a="stNav" data-view="applications">View all</button></div>${mine.length ? mine.slice(0, 3).map(a => { const o = G.opp(a.oppId); return `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><b class="small">${esc(o.title)}</b><div class="xs muted">${esc(G.oppCompany(o).name)} &middot; applied ${G.fmtDate(a.date)}</div></div>${G.appBadge(a)}</div>`; }).join('') : G.empty('No applications yet', 'Apply to an opportunity you are eligible for.')}</div>
      <div class="card"><div class="card-h"><h3>Upcoming placement drives</h3><button class="btn sm ghost" data-a="stNav" data-view="drives">View all</button></div>${dr.length ? dr.slice(0, 3).map(d => { const o = G.opp(d.oppId); return `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><b class="small">${esc(G.oppCompany(o).name)} drive</b><div class="xs muted">${esc(d.mode === 'Online' ? 'Online' : d.venue)}</div></div><b class="small">${G.fmtDate(d.date)}</b></div>`; }).join('') : G.empty('No drives scheduled', 'Drives for opportunities you are eligible for show up here.')}</div></div>
    <div class="card mt16"><div class="card-h"><h3>Important announcements</h3></div>${G.S.announcements.map(a => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row between"><b class="small">${esc(a.title)}</b><span class="xs muted">${G.fmtDate(a.at)}</span></div><div class="small muted">${esc(a.text)}</div></div>`).join('')}</div>`;
  }

  function profile(s) {
    const skillDraft = S().skillDraft || '';
    return `<h2 class="mb12">Profile</h2><div class="grid c2" style="align-items:start"><div class="card"><div class="card-h"><h3>University record</h3>${G.badge('Read only', 'gray')}</div>
      <dl class="kv" style="grid-template-columns:140px 1fr"><dt>Student ID</dt><dd class="mono">${s.id}</dd><dt>Name</dt><dd>${esc(s.name)}</dd><dt>University email</dt><dd>${esc(s.email)}</dd><dt>Department</dt><dd>${esc(G.deptName(s.dept))}</dd><dt>Course</dt><dd>${esc(s.course)}</dd><dt>Graduation year</dt><dd>${s.gradYear}</dd><dt>CGPA</dt><dd><b>${s.cgpa.toFixed(1)}</b></dd><dt>Class 10</dt><dd>${s.class10}%</dd><dt>Class 12</dt><dd>${s.class12}%</dd><dt>Active backlogs</dt><dd><b>${s.backlogs}</b></dd><dt>Historical backlogs</dt><dd><b>${s.histBacklogs || 0}</b></dd></dl>
      <div class="hint mt12">These details come from the university record and drive your eligibility. To correct them, contact the placement cell.</div></div>
      <div class="card"><div class="card-h"><h3>Your details</h3><span class="small muted">${pct(s)}% complete</span></div>
      <div class="field"><label for="ph">Phone number</label><input id="ph" class="input" data-onchange="stPhone" value="${esc(s.phone)}" placeholder="+91 90000 00000"></div>
      <div class="field"><label for="pf">Career interest</label><select id="pf" class="select" data-onchange="stPref">${opts(PREFS, s.prefs, 'Select')}</select></div>
      <div class="field"><label>Skills</label><div class="row wrap">${s.skills.map(k => `<span class="chip">${esc(k)} <button class="lnk" style="color:var(--red)" data-a="stRmSkill" data-v="${esc(k)}" aria-label="Remove ${esc(k)}">&times;</button></span>`).join('') || '<span class="small muted">No skills added yet</span>'}</div><div class="row mt8"><input class="input" data-set="skillDraft" data-enter="stAddSkill" placeholder="Add a skill" aria-label="Add a skill" value="${esc(skillDraft)}"><button class="btn" data-a="stAddSkill">Add</button></div></div>
      <div class="field"><label>Resume</label>${s.resume ? `<div class="row between card flat" style="padding:10px">${G.icon('file')}<span class="grow small strong">${esc(s.resume)}</span>${G.badge('Uploaded', 'green')}</div>` : G.alert('warn', '<div>No resume uploaded. You cannot apply until you add a PDF resume.</div>')}<label class="btn mt8" style="width:fit-content">${G.icon('upload')}${s.resume ? 'Replace resume' : 'Upload resume (PDF)'}<input type="file" accept=".pdf,application/pdf" class="sr" data-file="stResume"></label><div class="hint">Prototype: the file name is saved, the file itself is not uploaded.</div></div></div></div>`;
  }
  A.stPhone = (d) => { stu().phone = d.value.trim(); G.save(); G.toast('Phone number saved.', { kind: 'ok' }); };
  A.stPref = (d) => { stu().prefs = d.value; G.render(); };
  A.stAddSkill = () => { const v = (S().skillDraft || '').trim(); if (!v) { G.toast('Type a skill first.', { kind: 'err' }); return; } const s = stu(); if (!s.skills.some(k => k.toLowerCase() === v.toLowerCase())) s.skills.push(v); S().skillDraft = ''; G.render(); };
  A.stRmSkill = (d) => { const s = stu(); s.skills = s.skills.filter(k => k !== d.v); G.render(); };
  A.stResume = (d) => { if (!d.name) return; if (!/\.pdf$/i.test(d.name)) { G.toast('Please upload a PDF file.', { kind: 'err' }); return; } stu().resume = d.name; G.toast('Resume uploaded: ' + d.name, { kind: 'ok' }); G.render(); };

  function opportunities(s) {
    const f = S().f, q = f.q.trim().toLowerCase();
    let list = openOpps().filter(o => (!q || (o.title + G.oppCompany(o).name).toLowerCase().includes(q)) && (!f.dept || o.criteria.depts.includes(f.dept)));
    list = list.filter(o => f.filter === 'all' || (f.filter === 'eligible' && G.eligibility(s, o).eligible && !myApp(s, o) && !G.oppClosed(o)) || (f.filter === 'ineligible' && !G.eligibility(s, o).eligible) || (f.filter === 'applied' && myApp(s, o)));
    list.sort((a, b) => a.deadline.localeCompare(b.deadline));
    return `<div class="page-h"><div><h2>Opportunities</h2><div class="muted small">Published by the placement cell. Eligibility is checked against your record.</div></div></div>
      <div class="row wrap mb12"><input class="input" style="max-width:260px" placeholder="Search role or company" aria-label="Search opportunities" data-set="f.q" data-rr value="${esc(f.q)}"><select class="select" style="max-width:170px" aria-label="Department" data-set="f.dept">${opts(G.S.departments.map(d => [d.id, d.name]), f.dept, 'All departments')}</select>
      ${[['all', 'All'], ['eligible', 'Eligible'], ['ineligible', 'Not eligible'], ['applied', 'Applied']].map(([k, l]) => `<button class="chip ${f.filter === k ? 'on' : ''}" data-a="setVal" data-path="f.filter" data-v="${k}" aria-pressed="${f.filter === k}">${l}</button>`).join('')}</div>
      ${list.length ? `<div class="grid c2">${list.map(o => oppCard(o, s)).join('')}</div>` : G.empty('No opportunities match', 'Try another filter or clear the search.', `<button class="btn" data-a="stClear">Clear filters</button>`)}`;
  }
  A.stClear = () => { S().f = { q: '', filter: 'all', dept: '' }; G.render(); };

  function opportunity(s) {
    const o = G.opp(S().id); if (!o || o.status !== 'Published') return G.empty('Opportunity not available', 'It may have been withdrawn.', `<button class="btn" data-a="stNav" data-view="opportunities">Back to opportunities</button>`);
    const c = G.oppCompany(o), e = G.eligibility(s, o), a = myApp(s, o), closed = G.oppClosed(o), left = days(G.today(), o.deadline), dr = G.S.drives.find(d => d.oppId === o.id);
    let panel;
    if (a) panel = `<div class="alert ok"><div><b>Application submitted</b><br>Applied on ${G.fmtDate(a.date)}. Current status: ${G.appStatus(a)}.</div></div><button class="btn mt12" style="width:100%" data-a="stNav" data-view="applications">Track in My Applications</button>`;
    else if (closed) panel = G.alert('warn', `<div><b>Applications closed</b><br>The deadline was ${G.fmtDate(o.deadline)}.</div>`);
    else if (!e.eligible) panel = `<div class="alert err" role="alert"><div><b>You are not eligible for this opportunity</b><br>You do not meet ${e.checks.filter(x => !x.ok).length === 1 ? 'one requirement' : e.checks.filter(x => !x.ok).length + ' requirements'}:<ul style="margin:6px 0 0;padding-left:18px">${e.checks.filter(x => !x.ok).map(x => `<li>${esc(x.label)}. ${esc(x.mine)}.</li>`).join('')}</ul></div></div><div class="small muted mt12">Eligibility is based on your university record. If a detail looks wrong, contact the placement cell.</div>`;
    else panel = `<div class="alert ok"><div><b>You are eligible</b><br>Closes in ${left} day${left === 1 ? '' : 's'}, on ${G.fmtDate(o.deadline)}.</div></div>${s.resume ? `<div class="small mt12">Resume: <b>${esc(s.resume)}</b></div><button class="btn primary mt12" style="width:100%;padding:10px" data-a="stApplyAsk" data-id="${o.id}">Apply now</button>` : `<div class="mt12">${G.alert('warn', '<div>Upload your resume before applying.</div>')}</div><button class="btn mt12" style="width:100%" data-a="stNav" data-view="profile">Go to profile</button>`}`;
    return `<button class="btn sm mb12" data-a="stNav" data-view="opportunities">${G.icon('back')}Back to opportunities</button>
    <div class="grid g-detail"><div class="col gap12"><div class="card"><div class="row" style="align-items:flex-start">${G.coLogo(c.name)}<div class="grow"><h2>${esc(o.title)}</h2><div class="muted">${esc(c.name)} &middot; ${esc(o.type)}</div></div></div>
      <div class="grid c4 mt16" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">${[['Location', o.location], ['Compensation', o.ctc], ['Openings', o.openings], ['Apply by', G.fmtDate(o.deadline)]].map(x => `<div><div class="xs muted">${x[0]}</div><b>${esc(x[1])}</b></div>`).join('')}</div></div>
      <div class="card"><h3 class="mb8">About the role</h3><p class="small" style="margin:0">${esc(o.jd)}</p>${o.criteria.skills.length ? `<h3 class="mt16 mb8">Skills the company is looking for</h3><div class="row wrap">${o.criteria.skills.map(k => `<span class="chip">${esc(k)}</span>`).join('')}</div>` : ''}${o.criteria.additional ? `<h3 class="mt16 mb8">Additional criteria</h3><p class="small" style="margin:0">${esc(o.criteria.additional)}</p>` : ''}</div>
      <div class="card"><h3 class="mb8">Eligibility criteria</h3>${e.checks.map(x => `<div class="crit"><span class="${x.info ? '' : (x.ok ? 'ok' : 'no')}" aria-hidden="true">${x.info ? 'i' : (x.ok ? '&#10003;' : '&#10005;')}</span><div><div class="small strong">${esc(x.label)}</div><div class="xs muted">${esc(x.mine)} <span class="sr">${x.info ? 'For information' : (x.ok ? 'Met' : 'Not met')}</span></div></div></div>`).join('')}</div>
      ${dr ? `<div class="card"><h3 class="mb8">Placement drive</h3><div class="small">${dr.date ? G.fmtDate(dr.date) : 'Date to be announced'} &middot; ${esc(dr.mode === 'Online' ? 'Online' : dr.venue)}</div></div>` : ''}</div>
      <div class="card sticky-apply"><h3 class="mb12">Apply</h3>${panel}</div></div>`;
  }
  A.stApplyAsk = (d) => { S().modal = { id: d.id }; G.render(); };
  function modal(s) {
    const o = G.opp(S().modal.id), c = G.oppCompany(o);
    return G.modalHTML({ title: 'Submit application', body: `<p style="margin-top:0">You are applying for <b>${esc(o.title)}</b> at <b>${esc(c.name)}</b>.</p><dl class="kv"><dt>Resume</dt><dd>${esc(s.resume)}</dd><dt>CGPA</dt><dd>${s.cgpa.toFixed(1)}</dd><dt>Class 10 / 12</dt><dd>${s.class10}% / ${s.class12}%</dd><dt>Backlogs</dt><dd>${s.backlogs} active, ${s.histBacklogs || 0} historical</dd><dt>Deadline</dt><dd>${G.fmtDate(o.deadline)}</dd></dl><div class="small muted mt12">Your profile details and resume are shared with the recruiter. You cannot withdraw after submitting in this prototype.</div>`, footer: `<button class="btn" data-a="closeModal">Cancel</button><button class="btn primary" data-a="stApply" data-id="${o.id}">Confirm and apply</button>` });
  }
  A.stApply = (d) => {
    const r = G.store.apply(G.S.session.studentId, d.id); S().modal = null;
    if (!r.ok) { G.toast(r.error, { kind: 'err' }); G.render(); return; }
    G.toast('Application submitted. The placement team has been notified.', { kind: 'ok' }); G.render();
  };

  function applications(s) {
    const mine = G.S.applications.filter(a => a.studentId === s.id).sort((a, b) => b.date.localeCompare(a.date));
    return `<div class="page-h"><div><h2>My Applications</h2><div class="muted small">Track every stage of your applications.</div></div></div>` + (mine.length ? mine.map(a => {
      const o = G.opp(a.oppId), c = G.oppCompany(o), rej = a.outcome === 'rejected';
      return `<div class="card mb12"><div class="row between wrap"><div class="row">${G.coLogo(c.name)}<div><b>${esc(o.title)}</b><div class="small muted">${esc(c.name)} &middot; ${esc(o.location)} &middot; Applied ${G.fmtDate(a.date)}</div></div></div>${G.appBadge(a)}</div>
        <div class="stl" role="list" aria-label="Interview stages">${G.STAGES.map((n, i) => { const h = a.history.find(x => x.stage === i); const cls = rej && i === a.stage ? 'bad' : (i < a.stage || (a.outcome === 'selected' && i === 5) ? 'done' : (i === a.stage ? 'cur' : '')); return `<div class="s ${cls}" role="listitem">${esc(rej && i === a.stage ? 'Not selected' : n)}${h ? `<div class="xs muted">${G.fmtDate(h.at)}</div>` : ''}</div>`; }).join('')}</div>
        ${a.outcome === 'active' ? `<div class="row mt12 wrap" style="border-top:1px dashed var(--line-2);padding-top:10px"><span class="xs muted grow">Prototype control: simulate an update from the recruiter side</span><button class="btn sm" data-a="stAdv" data-id="${a.id}">Advance stage</button><button class="btn sm danger" data-a="stRej" data-id="${a.id}">Mark not selected</button></div>` : ''}</div>`;
    }).join('') : G.empty('No applications yet', 'When you apply, each interview stage appears here.', `<button class="btn primary" data-a="stNav" data-view="opportunities">Browse opportunities</button>`));
  }
  A.stAdv = (d) => { G.store.advance(d.id); const a = G.S.applications.find(x => x.id === d.id); G.toast('Status updated to ' + G.appStatus(a) + '.', { kind: 'ok' }); G.render(); };
  A.stRej = (d) => { G.store.rejectApp(d.id); G.toast('Status updated to Not Selected.', { kind: 'ok' }); G.render(); };

  function drives(s) {
    const list = upcomingDrives(s).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    return `<div class="page-h"><div><h2>Placement Drives</h2><div class="muted small">Drives for opportunities you are eligible for or have applied to.</div></div></div>` + (list.length ? list.map(d => {
      const o = G.opp(d.oppId), c = G.oppCompany(o), a = myApp(s, o);
      return `<div class="card mb12"><div class="row between wrap"><div class="row">${G.coLogo(c.name)}<div><b>${esc(c.name)} campus drive</b><div class="small muted">${esc(o.title)}</div></div></div><div class="row">${G.badge(d.mode, d.mode === 'Online' ? 'blue' : 'navy')}${a ? G.badge('Applied', 'green') : `<button class="btn sm primary" data-a="stNav" data-view="opportunity" data-id="${o.id}">Apply</button>`}</div></div>
        <dl class="kv mt12"><dt>Date</dt><dd><b>${d.date ? G.fmtDate(d.date) : 'To be announced'}</b></dd><dt>${d.mode === 'Online' ? 'Joining link' : 'Venue'}</dt><dd>${d.mode === 'Online' ? esc(d.link) : esc(d.venue)}</dd></dl>
        ${d.schedule.length ? `<div class="lbl mt12 mb8">Interview schedule</div><div class="tbl-wrap"><table class="tbl"><tbody>${d.schedule.map(r => `<tr><td style="width:90px"><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="lbl mt12 mb8">Instructions</div><div class="small">${esc(d.instructions)}</div></div>`;
    }).join('') : G.empty('No drives for you yet', 'Drives appear once you are eligible for a published opportunity with a scheduled drive.', `<button class="btn" data-a="stNav" data-view="opportunities">Browse opportunities</button>`));
  }
})(window.GU);

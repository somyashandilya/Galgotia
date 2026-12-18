/* Core: helpers, state, access control, store mutations, rendering loop */
(function (G) {
  'use strict';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const esc = G.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  G.fmtDate = (iso) => { if (!iso) return '-'; const p = iso.slice(0, 10).split('-'); return p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; };
  G.fmtDT = (iso) => G.fmtDate(iso) + ', ' + iso.slice(11, 16);
  G.initials = (n) => n.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const COLORS = ['#1D4ED8', '#0F766E', '#6D28D9', '#9A3412', '#BE185D', '#0369A1', '#15803D', '#7E22CE'];
  G.color = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
  G.avatar = (name, cls) => `<span class="avatar ${cls || ''}" style="background:${G.color(name)}" aria-hidden="true">${esc(G.initials(name))}</span>`;
  G.coLogo = (name) => `<span class="co-logo" style="background:${G.color(name)}" aria-hidden="true">${esc(name.slice(0, 2).toUpperCase())}</span>`;
  const I = {
    lock: '<path d="M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z"/>', check: '<path d="M5 12l4 4 10-10"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>', plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>',
    bell: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4"/>', hash: '<path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16"/>', home: '<path d="M4 11l8-7 8 7v9H4z"/>',
    building: '<path d="M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3"/>', users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 3-6 6-6s6 2.5 6 6M16 5a3 3 0 010 6M18 14c2 .7 3 2.7 3 5"/>',
    file: '<path d="M7 3h8l4 4v14H7zM15 3v4h4"/>', cal: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>', brief: '<path d="M4 8h16v11H4zM9 8V5h6v3"/>',
    chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>', book: '<path d="M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h12"/>', cog: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    upload: '<path d="M12 16V5M7 10l5-5 5 5M5 19h14"/>', chev: '<path d="M9 5l7 7-7 7"/>', msg: '<path d="M4 5h16v11H9l-5 4z"/>', tree: '<path d="M12 4v5M5 20v-5h14v5M12 9v6M5 15V9h14v6"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/>'
  };
  G.icon = (n, cls) => `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;
  G.badge = (t, k) => `<span class="badge ${k || 'gray'}">${esc(t)}</span>`;
  const SB = { 'Identified': 'gray', 'Contacted': 'blue', 'In Discussion': 'blue', 'Participation Confirmed': 'green', 'On Hold': 'amber', 'Closed (Not proceeding)': 'gray', 'Converted': 'navy' };
  G.statusBadge = (s) => G.badge(s, SB[s] || 'gray');
  const AB = { 'Draft': 'gray', 'Pending Approval': 'amber', 'Returned': 'amber', 'Rejected': 'red', 'Approved': 'green' };
  G.approvalLabel = (a) => a === 'Returned' ? 'Returned for modification' : a;
  G.approvalBadge = (a) => G.badge(G.approvalLabel(a), AB[a] || 'gray');
  const OB = { 'Draft': 'gray', 'Pending Review': 'amber', 'Returned': 'amber', 'Published': 'green' };
  G.oppBadge = (s) => G.badge(s === 'Returned' ? 'Returned for changes' : s, OB[s] || 'gray');
  G.tile = (l, v, s) => `<div class="tile"><div class="l">${esc(l)}</div><div class="v">${v}</div>${s ? `<div class="s">${esc(s)}</div>` : ''}</div>`;
  G.empty = (t, s, btn) => `<div class="empty"><h4>${esc(t)}</h4><div class="small">${esc(s || '')}</div>${btn ? `<div class="mt12">${btn}</div>` : ''}</div>`;
  G.bar = (pct, g) => `<div class="bar ${g ? 'g' : ''}" role="img" aria-label="${Math.round(pct)} percent"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;
  G.alert = (k, html) => `<div class="alert ${k}">${html}</div>`;
  G.setPath = (o, path, v) => { const p = path.split('.'); let t = o; for (let i = 0; i < p.length - 1; i++) { if (t[p[i]] == null) t[p[i]] = {}; t = t[p[i]]; } t[p[p.length - 1]] = v; };
  G.getPath = (o, path) => path.split('.').reduce((t, k) => (t == null ? t : t[k]), o);

  /* State */
  const KEY = 'gu-placement-prototype-v3';
  G.load = () => { let s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; } G.S = (s && s.v === 3) ? s : G.seed(); };
  G.save = () => { try { localStorage.setItem(KEY, JSON.stringify(G.S)); } catch (e) { /* storage unavailable: state stays in memory */ } };
  G.reset = () => { G.S = G.seed(); G.save(); };
  G.nextId = (prefix, start) => { G.S.seq = (G.S.seq || start || 2000) + 1; return prefix + G.S.seq; };
  G.now = () => { const d = new Date(G.S.clock + ':00Z'); d.setUTCMinutes(d.getUTCMinutes() + 3); G.S.clock = d.toISOString().slice(0, 16); return G.S.clock; };
  G.today = () => G.S.clock.slice(0, 10);
  G.user = (id) => G.S.users.find(x => x.id === id);
  G.team = (id) => G.S.teams.find(x => x.id === id);
  G.lead = (id) => G.S.leads.find(x => x.id === id);
  G.opp = (id) => G.S.opportunities.find(x => x.id === id);
  G.student = (id) => G.S.students.find(x => x.id === id);
  G.dept = (id) => G.S.departments.find(x => x.id === id);
  G.deptName = (id) => (G.dept(id) || { name: id }).name;
  G.uname = (id) => (G.user(id) || { name: 'Unknown' }).name;
  G.teamName = (id) => (G.team(id) || { name: 'Unassigned' }).name;
  G.leadLabel = (l) => l.company + ' / ' + G.deptName(l.dept);
  G.leadTeam = (l) => (G.user(l.ownerId) || {}).teamId || null;
  G.tlOf = (teamId) => { const t = G.team(teamId); return t && t.leadId ? G.user(t.leadId) : null; };
  G.oppLead = (o) => G.lead(o.leadId);
  G.oppCompany = (o) => ({ name: o.company });
  G.oppTeam = (o) => { const l = G.oppLead(o); return l ? G.leadTeam(l) : null; };
  G.activeDepts = () => G.S.departments.filter(d => d.active);
  G.primaryContact = (l) => l.contacts[0] || null;
  G.timeline = (l) => l.activities.slice().sort((a, b) => b.at.localeCompare(a.at));

  /* Access control. Lead visibility is a fixed business rule, not a configurable permission. */
  G.me = () => G.user(G.S.session.slackUserId);
  G.can = (perm, u) => { u = u || G.me(); const p = G.S.permissions[perm]; return !!(p && p[u.role]); };
  G.isAll = (u) => u.role === 'superadmin' || u.role === 'manager';
  G.visibleLeads = (u) => {
    u = u || G.me(); const all = G.S.leads;
    if (G.isAll(u)) return all;
    if (u.role === 'teamlead') return all.filter(l => G.leadTeam(l) && G.leadTeam(l) === u.teamId);
    return all.filter(l => l.ownerId === u.id);
  };
  G.canSeeLead = (l, u) => G.visibleLeads(u).some(x => x.id === l.id);
  G.visibleOpps = (u) => {
    u = u || G.me(); if (G.isAll(u)) return G.S.opportunities;
    const ids = new Set(G.visibleLeads(u).map(l => l.id));
    return G.S.opportunities.filter(o => ids.has(o.leadId));
  };
  G.canSeeOpp = (o, u) => G.visibleOpps(u).some(x => x.id === o.id);
  G.canCreateLead = (u) => { u = u || G.me(); return G.can('createLead', u) && !!u.teamId; };
  G.canEditLead = (l, u) => { u = u || G.me(); return u.id === l.ownerId && G.can('createLead', u) && (l.approval === 'Draft' || l.approval === 'Returned'); };
  G.canWorkLead = (l, u) => { u = u || G.me(); return u.id === l.ownerId && l.approval === 'Approved' && l.conv.state !== 'converted'; };
  G.canNoteLead = (l, u) => { u = u || G.me(); return G.canSeeLead(l, u) && (u.id === l.ownerId || u.role === 'teamlead' || u.role === 'superadmin'); };
  G.canDecideLead = (l, u) => { u = u || G.me(); return l.approval === 'Pending Approval' && G.can('approveLead', u) && G.canSeeLead(l, u); };
  G.convReady = (l) => {
    const miss = [];
    if (l.approval !== 'Approved') miss.push('The lead must be approved by the Team Lead.');
    if (l.status !== 'Participation Confirmed') miss.push('The company must confirm participation. Set the status to Participation Confirmed.');
    if (!l.confirmation) miss.push('Record the company confirmation (date, contact and details).');
    if (!l.contacts.length) miss.push('Add at least one recruiter contact.');
    return miss;
  };
  G.canRequestConv = (l, u) => { u = u || G.me(); return u.id === l.ownerId && G.can('requestConversion', u) && l.approval === 'Approved' && l.conv.state === 'none' && l.status !== 'Converted'; };
  G.canConvert = (l, u) => { u = u || G.me(); return G.can('convertLead', u) && G.canSeeLead(l, u) && l.approval === 'Approved' && l.conv.state !== 'converted' && (l.conv.state === 'requested' || l.status === 'Participation Confirmed'); };
  G.canEditOpp = (o, u) => { u = u || G.me(); return G.can('convertLead', u) && G.canSeeOpp(o, u) && (o.status === 'Draft' || o.status === 'Returned'); };
  G.canReviewOpp = (o, u) => { u = u || G.me(); return o.status === 'Pending Review' && G.can('reviewOpportunity', u); };
  G.canManageApps = (o, u) => { u = u || G.me(); const l = G.oppLead(o); return !!l && o.status === 'Published' && G.canSeeOpp(o, u) && (u.id === l.ownerId || u.role === 'teamlead' || u.role === 'superadmin'); };
  G.reviewers = () => G.S.users.filter(u => u.status === 'Active' && G.can('reviewOpportunity', u));
  G.roleLabel = (u) => G.ROLES[u.role] + (u.teamId ? ', ' + G.teamName(u.teamId) : '');
  G.openLeadsOf = (uid) => G.S.leads.filter(l => l.ownerId === uid && l.approval !== 'Rejected' && l.status !== 'Converted' && l.status !== 'Closed (Not proceeding)');

  /* Duplicate detection: same company in the same department, across all teams. Different departments never clash. */
  G.normCo = (s) => String(s || '').toLowerCase().replace(/\b(pvt|private|ltd|limited|inc|llp|corp|co|company)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
  G.findDupLead = (company, dept, excludeId) => (!G.normCo(company) || !dept) ? null : G.S.leads.find(l => l.id !== excludeId && l.dept === dept && l.approval !== 'Rejected' && G.normCo(l.company) === G.normCo(company));

  /* Search honours the same visibility rules as every other screen. */
  G.search = (q, u) => {
    u = u || G.me(); const t = (q || '').trim().toLowerCase(); if (!t) return { leads: [], opps: [] };
    const lh = (l) => [l.id, l.company, G.deptName(l.dept), l.industry, l.hq, l.summary, l.status, l.approval, G.uname(l.ownerId), l.contacts.map(c => c.name + ' ' + c.email + ' ' + c.title).join(' '), l.notes.map(n => n.text).join(' '), l.activities.map(a => a.text).join(' ')].join(' ').toLowerCase();
    const oh = (o) => [o.id, o.company, o.title, G.deptName(o.dept), o.status].join(' ').toLowerCase();
    return { leads: G.visibleLeads(u).filter(l => lh(l).includes(t)), opps: G.visibleOpps(u).filter(o => oh(o).includes(t)) };
  };

  /* Eligibility: academic criteria are hard checks. Skills and additional criteria are shown but do not block. */
  G.eligibility = (stu, opp) => {
    const c = opp.criteria, checks = [], dn = c.depts.map(G.deptName).join(' / ');
    checks.push({ label: 'Department: ' + dn, ok: c.depts.includes(stu.dept), mine: 'Your department: ' + G.deptName(stu.dept) });
    if (c.courses && c.courses.length) checks.push({ label: 'Course: ' + c.courses.join(', '), ok: c.courses.includes(stu.course), mine: 'Your course: ' + stu.course });
    checks.push({ label: 'Minimum CGPA: ' + (+c.minCgpa).toFixed(1), ok: stu.cgpa >= c.minCgpa, mine: 'Your CGPA: ' + stu.cgpa.toFixed(1) });
    checks.push({ label: 'Class 10: minimum ' + c.class10 + '%', ok: stu.class10 >= c.class10, mine: 'Your Class 10: ' + stu.class10 + '%' });
    checks.push({ label: 'Class 12: minimum ' + c.class12 + '%', ok: stu.class12 >= c.class12, mine: 'Your Class 12: ' + stu.class12 + '%' });
    checks.push({ label: 'Active backlogs: maximum ' + c.maxBacklogs, ok: stu.backlogs <= c.maxBacklogs, mine: 'Your active backlogs: ' + stu.backlogs });
    checks.push({ label: 'Historical backlogs: maximum ' + c.maxHist, ok: (stu.histBacklogs || 0) <= c.maxHist, mine: 'Your historical backlogs: ' + (stu.histBacklogs || 0) });
    checks.push({ label: 'Graduation year: ' + c.gradYear, ok: stu.gradYear === c.gradYear, mine: 'Your graduation year: ' + stu.gradYear });
    if (c.skills && c.skills.length) { const have = c.skills.filter(k => stu.skills.some(s => s.toLowerCase() === k.toLowerCase())).length; checks.push({ label: 'Required skills: ' + c.skills.join(', '), ok: true, info: true, mine: 'Your profile lists ' + have + ' of ' + c.skills.length + '. Skills are not a hard filter.' }); }
    if (c.additional) checks.push({ label: 'Additional: ' + c.additional, ok: true, info: true, mine: 'Checked by the placement cell during screening.' });
    return { eligible: checks.every(x => x.ok), checks };
  };
  G.eligibleStudents = (opp) => G.S.students.filter(s => G.eligibility(s, opp).eligible);
  G.appStatus = (a) => a.outcome === 'rejected' ? 'Not Selected' : (a.stage >= 5 ? 'Selected' : G.STAGES[a.stage]);
  G.appBadge = (a) => G.badge(G.appStatus(a), a.outcome === 'rejected' ? 'red' : (a.stage >= 5 ? 'green' : (a.stage === 0 ? 'gray' : 'blue')));
  G.oppClosed = (o) => o.deadline < G.today();
  G.criteriaFromForm = (d) => {
    const courses = G.S.departments.filter(x => d.depts.includes(x.id)).reduce((a, x) => a.concat(x.courses || []), []);
    const num = (v) => (String(v).trim() === '' ? NaN : +v);
    return { depts: d.depts.slice(), courses: (d.courses || []).filter(c => courses.includes(c)), minCgpa: num(d.minCgpa) || 0, class10: num(d.class10) || 0, class12: num(d.class12) || 0, maxBacklogs: isNaN(num(d.maxBacklogs)) ? 0 : num(d.maxBacklogs), maxHist: isNaN(num(d.maxHist)) ? 0 : num(d.maxHist), gradYear: +d.gradYear || 2027, skills: String(d.skills || '').split(',').map(s => s.trim()).filter(Boolean), additional: String(d.additional || '').trim() };
  };
  G.oppMissing = (d) => {
    const m = [], blank = (v) => String(v == null ? '' : v).trim() === '';
    if (blank(d.title)) m.push('Job title'); if (blank(d.jd)) m.push('Job description'); if (blank(d.type)) m.push('Employment type'); if (blank(d.ctc)) m.push('Compensation');
    if (blank(d.openings) || +d.openings < 1) m.push('Number of openings'); if (blank(d.location)) m.push('Location'); if (blank(d.deadline)) m.push('Application deadline');
    if (!d.depts.length) m.push('Eligible departments'); if (blank(d.minCgpa)) m.push('Minimum CGPA'); if (blank(d.class10)) m.push('Class 10 percentage'); if (blank(d.class12)) m.push('Class 12 percentage');
    if (blank(d.maxBacklogs)) m.push('Maximum active backlogs'); if (blank(d.maxHist)) m.push('Maximum historical backlogs'); if (blank(d.gradYear)) m.push('Graduation year');
    if (!String(d.skills || '').split(',').some(s => s.trim())) m.push('Required skills');
    return m;
  };

  /* Audit and notifications */
  G.audit = (actor, action, target, detail) => { G.S.audit.unshift({ id: G.nextId('A'), at: G.S.clock, actor, action, target, detail: detail || '' }); };
  G.notify = (userId, text, link) => {
    if (!userId) return;
    G.S.notifications.unshift({ id: G.nextId('N'), userId, at: G.now(), text, link: link || null, read: false });
    if (G.ui.app === 'slack' && userId === G.S.session.slackUserId) G.toast(text, { slack: true, title: 'Placement Assistant' });
  };
  const sysAct = (l, by, text) => { l.activities.push({ id: G.nextId('X'), type: 'System', by, at: G.now(), text }); };

  /* Store mutations. Each returns {ok} or {error}. Rules are enforced here as well as in the screens. */
  const St = G.store = {};
  const blank = (v) => !String(v == null ? '' : v).trim();
  const emailOk = (e) => /^\S+@\S+\.\S+$/.test((e || '').trim());
  St.validateLead = (d, excludeId, strict) => {
    if (blank(d.company)) return { error: 'Company name is required.' };
    if (!d.dept) return { error: 'Select a department.' };
    const dup = G.findDupLead(d.company, d.dept, excludeId); if (dup) return { error: 'duplicate', dup };
    if (!strict) return { ok: true };
    if (!d.industry) return { error: 'Select an industry.' };
    if (blank(d.hq)) return { error: 'Enter the headquarters city.' };
    if (blank(d.summary)) return { error: 'Add a short summary of the hiring opportunity.' };
    if (blank(d.cName)) return { error: 'Add at least one recruiter contact name.' };
    if (!emailOk(d.cEmail)) return { error: 'Enter a valid recruiter email address.' };
    return { ok: true };
  };
  const applyLeadFields = (l, d) => {
    Object.assign(l, { company: d.company.trim(), industry: d.industry || '', website: (d.website || '').trim().replace(/^https?:\/\//, ''), hq: (d.hq || '').trim(), dept: d.dept, source: d.source || '', summary: (d.summary || '').trim() });
    if (!blank(d.cName) || !blank(d.cEmail)) { const c = l.contacts[0] || { id: 'C1' }; Object.assign(c, { name: (d.cName || '').trim(), title: (d.cTitle || '').trim(), email: (d.cEmail || '').trim(), phone: (d.cPhone || '').trim() }); if (!l.contacts.length) l.contacts.push(c); }
  };
  St.createLead = (d, actor, submit) => {
    if (!G.canCreateLead(actor)) return { error: 'You do not have permission to create leads, or you are not assigned to a team.' };
    const v = St.validateLead(d, null, submit); if (!v.ok) return v;
    if (submit && !G.tlOf(actor.teamId)) return { error: 'Your team has no Team Lead to approve this lead. Ask the Super Admin to assign one.' };
    const n = G.S.leads.reduce((m, x) => Math.max(m, +x.id.slice(3)), 1000) + 1;
    const l = { id: 'LD-' + n, ownerId: actor.id, createdAt: G.now(), approval: 'Draft', status: d.status || 'Identified', decision: null, contacts: [], activities: [], notes: [], outcomes: [], confirmation: null, conv: { state: 'none' } };
    applyLeadFields(l, d); G.S.leads.push(l);
    if (!blank(d.note)) l.notes.push({ id: G.nextId('N'), by: actor.id, at: G.now(), text: d.note.trim() });
    sysAct(l, actor.id, 'Lead created.'); G.audit(actor.id, 'Lead created', l.id + ' ' + G.leadLabel(l), 'Private to the owner and their reporting line');
    if (submit) St._submit(l, actor);
    return { ok: true, lead: l };
  };
  St._submit = (l, actor) => {
    l.approval = 'Pending Approval'; l.submittedAt = G.now(); l.decision = null; sysAct(l, actor.id, 'Submitted for approval to ' + G.uname(G.tlOf(G.leadTeam(l)).id) + '.');
    G.audit(actor.id, 'Lead submitted', l.id + ' ' + G.leadLabel(l), 'Sent to ' + G.teamName(G.leadTeam(l)) + ' Team Lead');
    const tl = G.tlOf(G.leadTeam(l)); if (tl) G.notify(tl.id, 'Lead approval needed: ' + G.leadLabel(l) + ', submitted by ' + actor.name + '.', ['lead', l.id]);
  };
  St.updateLead = (id, d, actor, submit) => {
    const l = G.lead(id); if (!l || !G.canEditLead(l, actor)) return { error: 'This lead cannot be edited now.' };
    const v = St.validateLead(d, id, submit); if (!v.ok) return v;
    if (submit && !G.tlOf(actor.teamId)) return { error: 'Your team has no Team Lead to approve this lead.' };
    applyLeadFields(l, d); sysAct(l, actor.id, 'Lead details updated.');
    if (submit) St._submit(l, actor);
    return { ok: true, lead: l };
  };
  St.submitLead = (id, actor) => {
    const l = G.lead(id); if (!l || !G.canEditLead(l, actor)) return { error: 'This lead cannot be submitted now.' };
    const c = l.contacts[0] || {};
    const v = St.validateLead({ company: l.company, dept: l.dept, industry: l.industry, hq: l.hq, summary: l.summary, cName: c.name, cEmail: c.email }, id, true); if (!v.ok) return v;
    if (!G.tlOf(actor.teamId)) return { error: 'Your team has no Team Lead to approve this lead.' };
    St._submit(l, actor); return { ok: true };
  };
  St.approveLead = (id, actor) => {
    const l = G.lead(id); if (!l || !G.canDecideLead(l, actor)) return { error: 'You cannot approve this lead.' };
    l.approval = 'Approved'; l.decision = { by: actor.id, at: G.now(), reason: '' }; sysAct(l, actor.id, 'Approved by ' + actor.name + '. The coordinator now manages it in their private workspace.');
    G.audit(actor.id, 'Lead approved', l.id + ' ' + G.leadLabel(l), ''); G.notify(l.ownerId, G.leadLabel(l) + ' was approved by ' + actor.name + '. You can now manage it in My Leads.', ['lead', l.id]); return { ok: true };
  };
  const decide = (kind, label, state) => (id, reason, actor) => {
    const l = G.lead(id); if (!l || !G.canDecideLead(l, actor)) return { error: 'You cannot decide on this lead.' };
    if (blank(reason)) return { error: kind === 'return' ? 'Say what the coordinator should change.' : 'Add a reason for the rejection.' };
    l.approval = state; l.decision = { by: actor.id, at: G.now(), reason: reason.trim() }; sysAct(l, actor.id, label + ' by ' + actor.name + '. Reason: ' + reason.trim());
    G.audit(actor.id, 'Lead ' + (kind === 'return' ? 'returned' : 'rejected'), l.id + ' ' + G.leadLabel(l), reason.trim());
    G.notify(l.ownerId, G.leadLabel(l) + ' was ' + (kind === 'return' ? 'returned for modification' : 'rejected') + ' by ' + actor.name + '. Reason: ' + reason.trim(), ['lead', l.id]); return { ok: true };
  };
  St.returnLead = decide('return', 'Returned for modification', 'Returned');
  St.rejectLead = decide('reject', 'Rejected', 'Rejected');
  St.setLeadStatus = (id, status, actor) => {
    const l = G.lead(id); if (!l || !G.canWorkLead(l, actor)) return { error: 'You cannot change the status of this lead.' };
    if (l.conv.state !== 'none') return { error: 'The status is locked while conversion is requested.' };
    if (status === 'Participation Confirmed') return { error: 'Record the company confirmation to set this status.' };
    if (l.status === status) return { ok: true };
    const old = l.status; l.status = status; sysAct(l, actor.id, 'Status changed from ' + old + ' to ' + status + '.'); G.audit(actor.id, 'Lead status changed', l.id + ' ' + G.leadLabel(l), old + ' to ' + status); return { ok: true };
  };
  St.recordConfirmation = (id, d, actor) => {
    const l = G.lead(id); if (!l || !G.canWorkLead(l, actor) || l.conv.state !== 'none') return { error: 'You cannot record a confirmation for this lead now.' };
    if (!d.date) return { error: 'Enter the date the company confirmed.' };
    if (!d.contactId) return { error: 'Select the recruiter who confirmed.' };
    if (blank(d.text)) return { error: 'Describe what the company confirmed.' };
    const old = l.status; l.confirmation = { date: d.date, contactId: d.contactId, mode: d.mode || 'Email', text: d.text.trim() }; l.status = 'Participation Confirmed';
    l.outcomes.push({ at: d.date, text: 'Participation confirmed. ' + d.text.trim() });
    sysAct(l, actor.id, 'Company confirmation recorded. Status changed from ' + old + ' to Participation Confirmed.'); G.audit(actor.id, 'Participation confirmed', l.id + ' ' + G.leadLabel(l), d.mode || 'Email'); return { ok: true };
  };
  St.addActivity = (id, d, actor) => {
    const l = G.lead(id); if (!l || !G.canWorkLead(l, actor)) return { error: 'You cannot log activity on this lead.' };
    if (blank(d.text)) return { error: 'Describe what happened.' };
    l.activities.push({ id: G.nextId('X'), type: d.type || 'Other', by: actor.id, at: G.now(), text: d.text.trim() }); return { ok: true };
  };
  St.addNote = (id, text, actor) => {
    const l = G.lead(id); if (!l || !G.canNoteLead(l, actor)) return { error: 'You cannot add notes to this lead.' };
    if (blank(text)) return { error: 'Write a note first.' }; l.notes.push({ id: G.nextId('N'), by: actor.id, at: G.now(), text: text.trim() }); return { ok: true };
  };
  St.addOutcome = (id, text, actor) => {
    const l = G.lead(id); if (!l || !G.canWorkLead(l, actor)) return { error: 'You cannot record an outcome on this lead.' };
    if (blank(text)) return { error: 'Describe the outcome.' }; l.outcomes.push({ at: G.today(), text: text.trim() }); return { ok: true };
  };
  St.addContact = (id, d, actor) => {
    const l = G.lead(id); if (!l || actor.id !== l.ownerId) return { error: 'Only the lead owner can add contacts.' };
    if (blank(d.name)) return { error: 'Recruiter name is required.' }; if (!emailOk(d.email)) return { error: 'Enter a valid email address.' };
    l.contacts.push({ id: 'C' + (l.contacts.length + 1), name: d.name.trim(), title: (d.title || '').trim(), email: d.email.trim(), phone: (d.phone || '').trim() }); sysAct(l, actor.id, 'Recruiter contact added: ' + d.name.trim() + '.'); return { ok: true };
  };
  St.requestConversion = (id, d, actor) => {
    const l = G.lead(id); if (!l || !G.canRequestConv(l, actor)) return { error: 'You cannot request conversion for this lead.' };
    const miss = G.convReady(l); if (miss.length) return { error: miss[0] };
    if (blank(d.roles)) return { error: 'Say which roles the company plans to hire for.' };
    if (blank(d.openings) || +d.openings < 1) return { error: 'Enter the expected number of openings.' };
    l.conv = { state: 'requested', requestedAt: G.now(), roles: d.roles.trim(), openings: String(d.openings).trim(), timeline: (d.timeline || '').trim(), note: (d.note || '').trim() };
    sysAct(l, actor.id, 'Conversion requested from ' + G.uname((G.tlOf(G.leadTeam(l)) || {}).id) + '.'); G.audit(actor.id, 'Conversion requested', l.id + ' ' + G.leadLabel(l), l.conv.roles);
    const tl = G.tlOf(G.leadTeam(l)); if (tl) G.notify(tl.id, 'Conversion requested: ' + G.leadLabel(l) + ', by ' + actor.name + '. The company has confirmed participation.', ['lead', l.id]); return { ok: true };
  };
  const oppFields = (d) => ({ title: d.title.trim(), jd: (d.jd || '').trim(), type: d.type || 'Full-time', ctc: (d.ctc || '').trim(), openings: +d.openings || 0, location: (d.location || '').trim(), deadline: d.deadline || '', criteria: G.criteriaFromForm(d) });
  St.convertLead = (id, d, actor, submit) => {
    const l = G.lead(id); if (!l || !G.canConvert(l, actor)) return { error: 'You cannot convert this lead.' };
    if (blank(d.title)) return { error: 'Enter the job title to create the opportunity.' };
    if (submit) { const m = G.oppMissing(d); if (m.length) return { error: 'Complete these before submitting for review: ' + m.join(', ') + '.' }; if (d.deadline < G.today()) return { error: 'The application deadline cannot be in the past.' }; }
    else if (d.deadline && d.deadline < G.today()) return { error: 'The application deadline cannot be in the past.' };
    const n = G.S.opportunities.reduce((m, x) => Math.max(m, +x.id.slice(4)), 100) + 1;
    const o = Object.assign({ id: 'OPP-' + n, leadId: l.id, company: l.company, dept: l.dept, status: submit ? 'Pending Review' : 'Draft', createdBy: actor.id, createdAt: G.now(), submittedAt: submit ? G.now() : null, reviewedBy: null, reviewedAt: null, reviewNote: '' }, oppFields(d));
    G.S.opportunities.push(o);
    l.conv = Object.assign({}, l.conv, { state: 'converted', convertedAt: G.now(), convertedBy: actor.id, oppId: o.id }); l.status = 'Converted';
    sysAct(l, actor.id, 'Converted to opportunity ' + o.id + ' by ' + actor.name + '.'); l.outcomes.push({ at: G.today(), text: 'Converted to opportunity ' + o.id + '.' });
    G.audit(actor.id, 'Lead converted', l.id + ' ' + G.leadLabel(l), 'Opportunity ' + o.id + (submit ? ' submitted for review' : ' saved as draft'));
    G.notify(l.ownerId, G.leadLabel(l) + ' was converted to opportunity ' + o.id + ' by ' + actor.name + '.', ['opp', o.id]);
    if (submit) St._notifyReviewers(o, actor);
    return { ok: true, opp: o };
  };
  St._notifyReviewers = (o, actor) => { G.reviewers().forEach(u => { if (u.id !== actor.id) G.notify(u.id, 'Opportunity review needed: ' + o.company + ', ' + o.title + ', submitted by ' + actor.name + '.', ['opp', o.id]); }); };
  St.saveOpp = (id, d, actor, submit) => {
    const o = G.opp(id); if (!o || !G.canEditOpp(o, actor)) return { error: 'This opportunity cannot be edited now.' };
    if (blank(d.title)) return { error: 'Enter the job title.' };
    if (submit) { const m = G.oppMissing(d); if (m.length) return { error: 'Complete these before submitting for review: ' + m.join(', ') + '.' }; if (d.deadline < G.today()) return { error: 'The application deadline cannot be in the past.' }; }
    Object.assign(o, oppFields(d));
    if (submit) { o.status = 'Pending Review'; o.submittedAt = G.now(); o.reviewNote = ''; G.audit(actor.id, 'Opportunity submitted', o.id + ' ' + o.company, 'Sent for leadership review'); St._notifyReviewers(o, actor); }
    else G.audit(actor.id, 'Opportunity saved', o.id + ' ' + o.company, 'Draft updated');
    return { ok: true, opp: o };
  };
  St.submitOpp = (id, actor) => { const o = G.opp(id); if (!o) return { error: 'Opportunity not found.' }; return St.saveOpp(id, G.oppDefaults('edit', null, o), actor, true); };
  St.reviewPublish = (id, actor) => {
    const o = G.opp(id); if (!o || !G.canReviewOpp(o, actor)) return { error: 'You cannot review this opportunity.' };
    o.status = 'Published'; o.reviewedBy = actor.id; o.reviewedAt = G.now(); o.reviewNote = '';
    if (!G.S.drives.find(d => d.oppId === o.id)) G.S.drives.push({ id: 'DRV-' + (G.S.drives.length + 1), oppId: o.id, date: '', mode: 'Onsite', venue: 'To be announced', link: '', schedule: [], instructions: 'Drive date and venue will be announced by the placement cell.' });
    const l = G.oppLead(o); if (l) l.outcomes.push({ at: G.today(), text: 'Opportunity ' + o.id + ' approved and published to the Student Portal.' });
    G.audit(actor.id, 'Opportunity published', o.id + ' ' + o.company, 'Visible to eligible students');
    if (l) G.notify(l.ownerId, o.company + ': ' + o.title + ' was approved and published by ' + actor.name + '.', ['opp', o.id]);
    if (o.createdBy !== actor.id) G.notify(o.createdBy, o.company + ': ' + o.title + ' was approved and published by ' + actor.name + '.', ['opp', o.id]);
    return { ok: true };
  };
  St.reviewReturn = (id, reason, actor) => {
    const o = G.opp(id); if (!o || !G.canReviewOpp(o, actor)) return { error: 'You cannot review this opportunity.' };
    if (blank(reason)) return { error: 'Add a short note so the Team Lead knows what to fix.' };
    o.status = 'Returned'; o.reviewedBy = actor.id; o.reviewedAt = G.now(); o.reviewNote = reason.trim();
    G.audit(actor.id, 'Opportunity returned', o.id + ' ' + o.company, reason.trim()); G.notify(o.createdBy, o.company + ': ' + o.title + ' was returned by ' + actor.name + '. Reason: ' + reason.trim(), ['opp', o.id]); return { ok: true };
  };
  St.apply = (studentId, oppId) => {
    const s = G.student(studentId), o = G.opp(oppId);
    if (o.status !== 'Published') return { error: 'This opportunity is not open.' };
    if (G.oppClosed(o)) return { error: 'The application deadline has passed.' };
    if (!G.eligibility(s, o).eligible) return { error: 'You do not meet the eligibility criteria.' };
    if (!s.resume) return { error: 'Upload your resume on your profile before applying.', needResume: true };
    if (G.S.applications.find(a => a.studentId === studentId && a.oppId === oppId)) return { error: 'You have already applied.' };
    const a = { id: G.nextId('APP-', 100), studentId, oppId, date: G.today(), stage: 0, outcome: 'active', history: [{ stage: 0, at: G.today() }] };
    G.S.applications.push(a);
    const l = G.oppLead(o), txt = s.name + ' (' + G.deptName(s.dept) + ') applied to ' + o.company + ': ' + o.title + '.';
    if (l) { G.notify(l.ownerId, txt, ['opp', o.id]); const tl = G.tlOf(G.leadTeam(l)); if (tl && tl.id !== l.ownerId) G.notify(tl.id, txt, ['opp', o.id]); }
    return { ok: true, app: a };
  };
  St.advance = (appId) => { const a = G.S.applications.find(x => x.id === appId); if (a.outcome !== 'active' || a.stage >= 5) return; a.stage++; a.history.push({ stage: a.stage, at: G.today() }); if (a.stage >= 5) a.outcome = 'selected'; };
  St.rejectApp = (appId) => { const a = G.S.applications.find(x => x.id === appId); if (a.outcome === 'active') a.outcome = 'rejected'; };

  /* Users, teams, departments (Admin Console and Slack user management) */
  St.saveUser = (d, actor) => {
    const name = (d.name || '').trim(); if (!name) return { error: 'Name is required.' };
    const email = (d.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };
    if (!email.endsWith('@' + G.DOMAIN)) return { error: 'Use a university email ending in @' + G.DOMAIN + '.' };
    if (G.S.users.find(u => u.email === email && u.id !== d.id)) return { error: 'Another user already has this email.' };
    if ((d.role === 'teamlead' || d.role === 'coordinator') && !d.teamId) return { error: 'Select a team for this role.' };
    if (d.role === 'manager' && G.S.users.find(u => u.role === 'manager' && u.id !== d.id && u.status === 'Active')) return { error: 'There is already an active Placement Manager. Change that user first.' };
    if (d.role === 'teamlead') { const t = G.team(d.teamId); if (t.leadId && t.leadId !== d.id) return { error: t.name + ' already has a Team Lead (' + G.uname(t.leadId) + '). Replace the lead from Hierarchy configuration.' }; }
    let u = d.id ? G.user(d.id) : null;
    if (u && u.role !== d.role && G.openLeadsOf(u.id).length) return { error: u.name + ' owns ' + G.openLeadsOf(u.id).length + ' open lead(s). Transfer them before changing the role.' };
    if (u && u.role === 'teamlead' && d.role !== 'teamlead') { const t = G.team(u.teamId); if (t && t.leadId === u.id) t.leadId = null; }
    const isNew = !u;
    if (isNew) { u = { id: G.nextId('u', 20), status: 'Active' }; G.S.users.push(u); }
    Object.assign(u, { name, email, role: d.role, teamId: d.role === 'superadmin' || d.role === 'manager' ? null : d.teamId, status: d.status || 'Active' });
    u.title = d.role === 'teamlead' ? 'Team Lead, ' + G.teamName(u.teamId) : G.ROLES[d.role];
    if (d.role === 'teamlead') G.team(u.teamId).leadId = u.id;
    G.audit(actor.id, isNew ? 'User added' : 'User updated', u.name, G.ROLES[u.role] + (u.teamId ? ', ' + G.teamName(u.teamId) : ''));
    if (isNew) G.notify(u.id, 'Welcome to the Placement Assistant, ' + u.name + '. Your role is ' + G.ROLES[u.role] + '.', null);
    return { ok: true, user: u };
  };
  St.setLead = (teamId, userId, actor) => {
    const t = G.team(teamId), u = G.user(userId); if (!u) return { error: 'Select a user.' };
    if (t.leadId === userId) return { error: u.name + ' already leads ' + t.name + '.' };
    if (u.role === 'coordinator' && G.openLeadsOf(u.id).length) return { error: u.name + ' owns ' + G.openLeadsOf(u.id).length + ' open lead(s). Transfer them before promoting to Team Lead.' };
    const prev = t.leadId ? G.user(t.leadId) : null;
    if (prev) { prev.teamId = null; prev.title = 'Team Lead (unassigned)'; }
    G.S.teams.forEach(x => { if (x.leadId === userId) x.leadId = null; });
    u.role = 'teamlead'; u.teamId = teamId; u.title = 'Team Lead, ' + t.name; t.leadId = userId;
    G.audit(actor.id, 'Team Lead changed', t.name, (prev ? prev.name : 'None') + ' to ' + u.name);
    G.notify(userId, 'You are now Team Lead of ' + t.name + '.', null);
    return { ok: true };
  };
  St.moveCoord = (userId, teamId, actor) => {
    const u = G.user(userId); const old = u.teamId; if (old === (teamId || null)) return { error: 'Already in that team.' };
    u.teamId = teamId || null; u.role = 'coordinator'; u.title = 'Placement Coordinator';
    G.audit(actor.id, 'Coordinator moved', u.name, G.teamName(old) + ' to ' + G.teamName(teamId));
    G.notify(userId, teamId ? 'You were moved to ' + G.teamName(teamId) + '. Your leads moved with you.' : 'You were removed from your team.', null);
    return { ok: true };
  };
  St.transferLeads = (fromId, toId, actor) => {
    const to = G.user(toId); if (!to || to.role !== 'coordinator' || to.status !== 'Active') return { error: 'Select an active coordinator to receive the leads.' };
    if (fromId === toId) return { error: 'Choose a different coordinator.' };
    const list = G.openLeadsOf(fromId); if (!list.length) return { error: 'This user has no open leads.' };
    list.forEach(l => { l.ownerId = toId; sysAct(l, actor.id, 'Ownership transferred from ' + G.uname(fromId) + ' to ' + to.name + ' by ' + actor.name + '.'); });
    G.audit(actor.id, 'Leads transferred', G.uname(fromId) + ' to ' + to.name, list.length + ' lead(s)'); G.notify(toId, list.length + ' lead(s) were transferred to you from ' + G.uname(fromId) + '.', null);
    return { ok: true, n: list.length };
  };
  St.setStatusUser = (userId, status, actor) => {
    const u = G.user(userId);
    if (status === 'Inactive') {
      const n = G.openLeadsOf(userId).length;
      if (n) return { error: u.name + ' still owns ' + n + ' open lead' + (n > 1 ? 's' : '') + '. Transfer them before deactivating.' };
      if (u.role === 'teamlead' && G.team(u.teamId) && G.team(u.teamId).leadId === u.id) return { error: u.name + ' is the Team Lead of ' + G.teamName(u.teamId) + '. Assign another Team Lead first.' };
    }
    u.status = status; G.audit(actor.id, status === 'Inactive' ? 'User deactivated' : 'User activated', u.name, ''); return { ok: true };
  };
  St.createTeam = (name, leadId, actor) => {
    name = (name || '').trim(); if (!name) return { error: 'Team name is required.' };
    if (G.S.teams.find(t => t.name.toLowerCase() === name.toLowerCase())) return { error: 'A team with this name already exists.' };
    const t = { id: G.nextId('T', 20), name, leadId: null, note: '' }; G.S.teams.push(t);
    G.audit(actor.id, 'Team created', name, ''); if (leadId) St.setLead(t.id, leadId, actor); return { ok: true, team: t };
  };
  St.saveDept = (d, actor) => {
    const name = (d.name || '').trim(); if (!name) return { error: 'Department name is required.' };
    if (G.S.departments.find(x => x.name.toLowerCase() === name.toLowerCase() && x.id !== d.id)) return { error: 'A department with this name already exists.' };
    let x = d.id ? G.dept(d.id) : null; const isNew = !x;
    if (isNew) { x = { id: 'dep' + G.nextId('', 30), active: true }; G.S.departments.push(x); }
    Object.assign(x, { name, code: (d.code || name.slice(0, 3)).toUpperCase(), head: d.head || '', courses: String(d.courses || '').split('\n').map(s => s.trim()).filter(Boolean) });
    G.audit(actor.id, isNew ? 'Department added' : 'Department updated', name, ''); return { ok: true };
  };

  /* UI state, events and render loop */
  G.ui = {
    app: 'slack', demoOpen: false, scrollReset: false,
    slack: { tab: 'home', view: 'home', id: null, modal: null, q: '', reply: '', form: null, teamTab: 'T1', f: { leads: { q: '', dept: '', owner: '', approval: '', status: '', team: '' }, opp: { tab: 'all' } } },
    student: { view: 'login', id: null, modal: null, nav: false, f: { q: '', filter: 'all', dept: '' }, login: { id: '', err: '' } },
    admin: { view: 'overview', modal: null, preview: 'superadmin', f: { u: { q: '', role: '', status: '' }, au: { q: '', type: '' } } }
  };
  G.A = {};
  G.render = function () {
    const ae = document.activeElement; let focus = null;
    if (ae && ae.getAttribute && ae.getAttribute('data-set')) focus = { k: ae.getAttribute('data-set'), s: ae.selectionStart, e: ae.selectionEnd };
    const sc = {}; document.querySelectorAll('[data-keep]').forEach(el => { sc[el.getAttribute('data-keep')] = el.scrollTop; });
    const reset = G.ui.scrollReset; G.ui.scrollReset = false;
    document.getElementById('app').innerHTML = G.shellHTML();
    document.querySelectorAll('[data-keep]').forEach(el => { const k = el.getAttribute('data-keep'); if (k in sc && !(reset && k !== 'modal-body' && k !== 'thread-body')) el.scrollTop = sc[k]; });
    if (focus) { const el = document.querySelector('[data-set="' + focus.k + '"]'); if (el) { el.focus(); try { if (focus.s != null) el.setSelectionRange(focus.s, focus.e); } catch (e) { /* not a text field */ } } }
    G.save();
  };
  G.nav = (fn) => { G.ui.scrollReset = true; fn(); G.render(); };
  let toastT = null;
  G.toast = (msg, o) => {
    o = o || {}; let root = document.getElementById('toast-root'); if (!root) { root = document.createElement('div'); root.id = 'toast-root'; root.setAttribute('role', 'status'); root.setAttribute('aria-live', 'polite'); document.body.appendChild(root); }
    root.innerHTML = `<div class="toast ${o.slack ? 'slack' : (o.kind || 'ok')}">${o.slack ? G.icon('bell') : ''}<div>${o.title ? `<div class="t">${esc(o.title)}</div>` : ''}${esc(msg)}</div></div>`;
    clearTimeout(toastT); toastT = setTimeout(() => { root.innerHTML = ''; }, o.slack ? 5200 : 3800);
  };
  G.modalHTML = (o) => `<div class="ov"><div class="modal ${o.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(o.title)}"><div class="m-h"><h3>${esc(o.title)}</h3><button class="x" data-a="closeModal" aria-label="Close dialog">&times;</button></div><div class="m-b" data-keep="modal-body">${o.body}</div>${o.footer ? `<div class="m-f">${o.footer}</div>` : ''}</div></div>`;
  G.A.closeModal = () => { G.ui[G.ui.app].modal = null; G.render(); };
  G.A.toggleArr = (d) => { const o = G.ui[G.ui.app]; const arr = G.getPath(o, d.path) || []; const i = arr.indexOf(d.v); if (i >= 0) arr.splice(i, 1); else arr.push(d.v); G.setPath(o, d.path, arr); G.render(); };
  G.A.setVal = (d) => { G.setPath(G.ui[G.ui.app], d.path, d.v); G.render(); };

  G.bindEvents = function () {
    document.addEventListener('click', (e) => {
      if (e.target.classList && e.target.classList.contains('ov')) { G.A.closeModal(); return; }
      const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
      const fn = G.A[el.getAttribute('data-a')]; if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
    });
    const setFrom = (el) => {
      const p = el.getAttribute('data-set'); if (!p) return false;
      const o = G.ui[el.getAttribute('data-root') || G.ui.app]; G.setPath(o, p, el.type === 'checkbox' ? el.checked : el.value); return true;
    };
    document.addEventListener('input', (e) => { const el = e.target; if (el.matches && el.matches('[data-set]') && el.type !== 'checkbox' && el.tagName !== 'SELECT') { setFrom(el); if (el.hasAttribute('data-rr')) G.render(); } });
    document.addEventListener('change', (e) => {
      const el = e.target;
      if (el.matches && el.matches('[data-file]')) { const f = el.files && el.files[0]; const fn = G.A[el.getAttribute('data-file')]; if (fn) fn({ name: f ? f.name : '' }); return; }
      if (el.matches && el.matches('[data-set]')) { setFrom(el); const rr = el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio' || el.type === 'date'; if (rr && !el.hasAttribute('data-norr')) G.render(); }
      if (el.matches && el.matches('[data-onchange]')) { const fn = G.A[el.getAttribute('data-onchange')]; if (fn) fn(Object.assign({ value: el.value }, el.dataset), el); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (G.ui[G.ui.app].modal) G.A.closeModal(); else if (G.ui.demoOpen) { G.ui.demoOpen = false; G.render(); } }
      if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-enter]')) { const fn = G.A[e.target.getAttribute('data-enter')]; if (fn) { e.preventDefault(); fn(e.target.dataset, e.target); } }
    });
  };
})(window.GU);

/* Slack Placement Assistant: shell, navigation and role views */
(function (G) {
  'use strict';
  const esc = G.esc, U = () => G.ui.slack, me = () => G.me();
  const opts = (list, cur, ph) => (ph != null ? `<option value="">${esc(ph)}</option>` : '') + list.map(o => { const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
  G.opts = opts;
  G.lastAct = (l) => l.activities.reduce((m, a) => (a.at > m ? a.at : m), l.createdAt);
  const nm = (id) => esc(G.uname(id));
  const day = (iso) => G.fmtDate(iso);

  /* ---------- navigation per role ---------- */
  const cnt = {
    appr: (u) => G.visibleLeads(u).filter(l => G.canDecideLead(l, u)).length,
    pend: (u) => G.visibleLeads(u).filter(l => l.approval === 'Pending Approval').length,
    conv: (u) => G.visibleLeads(u).filter(l => G.canConvert(l, u) && l.conv.state === 'requested').length,
    rev: (u) => G.S.opportunities.filter(o => G.canReviewOpp(o, u)).length
  };
  function navItems(u) {
    if (u.role === 'coordinator') return [['home', 'Home', 'home'], ['myLeads', 'My Leads', 'brief'], ['createLead', 'Create Lead', 'plus'], ['opps', 'My Opportunities', 'file']];
    if (u.role === 'teamlead') return [['home', 'Team Dashboard', 'home'], ['teamLeads', 'All Team Leads', 'users'], ['approvals', 'Pending Approval Queue', 'clock', cnt.appr(u)], ['conversions', 'Conversion Queue', 'link', cnt.conv(u)], ['opps', 'Team Opportunities', 'file']];
    const m = [['home', 'Overall Dashboard', 'home'], ['teams', 'Team 1 and Team 2', 'users'], ['allLeads', 'All Leads', 'brief'], ['approvals', 'Pending Approvals', 'clock', cnt.pend(u)], ['opps', 'Converted Opportunities', 'file'], ['oppReview', 'Opportunity Review', 'check', cnt.rev(u)], ['dept', 'Department-wise Progress', 'chart']];
    if (u.role === 'superadmin') m.push(['users', 'Users and Teams', 'shield'], ['admin', 'Admin Console', 'cog']);
    return m;
  }
  G.slackNav = navItems;
  const unread = (u) => G.S.notifications.filter(n => n.userId === u.id && !n.read).length;
  const navKey = (u) => {
    const s = U(), v = s.view;
    if (v === 'lead' || v === 'editLead') return u.role === 'coordinator' ? 'myLeads' : (u.role === 'teamlead' ? 'teamLeads' : 'allLeads');
    if (v === 'opp') return 'opps';
    if (v === 'oppForm') return s.form && s.form.mode === 'convert' ? 'conversions' : 'opps';
    if (v === 'convertPrep') return 'conversions';
    return v;
  };

  G.slackHTML = function () {
    const u = me(), s = U();
    return `<div class="slack">
      <div class="sl-top"><span class="sq">${G.icon('chev')}</span>
        <input class="sl-search" placeholder="Search leads and opportunities you can access" aria-label="Search" data-set="q" data-enter="slSearch" value="${esc(s.q)}">
        <span class="small" style="color:#BFD0F5">Slack workspace (mock)</span></div>
      <div class="sl-body">${side(u)}
        <main class="sl-main">${mainHeader(u)}<div class="sl-scroll" data-keep="main"><div class="sl-in">${content(u)}</div></div></main></div>
      ${s.modal ? G.slackModal(u) : ''}</div>`;
  };

  function side(u) {
    const s = U(), n = unread(u), cur = s.tab === 'home' ? navKey(u) : '';
    const subs = navItems(u).map(([v, l, ic, c]) => `<button class="nav-i sub ${cur === v ? 'on' : ''}" data-a="${v === 'admin' ? 'goAdmin' : 'slNav'}" data-view="${v}">${G.icon(ic)}${esc(l)}${c ? `<span class="cnt" aria-label="${c} waiting">${c}</span>` : ''}</button>`).join('');
    const users = G.S.users.filter(x => x.status === 'Active').slice().sort((a, b) => G.ROLE_ORDER.indexOf(a.role) - G.ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name));
    return `<aside class="sl-side" aria-label="Workspace sidebar">
      <div class="sl-ws"><span class="row"><span class="logo">GU</span>Galgotias University</span></div>
      <div class="sl-sec">Apps</div>
      <button class="nav-i" style="font-weight:600;color:#fff" data-a="slNav" data-view="home"><span class="avatar" style="background:#2B63D9;width:20px;height:20px;font-size:10px">PA</span>Placement Assistant${n ? `<span class="cnt" aria-label="${n} unread">${n}</span>` : ''}</button>
      ${subs}
      <div class="sl-role"><label for="role-sw">Demo: view as</label>
        <select id="role-sw" class="select" data-onchange="slRole" aria-label="Switch demo user">${users.map(x => `<option value="${x.id}" ${x.id === u.id ? 'selected' : ''}>${esc(x.name)} (${esc(G.ROLES[x.role])})</option>`).join('')}</select>
        <button class="btn sm mt8" style="width:100%" data-a="slCompare">Visibility check (prototype tool)</button></div>
    </aside>`;
  }

  function mainHeader(u) {
    const s = U(), n = unread(u);
    return `<div class="sl-hd"><div class="t"><span class="avatar lg" style="background:#2B63D9">PA</span><div><div class="row"><h2 style="font-size:18px">Placement Assistant</h2><span class="app-tag">APP</span></div>
      <div class="small muted">Viewing as <b>${esc(u.name)}</b>, ${esc(G.roleLabel(u))}</div></div></div>
      <div class="tabs" role="tablist">${[['home', 'Home'], ['messages', 'Messages' + (n ? ' (' + n + ')' : '')], ['about', 'About']].map(([k, l]) => `<button role="tab" aria-selected="${s.tab === k}" class="${s.tab === k ? 'on' : ''}" data-a="slTab" data-tab="${k}">${l}</button>`).join('')}</div></div>`;
  }

  function content(u) {
    const s = U();
    if (s.tab === 'messages') return messages(u);
    if (s.tab === 'about') return about(u);
    const V = { home, myLeads: leadsList, teamLeads: leadsList, allLeads: leadsList, createLead: leadForm, editLead: leadForm, lead, approvals, conversions, oppForm, opps, opp, oppReview, teams, dept, users, search };
    return (V[s.view] || home)(u);
  }

  const pageH = (title, sub, actions, crumbs) => `<div class="page-h"><div>${crumbs ? `<div class="crumbs">${crumbs}</div>` : ''}<h2>${title}</h2>${sub ? `<div class="muted small" style="margin-top:4px">${sub}</div>` : ''}</div><div class="row wrap">${actions || ''}</div></div>`;
  /* Same answer for a record that does not exist and one the user may not open, so nothing leaks. */
  const notFound = () => G.empty('Record not found', 'It does not exist, or you do not have access to it.', `<button class="btn" data-a="slNav" data-view="home">Back to Home</button>`);
  const privacy = (u) => G.alert('info', `${G.icon('lock', 'lock-ic')}<div><b>Leads are private.</b> ${({
    coordinator: 'Only you, ' + esc((G.tlOf(u.teamId) || { name: 'your Team Lead' }).name) + ', the Placement Manager and the Super Admin can see your leads, their recruiter contacts, activity and notes. Other coordinators cannot.',
    teamlead: 'You see every lead owned by coordinators in ' + esc(G.teamName(u.teamId)) + '. Leads of the other team are not visible to you.',
    manager: 'You see the complete details of every lead in both teams, including leads awaiting approval.',
    superadmin: 'You have complete access to every lead in both teams.'
  })[u.role]}</div>`);

  /* ---------- shared record pieces ---------- */
  const COLS = { own: ['Company / Department', 'Approval', 'Status', 'Updated', ''], wide: ['Company / Department', 'Owner and team', 'Approval and status', 'Recruiter', ''] };
  function leadRow(l, mode) {
    const ow = G.user(l.ownerId), c = G.primaryContact(l);
    const first = `<div><button class="lnk" data-a="slOpenLead" data-id="${l.id}">${esc(l.company)} / ${esc(G.deptName(l.dept))}</button><div class="xs muted"><span class="mono">${l.id}</span> &middot; ${esc(l.hq || '')}</div></div>`;
    const open = `<div><button class="btn sm" data-a="slOpenLead" data-id="${l.id}">Open</button></div>`;
    if (mode === 'own') return `<div class="rec own">${first}<div>${G.approvalBadge(l.approval)}</div><div>${G.statusBadge(l.status)}</div><div class="small muted">${day(G.lastAct(l))}</div>${open}</div>`;
    return `<div class="rec wide">${first}<div class="row">${G.avatar(ow.name)}<div class="small">${esc(ow.name)}<div class="xs muted">${esc(G.teamName(G.leadTeam(l)))}</div></div></div><div class="col gap4" style="align-items:flex-start">${G.approvalBadge(l.approval)}${G.statusBadge(l.status)}</div><div class="small">${c ? esc(c.name) + '<div class="xs muted">' + esc(c.email || 'no email yet') + '</div>' : '<span class="muted">None</span>'}</div>${open}</div>`;
  }
  const leadTable = (list, mode, empty) => list.length ? `<div class="tbl-wrap">${`<div class="rec ${mode} hd">${COLS[mode].map(c => `<div>${c}</div>`).join('')}</div>`}${list.map(l => leadRow(l, mode)).join('')}</div>` : (empty || '');
  const oppRow = (o, u) => {
    const l = G.oppLead(o), ow = l ? G.user(l.ownerId) : null, apps = G.S.applications.filter(a => a.oppId === o.id).length;
    const acts = (G.canReviewOpp(o, u) ? `<button class="btn sm green" data-a="slPublish" data-id="${o.id}">Publish</button>` : '') + (G.canEditOpp(o, u) ? `<button class="btn sm primary" data-a="slEditOpp" data-id="${o.id}">${o.status === 'Draft' ? 'Complete' : 'Edit'}</button>` : '') + `<button class="btn sm" data-a="slOpenOpp" data-id="${o.id}">Open</button>`;
    return `<div class="rec opp"><div><button class="lnk" data-a="slOpenOpp" data-id="${o.id}">${esc(o.title)}</button><div class="xs muted">${esc(o.company)} / ${esc(G.deptName(o.dept))} <span class="mono">${o.id}</span></div></div><div>${G.oppBadge(o.status)}</div><div class="small">${ow ? esc(ow.name) : '-'}<div class="xs muted">${o.deadline ? 'Deadline ' + day(o.deadline) : 'No deadline yet'}</div></div><div class="small">${G.eligibleStudents(o).length} eligible<br><span class="muted">${apps} applied</span></div><div class="row">${acts}</div></div>`;
  };
  const oppTable = (list, u, empty) => list.length ? `<div class="tbl-wrap"><div class="rec opp hd"><div>Opportunity</div><div>Status</div><div>Owner and deadline</div><div>Students</div><div></div></div>${list.map(o => oppRow(o, u)).join('')}</div>` : (empty || '');

  /* Department-wise progress */
  function deptRows(leads, opps) {
    return G.activeDepts().map(d => {
      const L = leads.filter(l => l.dept === d.id), O = opps.filter(o => o.dept === d.id), pub = new Set(O.filter(o => o.status === 'Published').map(o => o.id)), apps = G.S.applications.filter(a => pub.has(a.oppId));
      return { d, total: L.length, pending: L.filter(l => l.approval === 'Pending Approval').length, active: L.filter(l => l.approval === 'Approved' && l.status !== 'Converted' && l.status !== 'Closed (Not proceeding)').length, confirmed: L.filter(l => l.status === 'Participation Confirmed').length, converted: L.filter(l => l.status === 'Converted').length, review: O.filter(o => o.status === 'Pending Review').length, published: pub.size, apps: apps.length, selected: apps.filter(a => a.outcome === 'selected').length };
    });
  }
  const deptTable = (leads, opps) => `<div class="tbl-wrap"><table class="tbl mx"><thead><tr><th>Department</th><th>Leads</th><th>Awaiting approval</th><th>Active</th><th>Confirmed</th><th>Converted</th><th>In review</th><th>Published</th><th>Applications</th><th>Selected</th></tr></thead><tbody>${deptRows(leads, opps).map(r => `<tr><td><b>${esc(r.d.name)}</b></td><td>${r.total}</td><td>${r.pending}</td><td>${r.active}</td><td>${r.confirmed}</td><td>${r.converted}</td><td>${r.review}</td><td>${r.published}</td><td>${r.apps}</td><td>${r.selected}</td></tr>`).join('')}</tbody></table></div>`;
  const deptBars = (leads) => G.activeDepts().map(d => { const L = leads.filter(l => l.dept === d.id), c = L.filter(l => l.status === 'Converted').length; return `<div class="mb12"><div class="row between small"><b>${esc(d.name)}</b><span class="muted">${L.length ? c + ' of ' + L.length + ' leads converted' : 'No leads'}</span></div>${G.bar(L.length ? c / L.length * 100 : 0, true)}</div>`; }).join('');

  /* Cards used on several dashboards */
  function pendingCards(u, list, limit) {
    if (!list.length) return G.empty('Nothing waiting', 'Submitted leads appear here for a decision.');
    return list.slice(0, limit || 99).map(l => { const c = G.primaryContact(l); return `<div class="msg"><div class="body"><button class="lnk" data-a="slOpenLead" data-id="${l.id}">${esc(l.company)} / ${esc(G.deptName(l.dept))}</button> <span class="muted small">by ${nm(l.ownerId)}, ${esc(G.teamName(G.leadTeam(l)))}, submitted ${day(l.submittedAt || l.createdAt)}</span><div class="small muted mt8" style="margin-top:4px">${esc(l.summary)}${c ? ' Recruiter: ' + esc(c.name) + '.' : ''}</div></div><div class="row wrap"><button class="btn sm" data-a="slOpenLead" data-id="${l.id}">Review</button>${G.canDecideLead(l, u) ? `<button class="btn sm green" data-a="slApproveLead" data-id="${l.id}">Approve</button>` : ''}</div></div>`; }).join('');
  }
  function reviewCards(u, list) {
    if (!list.length) return G.empty('Nothing waiting for review', 'Opportunities submitted by Team Leads appear here before publication.');
    return list.map(o => `<div class="msg"><div class="body"><button class="lnk" data-a="slOpenOpp" data-id="${o.id}">${esc(o.company)}: ${esc(o.title)}</button> <span class="muted small">${esc(G.deptName(o.dept))}, converted by ${nm(o.createdBy)}, submitted ${day(o.submittedAt || o.createdAt)}</span><div class="small muted" style="margin-top:4px">${G.eligibleStudents(o).length} of ${G.S.students.length} students would be eligible. Deadline ${day(o.deadline)}.</div></div><div class="row wrap"><button class="btn sm" data-a="slOpenOpp" data-id="${o.id}">Review</button>${G.canReviewOpp(o, u) ? `<button class="btn sm green" data-a="slPublish" data-id="${o.id}">Approve and publish</button>` : ''}</div></div>`).join('');
  }
  const teamTable = (leads, opps) => `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Team</th><th>Team Lead</th><th>Coordinators</th><th>Leads</th><th>Awaiting approval</th><th>Conversion requests</th><th>Opportunities</th></tr></thead><tbody>${G.S.teams.map(t => { const L = leads.filter(l => G.leadTeam(l) === t.id), O = opps.filter(o => G.oppTeam(o) === t.id); return `<tr><td><b>${esc(t.name)}</b></td><td>${t.leadId ? nm(t.leadId) : '<span class="muted">Unassigned</span>'}</td><td>${G.S.users.filter(x => x.role === 'coordinator' && x.teamId === t.id).length}</td><td>${L.length}</td><td>${L.filter(l => l.approval === 'Pending Approval').length}</td><td>${L.filter(l => l.conv.state === 'requested').length}</td><td>${O.length}</td></tr>`; }).join('')}</tbody></table></div>`;

  /* ---------- Home dashboards ---------- */
  function home(u) {
    const leads = G.visibleLeads(u), opps = G.visibleOpps(u), nPend = leads.filter(l => l.approval === 'Pending Approval').length;
    if (u.role === 'coordinator') {
      const ret = leads.filter(l => l.approval === 'Returned'), ready = leads.filter(l => G.canRequestConv(l, u) && l.status === 'Participation Confirmed');
      let h = pageH('Hello, ' + esc(u.name), 'Placement Coordinator of ' + esc(G.teamName(u.teamId)), G.canCreateLead(u) ? `<button class="btn primary" data-a="slNav" data-view="createLead">${G.icon('plus')}Create Lead</button>` : '');
      h += privacy(u);
      h += `<div class="grid c4 mt16">${G.tile('My leads', leads.length, 'Private to me and my reporting line')}${G.tile('Awaiting approval', nPend, 'With ' + esc((G.tlOf(u.teamId) || { name: 'Team Lead' }).name))}${G.tile('Returned for changes', ret.length)}${G.tile('Ready to request conversion', ready.length, 'Company has confirmed')}</div>`;
      h += `<div class="card mt16"><div class="card-h"><h3>Needs your attention</h3></div>${ret.length || ready.length ? ret.map(l => `<div class="msg"><div class="body"><b>${esc(G.leadLabel(l))}</b> ${G.approvalBadge('Returned')}<div class="small muted">${esc(l.decision ? l.decision.reason : '')}</div></div><button class="btn sm primary" data-a="slEditLead" data-id="${l.id}">Edit and resubmit</button></div>`).join('') + ready.map(l => `<div class="msg"><div class="body"><b>${esc(G.leadLabel(l))}</b> ${G.statusBadge(l.status)}<div class="small muted">The company has confirmed. You can ask your Team Lead to convert it.</div></div><button class="btn sm primary" data-a="slReqConv" data-id="${l.id}">Request conversion</button></div>`).join('') : G.empty('You are all caught up', 'Returned leads and conversion-ready leads show up here.')}</div>`;
      h += `<div class="card mt16"><div class="card-h"><h3>My leads</h3><button class="btn sm ghost" data-a="slNav" data-view="myLeads">View all</button></div>${leadTable(leads.slice().sort((a, b) => G.lastAct(b).localeCompare(G.lastAct(a))).slice(0, 5), 'own', G.empty('No leads yet', 'Create your first lead and submit it to your Team Lead.', `<button class="btn primary" data-a="slNav" data-view="createLead">Create Lead</button>`))}</div>`;
      h += `<div class="card mt16"><div class="card-h"><h3>My opportunities</h3><button class="btn sm ghost" data-a="slNav" data-view="opps">View all</button></div>${oppTable(opps.slice(0, 3), u, G.empty('No opportunities yet', 'After a lead is converted by your Team Lead, its opportunity appears here.'))}</div>`;
      return h;
    }
    if (u.role === 'teamlead') {
      const queue = leads.filter(l => G.canDecideLead(l, u)), conv = leads.filter(l => G.canConvert(l, u) && l.conv.state === 'requested'), coords = G.S.users.filter(x => x.role === 'coordinator' && x.teamId === u.teamId);
      let h = pageH('Team Dashboard', esc(G.teamName(u.teamId)) + ', led by ' + esc(u.name));
      h += privacy(u);
      h += `<div class="grid c4 mt16">${G.tile('Team leads', leads.length, coords.length + ' coordinators')}${G.tile('Pending approval', queue.length, 'Waiting for your decision')}${G.tile('Conversion requests', conv.length)}${G.tile('Team opportunities', opps.length, opps.filter(o => o.status === 'Published').length + ' published')}</div>`;
      h += `<div class="card mt16"><div class="card-h"><h3>Pending approval (${queue.length})</h3><button class="btn sm ghost" data-a="slNav" data-view="approvals">Open queue</button></div>${pendingCards(u, queue, 3)}</div>`;
      h += `<div class="card mt16"><div class="card-h"><h3>Conversion requests (${conv.length})</h3><button class="btn sm ghost" data-a="slNav" data-view="conversions">Open queue</button></div>${conv.length ? conv.map(convCard(u)).join('') : G.empty('No conversion requests', 'Coordinators can request conversion after a company confirms participation.')}</div>`;
      h += `<div class="card mt16"><div class="card-h"><h3>Coordinator workload</h3></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Coordinator</th><th>Leads</th><th>Awaiting approval</th><th>Active</th><th>Confirmed</th><th>Converted</th></tr></thead><tbody>${coords.map(c => { const m = leads.filter(l => l.ownerId === c.id); return `<tr><td><div class="row">${G.avatar(c.name)}${esc(c.name)}</div></td><td>${m.length}</td><td>${m.filter(l => l.approval === 'Pending Approval').length}</td><td>${m.filter(l => l.approval === 'Approved' && l.status !== 'Converted').length}</td><td>${m.filter(l => l.status === 'Participation Confirmed').length}</td><td>${m.filter(l => l.status === 'Converted').length}</td></tr>`; }).join('')}</tbody></table></div></div>`;
      h += `<div class="grid c2 mt16"><div class="card"><div class="card-h"><h3>Department-wise progress</h3></div>${deptBars(leads)}</div><div class="card"><div class="card-h"><h3>Opportunities needing action</h3></div>${oppTable(opps.filter(o => o.status === 'Draft' || o.status === 'Returned'), u, G.empty('Nothing to complete', 'Draft or returned opportunities appear here.'))}</div></div>`;
      return h;
    }
    const rev = G.S.opportunities.filter(o => o.status === 'Pending Review');
    let h = pageH(u.role === 'manager' ? 'Overall Dashboard' : 'Overall Dashboard', u.role === 'manager' ? 'Both teams, every department' : 'Complete access to both teams', u.role === 'superadmin' ? `<button class="btn" data-a="goAdmin" data-view="overview">Open Admin Console</button>` : '');
    h += privacy(u);
    h += `<div class="grid c4 mt16">${G.tile('All leads', leads.length, 'Both teams')}${G.tile('Awaiting Team Lead approval', nPend)}${G.tile('Conversion requests', leads.filter(l => l.conv.state === 'requested').length)}${G.tile('Opportunities in review', rev.length, opps.filter(o => o.status === 'Published').length + ' published')}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Awaiting leadership review (${rev.length})</h3><button class="btn sm ghost" data-a="slNav" data-view="oppReview">Open review queue</button></div>${reviewCards(u, rev)}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Team comparison</h3></div>${teamTable(leads, opps)}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Department-wise progress</h3><button class="btn sm ghost" data-a="slNav" data-view="dept">Open detail</button></div>${deptTable(leads, opps)}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Leads awaiting approval (${nPend})</h3><span class="small muted">Decided by each Team Lead</span></div>${pendingCards(u, leads.filter(l => l.approval === 'Pending Approval'))}</div>`;
    if (u.role === 'superadmin') h += `<div class="card mt16"><div class="card-h"><h3>Recent audit activity</h3><button class="btn sm" data-a="goAdmin" data-view="audit">Full audit history</button></div>${G.S.audit.slice(0, 5).map(a => `<div class="msg"><div class="body"><b>${esc(a.action)}</b>: ${esc(a.target)} <span class="muted small">by ${nm(a.actor)}, ${G.fmtDT(a.at)}</span></div></div>`).join('')}</div>`;
    return h;
  }

  /* ---------- Lead lists: My Leads, All Team Leads, All Leads ---------- */
  function leadsList(u) {
    const s = U(), f = s.f.leads, all = G.visibleLeads(u), q = f.q.trim().toLowerCase(), mode = u.role === 'coordinator' ? 'own' : 'wide';
    const title = u.role === 'coordinator' ? 'My Leads' : (u.role === 'teamlead' ? 'All Team Leads' : 'All Leads');
    const sub = u.role === 'coordinator' ? 'Leads you own. Nobody outside your reporting line can see them.' : (u.role === 'teamlead' ? 'Every lead owned by coordinators in ' + esc(G.teamName(u.teamId)) + ', with full details.' : 'Every lead in both teams, with full details.');
    const list = all.filter(l => (!q || (l.company + ' ' + l.id + ' ' + G.deptName(l.dept) + ' ' + l.contacts.map(c => c.name).join(' ')).toLowerCase().includes(q)) && (!f.dept || l.dept === f.dept) && (!f.owner || l.ownerId === f.owner) && (!f.approval || l.approval === f.approval) && (!f.status || l.status === f.status) && (!f.team || G.leadTeam(l) === f.team));
    let h = pageH(title, sub, G.canCreateLead(u) ? `<button class="btn primary" data-a="slNav" data-view="createLead">${G.icon('plus')}Create Lead</button>` : '');
    const owners = [...new Set(all.map(l => l.ownerId))].map(id => [id, G.uname(id)]);
    h += `<div class="row wrap mb12"><input class="input" style="max-width:230px" placeholder="Search company, ID or recruiter" aria-label="Search leads" data-set="f.leads.q" data-rr value="${esc(f.q)}"><select class="select" style="max-width:150px" aria-label="Department" data-set="f.leads.dept">${opts(G.S.departments.map(d => [d.id, d.name]), f.dept, 'All departments')}</select><select class="select" style="max-width:190px" aria-label="Approval" data-set="f.leads.approval">${opts(['Draft', 'Pending Approval', 'Returned', 'Approved', 'Rejected'].map(a => [a, G.approvalLabel(a)]), f.approval, 'All approval states')}</select><select class="select" style="max-width:200px" aria-label="Status" data-set="f.leads.status">${opts(G.LEAD_STATUSES.concat(['Converted']), f.status, 'All statuses')}</select>
      ${u.role !== 'coordinator' ? `<select class="select" style="max-width:170px" aria-label="Owner" data-set="f.leads.owner">${opts(owners, f.owner, 'All coordinators')}</select>` : ''}${G.isAll(u) ? `<select class="select" style="max-width:130px" aria-label="Team" data-set="f.leads.team">${opts(G.S.teams.map(t => [t.id, t.name]), f.team, 'All teams')}</select>` : ''}</div>
      <div class="small muted mb8">${list.length} of ${all.length} leads you can access</div>`;
    if (!all.length) return h + G.empty('No leads yet', u.role === 'coordinator' ? 'Create a lead and submit it to your Team Lead for approval.' : 'Leads appear here once coordinators submit them.', G.canCreateLead(u) ? `<button class="btn primary" data-a="slNav" data-view="createLead">Create Lead</button>` : '');
    return h + (list.length ? leadTable(list, mode) : G.empty('No leads match', 'Adjust the filters or clear them.', `<button class="btn" data-a="slClear">Clear filters</button>`));
  }

  /* ---------- Create / edit lead ---------- */
  const leadDefaults = (u, l) => l ? { mode: 'lead', id: l.id, company: l.company, industry: l.industry, website: l.website, hq: l.hq, dept: l.dept, source: l.source, summary: l.summary, status: l.status, cName: (l.contacts[0] || {}).name || '', cTitle: (l.contacts[0] || {}).title || '', cEmail: (l.contacts[0] || {}).email || '', cPhone: (l.contacts[0] || {}).phone || '', note: '', err: '' } : { mode: 'lead', id: null, company: '', industry: '', website: '', hq: '', dept: '', source: '', summary: '', status: 'Identified', cName: '', cTitle: '', cEmail: '', cPhone: '', note: '', err: '' };
  G.leadDefaults = leadDefaults;
  const fld = (label, inner, hint) => `<div class="field"><label>${label}</label>${inner}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  const fin = (path, val, o) => { o = o || {}; return `<input class="input" ${o.type ? `type="${o.type}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} data-set="form.${path}" ${o.rr ? 'data-rr' : ''} aria-label="${esc(o.aria || path)}" value="${esc(val == null ? '' : val)}" ${o.step ? `step="${o.step}"` : ''} ${o.min != null ? `min="${o.min}"` : ''}>`; };
  G.fld = fld; G.fin = fin;
  function leadForm(u) {
    const s = U(), isEdit = s.view === 'editLead', l = isEdit ? G.lead(s.id) : null;
    if (isEdit && (!l || !G.canEditLead(l, u))) return notFound();
    if (!G.canCreateLead(u)) return pageH('Create Lead', '') + G.empty('You cannot create leads', u.teamId ? 'Your role does not have the permission to create leads.' : 'You are not assigned to a team yet. Ask the Super Admin to place you in a team.');
    if (!s.form || s.form.mode !== 'lead' || (isEdit && s.form.id !== l.id) || (!isEdit && s.form.id)) s.form = leadDefaults(u, l);
    const f = s.form, dup = G.findDupLead(f.company, f.dept, f.id), mine = dup && G.canSeeLead(dup, u), tl = G.tlOf(u.teamId);
    let h = pageH(isEdit ? 'Edit Lead' : 'Create Lead', isEdit ? esc(G.leadLabel(l)) + ' <span class="mono">' + l.id + '</span>' : 'A lead is private until you convert it with your Team Lead. It goes to ' + esc(tl ? tl.name : 'your Team Lead') + ' for approval.', `<button class="btn" data-a="slNav" data-view="${isEdit ? 'lead' : 'myLeads'}" data-id="${isEdit ? l.id : ''}">${G.icon('back')}Cancel</button>`);
    if (isEdit && l.approval === 'Returned') h += `<div class="mb12">${G.alert('warn', `<div><b>Returned by ${nm(l.decision.by)}.</b> ${esc(l.decision.reason)}</div>`)}</div>`;
    h += G.alert('info', `${G.icon('lock', 'lock-ic')}<div>Visible only to you, ${esc(tl ? tl.name : 'your Team Lead')}, the Placement Manager and the Super Admin.</div>`);
    if (f.err) h += `<div class="mt12" role="alert">${G.alert('err', `<div>${f.err}</div>`)}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Company and department</h3></div><div class="fgrid">${fld('Company name', fin('company', f.company, { rr: true, aria: 'Company name', ph: 'For example EY' }))}${fld('Department', `<select class="select" data-set="form.dept" aria-label="Department">${opts(G.activeDepts().map(d => [d.id, d.name]), f.dept, 'Select department')}</select>`, 'A company can have separate leads for different departments.')}${fld('Industry', `<select class="select" data-set="form.industry" aria-label="Industry">${opts(G.INDUSTRIES, f.industry, 'Select industry')}</select>`)}${fld('Headquarters city', fin('hq', f.hq, { aria: 'Headquarters city' }))}${fld('Website', fin('website', f.website, { ph: 'example.com', aria: 'Website' }))}${fld('Source', `<select class="select" data-set="form.source" aria-label="Source">${opts(G.SOURCES, f.source, 'Select source')}</select>`)}</div>
      ${f.company.trim() && f.dept ? (dup ? G.alert('err', `<div><b>Duplicate blocked.</b> An active lead for ${esc(f.company.trim())} in ${esc(G.deptName(f.dept))} already exists. ${mine ? `It is yours: <button class="lnk" data-a="slOpenLead" data-id="${dup.id}">open ${dup.id}</button>.` : 'Its details are private to its owner and reporting line, so they are not shown here. Ask your Team Lead if you need to work on this company in ' + esc(G.deptName(f.dept)) + '.'}</div>`) : G.alert('ok', `<div><b>No duplicate found</b> for ${esc(f.company.trim())} in ${esc(G.deptName(f.dept))}.</div>`)) : ''}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Opportunity summary</h3></div>${fld('What is the hiring opportunity?', `<textarea class="textarea" data-set="form.summary" aria-label="Summary" placeholder="Roles, batch, expected volume, how the contact came up">${esc(f.summary)}</textarea>`)}<div class="fgrid">${fld('Initial status', `<select class="select" data-set="form.status" aria-label="Initial status">${opts(['Identified', 'Contacted', 'In Discussion'], f.status)}</select>`)}</div></div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Recruiter contact</h3><span class="small muted">You can add more contacts later</span></div><div class="fgrid">${fld('Name', fin('cName', f.cName, { aria: 'Recruiter name' }))}${fld('Title', fin('cTitle', f.cTitle, { aria: 'Recruiter title' }))}${fld('Email', fin('cEmail', f.cEmail, { aria: 'Recruiter email', ph: 'name@company.com' }))}${fld('Phone', fin('cPhone', f.cPhone, { aria: 'Recruiter phone' }))}</div></div>`;
    if (!isEdit) h += `<div class="card mt16"><div class="card-h"><h3>Internal note (optional)</h3></div>${fld('', `<textarea class="textarea" data-set="form.note" aria-label="Internal note" placeholder="Visible to you, your Team Lead and the Manager only">${esc(f.note)}</textarea>`)}</div>`;
    h += `<div class="row end mt16"><button class="btn" data-a="slSaveLead" data-submit="0">Save as draft</button><button class="btn primary" data-a="slSaveLead" data-submit="1" ${dup ? 'disabled' : ''}>Submit for approval</button></div>`;
    return h;
  }

  /* ---------- Lead detail (all roles that may see it) ---------- */
  function lead(u) {
    const l = G.lead(U().id); if (!l || !G.canSeeLead(l, u)) return notFound();
    const ow = G.user(l.ownerId), tl = G.tlOf(G.leadTeam(l)), isOwner = u.id === l.ownerId, opp = l.conv.oppId ? G.opp(l.conv.oppId) : null;
    const crumbs = `<button class="lnk" data-a="slNav" data-view="${navKey(u)}">${u.role === 'coordinator' ? 'My Leads' : (u.role === 'teamlead' ? 'All Team Leads' : 'All Leads')}</button> / ${l.id}`;
    let act = `<button class="btn" data-a="slNav" data-view="${navKey(u)}">${G.icon('back')}Back</button>`;
    if (G.canEditLead(l, u)) act += `<button class="btn" data-a="slEditLead" data-id="${l.id}">Edit lead</button><button class="btn primary" data-a="slSubmitLead" data-id="${l.id}">Submit for approval</button>`;
    if (G.canDecideLead(l, u)) act += `<button class="btn danger" data-a="slDecide" data-id="${l.id}" data-kind="reject">Reject</button><button class="btn" data-a="slDecide" data-id="${l.id}" data-kind="return">Return for modification</button><button class="btn green" data-a="slApproveLead" data-id="${l.id}">Approve</button>`;
    if (G.canRequestConv(l, u)) act += `<button class="btn primary" data-a="slReqConv" data-id="${l.id}">Request conversion</button>`;
    if (G.canConvert(l, u)) act += `<button class="btn green" data-a="slConvert" data-id="${l.id}">Convert to opportunity</button>`;
    if (opp && G.canSeeOpp(opp, u)) act += `<button class="btn" data-a="slOpenOpp" data-id="${opp.id}">Open ${opp.id}</button>`;
    let h = pageH(esc(l.company) + ' / ' + esc(G.deptName(l.dept)) + ' ' + G.approvalBadge(l.approval) + ' ' + G.statusBadge(l.status), 'Lead <span class="mono">' + l.id + '</span> owned by ' + esc(ow.name) + ', ' + esc(G.teamName(G.leadTeam(l))), act, crumbs);
    h += G.alert('info', `${G.icon('lock', 'lock-ic')}<div><b>Private lead.</b> ${isOwner ? 'Only you' : 'Only ' + esc(ow.name)}, ${tl ? esc(tl.name) : 'the Team Lead'}, the Placement Manager and the Super Admin can see this record. Other coordinators cannot.</div>`);
    if (l.approval === 'Pending Approval') h += `<div class="mt12">${G.alert('warn', `<div><b>Awaiting approval from ${tl ? nm(tl.id) : 'the Team Lead'}.</b> Submitted ${day(l.submittedAt || l.createdAt)}. ${G.canDecideLead(l, u) ? 'Review the full lead below, then approve, return or reject it.' : (isOwner ? 'You will be notified when a decision is made.' : 'The Team Lead holds the decision.')}</div>`)}</div>`;
    if (l.approval === 'Returned') h += `<div class="mt12">${G.alert('warn', `<div><b>Returned for modification by ${nm(l.decision.by)}.</b> ${esc(l.decision.reason)}${isOwner ? ' Edit the lead and submit it again.' : ''}</div>`)}</div>`;
    if (l.approval === 'Rejected') h += `<div class="mt12">${G.alert('err', `<div><b>Rejected by ${nm(l.decision.by)}.</b> ${esc(l.decision.reason)}</div>`)}</div>`;
    if (l.conv.state === 'requested') h += `<div class="mt12">${G.alert('info', `<div><b>Conversion requested by ${nm(l.ownerId)} on ${day(l.conv.requestedAt)}.</b> Roles: ${esc(l.conv.roles)}. Openings: ${esc(l.conv.openings)}. ${l.conv.timeline ? 'Timeline: ' + esc(l.conv.timeline) + '. ' : ''}${l.conv.note ? esc(l.conv.note) : ''}${G.canConvert(l, u) ? '' : ' Only the Team Lead can convert it.'}</div>`)}</div>`;
    if (l.conv.state === 'converted') h += `<div class="mt12">${G.alert('ok', `<div><b>Converted by ${nm(l.conv.convertedBy)} on ${day(l.conv.convertedAt)}</b> to opportunity <span class="mono">${esc(l.conv.oppId)}</span>.</div>`)}</div>`;
    /* company, contacts, status */
    h += `<div class="two mt16"><div class="card"><div class="card-h"><h3>Company details</h3></div><dl class="kv"><dt>Company</dt><dd><b>${esc(l.company)}</b></dd><dt>Department</dt><dd><b>${esc(G.deptName(l.dept))}</b></dd><dt>Industry</dt><dd>${esc(l.industry) || '-'}</dd><dt>Headquarters</dt><dd>${esc(l.hq) || '-'}</dd><dt>Website</dt><dd>${esc(l.website) || '-'}</dd><dt>Source</dt><dd>${esc(l.source) || '-'}</dd><dt>Created</dt><dd>${day(l.createdAt)} by ${nm(l.ownerId)}</dd></dl><div class="small mt12">${esc(l.summary)}</div></div>
      <div class="card"><div class="card-h"><h3>Recruiter contacts</h3>${isOwner && (l.approval === 'Approved' || G.canEditLead(l, u)) ? `<button class="btn sm" data-a="slAddContact" data-id="${l.id}">Add contact</button>` : ''}</div>${l.contacts.length ? l.contacts.map(c => `<div class="msg"><div class="row">${G.avatar(c.name)}<div><b>${esc(c.name)}</b><div class="small muted">${esc(c.title) || 'Recruiter'}</div><div class="small">${esc(c.email) || '<span class="muted">No email yet</span>'}${c.phone ? ' &middot; ' + esc(c.phone) : ''}</div></div></div></div>`).join('') : G.empty('No recruiter yet', 'Add the recruiter contact for this lead.')}</div></div>`;
    const idx = G.LEAD_FLOW.indexOf(l.status), canStatus = G.canWorkLead(l, u) && l.conv.state === 'none';
    h += `<div class="card mt16"><div class="row between wrap mb12"><b>Lead status and progress</b>${canStatus ? `<label class="row small"><span class="muted">Update status</span><select class="select" style="width:auto" aria-label="Update status" data-onchange="slSetStatus" data-id="${l.id}">${opts(G.LEAD_STATUSES, l.status)}</select></label>` : `<span class="small muted">${l.conv.state === 'requested' ? 'Status is locked while conversion is requested.' : (l.approval === 'Approved' ? '' : 'Status is managed by the owner after approval.')}</span>`}</div>
      <div class="pipe">${G.LEAD_FLOW.map((x, i) => `<span class="${idx >= 0 && i < idx ? 'done' : (i === idx ? 'cur' : '')}">${esc(x)}</span>`).join('')}</div>${idx < 0 ? `<div class="small muted mt8">Current status: ${esc(l.status)}.</div>` : ''}</div>`;
    h += `<div class="two mt16"><div class="card"><div class="card-h"><h3>Company confirmation</h3>${G.canWorkLead(l, u) && l.conv.state === 'none' && l.status !== 'Participation Confirmed' ? `<button class="btn sm" data-a="slConfirm" data-id="${l.id}">Record confirmation</button>` : ''}</div>${l.confirmation ? `<dl class="kv"><dt>Confirmed on</dt><dd>${day(l.confirmation.date)}</dd><dt>By</dt><dd>${esc(((l.contacts.find(c => c.id === l.confirmation.contactId)) || { name: '-' }).name)}</dd><dt>Mode</dt><dd>${esc(l.confirmation.mode)}</dd><dt>Details</dt><dd>${esc(l.confirmation.text)}</dd></dl>` : G.empty('Not confirmed yet', 'Record the confirmation when the company agrees to participate. Conversion can be requested after that.')}</div>
      <div class="card"><div class="card-h"><h3>Outcomes and progress</h3>${G.canWorkLead(l, u) ? `<button class="btn sm" data-a="slOutcome" data-id="${l.id}">Add outcome</button>` : ''}</div>${l.outcomes.length ? l.outcomes.slice().reverse().map(o => `<div class="msg"><div class="body"><span class="xs muted">${day(o.at)}</span><div>${esc(o.text)}</div></div></div>`).join('') : G.empty('No outcomes yet', 'Outcomes such as confirmed headcount or drive dates are recorded here.')}</div></div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Activities and interaction history</h3>${G.canWorkLead(l, u) ? `<button class="btn sm primary" data-a="slActivity" data-id="${l.id}">Log activity</button>` : ''}</div>${G.timeline(l).map(a => `<div class="msg">${a.type === 'System' ? `<span class="avatar" style="background:#94A3B8">${G.icon('clock')}</span>` : G.avatar(G.uname(a.by))}<div class="body"><span class="nm">${a.type === 'System' ? 'System' : nm(a.by)}</span> ${a.type === 'System' ? '' : G.badge(a.type, 'gray')} <span class="xs muted">${G.fmtDT(a.at)}</span><div ${a.type === 'System' ? 'class="muted"' : ''}>${esc(a.text)}</div></div></div>`).join('')}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Internal notes</h3><span class="xs muted">Visible to the owner, the Team Lead, the Manager and the Super Admin</span></div>${l.notes.length ? l.notes.map(n => `<div class="msg">${G.avatar(G.uname(n.by))}<div class="body"><span class="nm">${nm(n.by)}</span> <span class="xs muted">${G.fmtDT(n.at)}</span><div>${esc(n.text)}</div></div></div>`).join('') : '<div class="small muted">No notes yet.</div>'}${G.canNoteLead(l, u) ? `<div class="row mt12"><input class="input" placeholder="Add an internal note" aria-label="Internal note" data-set="reply" data-enter="slPost" data-id="${l.id}" value="${esc(U().reply || '')}"><button class="btn primary" data-a="slPost" data-id="${l.id}">Add note</button></div>` : ''}</div>`;
    return h;
  }

  /* ---------- Pending approvals ---------- */
  function approvals(u) {
    const list = G.visibleLeads(u).filter(l => l.approval === 'Pending Approval').sort((a, b) => (a.submittedAt || '').localeCompare(b.submittedAt || ''));
    const decided = G.visibleLeads(u).filter(l => l.decision && l.decision.by && l.approval !== 'Pending Approval').sort((a, b) => b.decision.at.localeCompare(a.decision.at)).slice(0, 5);
    let h = pageH(u.role === 'teamlead' ? 'Pending Approval Queue' : 'Pending Approvals', u.role === 'teamlead' ? 'Leads submitted by coordinators in your team. You can see the full lead before deciding.' : 'Leads awaiting a Team Lead decision, across both teams. Full details are visible to you.');
    h += `<div class="card">${list.length ? list.map(l => { const c = G.primaryContact(l); return `<div class="msg"><div class="body"><div class="row wrap"><button class="lnk" style="font-size:15px" data-a="slOpenLead" data-id="${l.id}">${esc(l.company)} / ${esc(G.deptName(l.dept))}</button><span class="mono xs muted">${l.id}</span>${G.statusBadge(l.status)}</div><div class="small muted">Submitted by ${nm(l.ownerId)} (${esc(G.teamName(G.leadTeam(l)))}) on ${day(l.submittedAt || l.createdAt)}${u.role !== 'teamlead' ? '. Decision with ' + nm((G.tlOf(G.leadTeam(l)) || {}).id) : ''}</div><div class="small mt8" style="margin-top:6px">${esc(l.summary)}</div><div class="small muted" style="margin-top:4px">Recruiter: ${c ? esc(c.name) + ', ' + esc(c.title) + ', ' + esc(c.email) : 'none'}${l.notes.length ? ' &middot; ' + l.notes.length + ' internal note' + (l.notes.length > 1 ? 's' : '') : ''}</div></div><div class="row wrap" style="align-self:center"><button class="btn sm" data-a="slOpenLead" data-id="${l.id}">Review full lead</button>${G.canDecideLead(l, u) ? `<button class="btn sm danger" data-a="slDecide" data-id="${l.id}" data-kind="reject">Reject</button><button class="btn sm" data-a="slDecide" data-id="${l.id}" data-kind="return">Return</button><button class="btn sm green" data-a="slApproveLead" data-id="${l.id}">Approve</button>` : ''}</div></div>`; }).join('') : G.empty('Nothing waiting', 'Submitted leads show up here for a decision.')}</div>`;
    if (decided.length) h += `<div class="card mt16"><div class="card-h"><h3>Recently decided</h3></div>${decided.map(l => `<div class="msg"><div class="body"><button class="lnk" data-a="slOpenLead" data-id="${l.id}">${esc(G.leadLabel(l))}</button> ${G.approvalBadge(l.approval)} <span class="muted small">by ${nm(l.decision.by)}, ${day(l.decision.at)}</span>${l.decision.reason ? `<div class="small muted">${esc(l.decision.reason)}</div>` : ''}</div></div>`).join('')}</div>`;
    return h;
  }

  /* ---------- Conversion queue (Team Lead) ---------- */
  const convCard = (u) => (l) => `<div class="msg"><div class="body"><button class="lnk" data-a="slOpenLead" data-id="${l.id}">${esc(G.leadLabel(l))}</button> <span class="muted small">requested by ${nm(l.ownerId)} on ${day(l.conv.requestedAt)}</span><div class="small" style="margin-top:4px">Roles: <b>${esc(l.conv.roles)}</b>. Openings: <b>${esc(l.conv.openings)}</b>.${l.conv.timeline ? ' Timeline: ' + esc(l.conv.timeline) + '.' : ''}</div>${l.conv.note ? `<div class="small muted">${esc(l.conv.note)}</div>` : ''}</div><div class="row wrap"><button class="btn sm" data-a="slOpenLead" data-id="${l.id}">Review lead</button>${G.canConvert(l, u) ? `<button class="btn sm green" data-a="slConvert" data-id="${l.id}">Convert to opportunity</button>` : ''}</div></div>`;
  function conversions(u) {
    const vis = G.visibleLeads(u), req = vis.filter(l => l.approval === 'Approved' && l.conv.state === 'requested'), ready = vis.filter(l => l.approval === 'Approved' && l.conv.state === 'none' && l.status === 'Participation Confirmed'), done = vis.filter(l => l.conv.state === 'converted').sort((a, b) => b.conv.convertedAt.localeCompare(a.conv.convertedAt));
    let h = pageH('Conversion Queue', 'You are the conversion authority for ' + esc(G.teamName(u.teamId)) + '. Review the lead and its full history, then convert it to an opportunity.');
    h += `<div class="card"><div class="card-h"><h3>Requested by coordinators (${req.length})</h3></div>${req.length ? req.map(convCard(u)).join('') : G.empty('No conversion requests', 'Coordinators can request conversion after the company confirms participation.')}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Participation confirmed, no request yet (${ready.length})</h3><span class="small muted">You can initiate conversion yourself</span></div>${ready.length ? ready.map(l => `<div class="msg"><div class="body"><button class="lnk" data-a="slOpenLead" data-id="${l.id}">${esc(G.leadLabel(l))}</button> <span class="muted small">owned by ${nm(l.ownerId)}</span></div><div class="row"><button class="btn sm" data-a="slOpenLead" data-id="${l.id}">Review lead</button>${G.canConvert(l, u) ? `<button class="btn sm green" data-a="slConvert" data-id="${l.id}">Initiate conversion</button>` : ''}</div></div>`).join('') : G.empty('None', 'Leads where the company has confirmed participation show up here.')}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Converted (${done.length})</h3></div>${done.length ? done.map(l => `<div class="msg"><div class="body"><button class="lnk" data-a="slOpenLead" data-id="${l.id}">${esc(G.leadLabel(l))}</button> <span class="muted small">converted ${day(l.conv.convertedAt)} to <button class="lnk" data-a="slOpenOpp" data-id="${l.conv.oppId}">${esc(l.conv.oppId)}</button></span></div>${G.oppBadge((G.opp(l.conv.oppId) || {}).status)}</div>`).join('') : G.empty('Nothing converted yet', '')}</div>`;
    return h;
  }

  /* ---------- Convert to opportunity / edit opportunity ---------- */
  const oppDefaults = (mode, l, o) => o ? { mode: 'edit', id: o.id, title: o.title, jd: o.jd, type: o.type, ctc: o.ctc, openings: String(o.openings || ''), location: o.location, deadline: o.deadline, depts: o.criteria.depts.slice(), courses: o.criteria.courses.slice(), minCgpa: String(o.criteria.minCgpa), class10: String(o.criteria.class10), class12: String(o.criteria.class12), maxBacklogs: String(o.criteria.maxBacklogs), maxHist: String(o.criteria.maxHist), gradYear: String(o.criteria.gradYear), skills: o.criteria.skills.join(', '), additional: o.criteria.additional, err: '' }
    : { mode: 'convert', id: l.id, title: l.conv.roles || '', jd: '', type: 'Full-time', ctc: '', openings: l.conv.openings || '', location: l.hq || '', deadline: '', depts: [l.dept], courses: [], minCgpa: '', class10: '', class12: '', maxBacklogs: '', maxHist: '', gradYear: '2027', skills: '', additional: '', err: '' };
  G.oppDefaults = oppDefaults;
  function oppForm(u) {
    const s = U(); let l = null, o = null;
    if (s.view === 'oppForm' && s.id) {
      if (s.id.startsWith('OPP-')) { o = G.opp(s.id); if (!o || !G.canEditOpp(o, u)) return notFound(); l = G.oppLead(o); } else { l = G.lead(s.id); if (!l || !G.canSeeLead(l, u)) return notFound(); }
    }
    if (!o && !G.canConvert(l, u)) return pageH('Convert to opportunity', '') + G.empty('This lead is not ready for conversion', G.convReady(l).join(' ') || 'You do not have the permission to convert leads.', `<button class="btn" data-a="slOpenLead" data-id="${l.id}">Back to lead</button>`);
    if (!s.form || s.form.mode === 'lead' || s.form.id !== (o ? o.id : l.id)) s.form = oppDefaults(o ? 'edit' : 'convert', l, o);
    const f = s.form, crit = G.criteriaFromForm(f), match = G.eligibleStudents({ criteria: crit }), miss = G.oppMissing(f), ow = G.user(l.ownerId), cf = l.confirmation, conf = cf ? (l.contacts.find(c => c.id === cf.contactId) || { name: '-' }) : null;
    const crumbs = `<button class="lnk" data-a="slNav" data-view="${o ? 'opps' : 'conversions'}">${o ? 'Team Opportunities' : 'Conversion Queue'}</button> / ${o ? o.id : l.id}`;
    let h = pageH(o ? 'Edit opportunity ' + o.id : 'Convert to opportunity', esc(G.leadLabel(l)) + ' owned by ' + esc(ow.name), `<button class="btn" data-a="${o ? 'slOpenOpp' : 'slOpenLead'}" data-id="${o ? o.id : l.id}">${G.icon('back')}Cancel</button>`, crumbs);
    if (o && o.status === 'Returned') h += `<div class="mb12">${G.alert('warn', `<div><b>Returned by ${nm(o.reviewedBy)}.</b> ${esc(o.reviewNote)}</div>`)}</div>`;
    if (f.err) h += `<div class="mb12" role="alert">${G.alert('err', `<div>${esc(f.err)}</div>`)}</div>`;
    h += `<div class="g-detail"><div class="col gap12">`;
    h += `<div class="card"><div class="card-h"><h3>Role details</h3><span class="tag-eng">${esc(l.company)} / ${esc(G.deptName(l.dept))}</span></div><div class="fgrid">${fld('Company', `<input class="input" disabled value="${esc(l.company)}" aria-label="Company">`)}${fld('Department', `<input class="input" disabled value="${esc(G.deptName(l.dept))}" aria-label="Department">`)}${fld('Job title', fin('title', f.title, { rr: true, aria: 'Job title' }))}${fld('Employment type', `<select class="select" data-set="form.type" aria-label="Employment type">${opts(G.EMP_TYPES, f.type)}</select>`)}${fld('Compensation', fin('ctc', f.ctc, { rr: true, ph: 'for example 7.0 LPA', aria: 'Compensation' }))}${fld('Number of openings', fin('openings', f.openings, { rr: true, type: 'number', min: 1, aria: 'Openings' }))}${fld('Location', fin('location', f.location, { rr: true, aria: 'Location' }))}${fld('Application deadline', fin('deadline', f.deadline, { type: 'date', aria: 'Deadline' }), f.deadline ? day(f.deadline) : 'dd MMM yyyy')}</div>${fld('Job description (JD)', `<textarea class="textarea" style="min-height:110px" data-set="form.jd" data-rr aria-label="Job description">${esc(f.jd)}</textarea>`)}</div>`;
    h += `<div class="card"><div class="card-h"><h3>Eligibility criteria</h3></div><div class="lbl mb8">Eligible departments</div><div class="row wrap mb12">${G.activeDepts().map(d => `<label class="chk chip"><input type="checkbox" ${f.depts.includes(d.id) ? 'checked' : ''} data-a="toggleArr" data-path="form.depts" data-v="${d.id}">${esc(d.name)}</label>`).join('')}</div>
      ${G.S.departments.filter(d => f.depts.includes(d.id)).map(d => `<div class="mb12"><div class="lbl mb8">${esc(d.name)} courses</div><div class="row wrap">${(d.courses || []).map(c => `<label class="chk chip"><input type="checkbox" ${f.courses.includes(c) ? 'checked' : ''} data-a="toggleArr" data-path="form.courses" data-v="${esc(c)}">${esc(c)}</label>`).join('')}</div></div>`).join('')}<div class="hint mb12">${crit.courses.length ? 'Only the selected courses are eligible.' : 'No course selected: every course in the chosen departments is eligible.'}</div>
      <div class="fgrid">${fld('Minimum CGPA', fin('minCgpa', f.minCgpa, { rr: true, type: 'number', step: '0.1', min: 0, aria: 'Minimum CGPA' }))}${fld('Graduation year', `<select class="select" data-set="form.gradYear" aria-label="Graduation year">${opts(['2027', '2028'], f.gradYear)}</select>`)}${fld('Class 10 minimum (%)', fin('class10', f.class10, { rr: true, type: 'number', min: 0, aria: 'Class 10 percentage' }))}${fld('Class 12 minimum (%)', fin('class12', f.class12, { rr: true, type: 'number', min: 0, aria: 'Class 12 percentage' }))}${fld('Maximum active backlogs', fin('maxBacklogs', f.maxBacklogs, { rr: true, type: 'number', min: 0, aria: 'Maximum active backlogs' }))}${fld('Maximum historical backlogs', fin('maxHist', f.maxHist, { rr: true, type: 'number', min: 0, aria: 'Maximum historical backlogs' }))}</div>
      ${fld('Required skills', fin('skills', f.skills, { rr: true, ph: 'Comma separated, for example Java, SQL, Communication', aria: 'Required skills' }), crit.skills.length ? crit.skills.map(k => esc(k)).join(' &middot; ') : 'Shown to students. Skills do not block applications.')}${fld('Additional eligibility criteria (optional)', `<textarea class="textarea" data-set="form.additional" aria-label="Additional eligibility criteria" placeholder="For example internship experience, relocation, gender-neutral shift timings">${esc(f.additional)}</textarea>`)}</div>`;
    h += `<div class="row end"><button class="btn" data-a="slSaveOpp" data-submit="0">${o ? 'Save draft' : 'Convert and save as draft'}</button><button class="btn green" data-a="slSaveOpp" data-submit="1">${o ? 'Submit for leadership review' : 'Convert and submit for leadership review'}</button></div></div>`;
    /* right column: completeness and lead review */
    h += `<div class="col gap12"><div class="card"><div class="card-h"><h3>Completeness</h3>${miss.length ? G.badge(miss.length + ' missing', 'amber') : G.badge('Complete', 'green')}</div>${miss.length ? `<ul class="small" style="margin:0;padding-left:18px;line-height:1.7">${miss.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<div class="small">All required details are filled in. It can be submitted for leadership review.</div>'}<div class="mt12 small"><b>${match.length} of ${G.S.students.length}</b> students would be eligible</div>${G.bar(match.length / G.S.students.length * 100, true)}<div class="xs muted mt8">${match.length ? match.map(x => esc(x.name)).join(', ') : 'No student matches these criteria.'}</div></div>`;
    h += `<div class="card"><div class="card-h"><h3>Lead review</h3><button class="btn sm ghost" data-a="slOpenLead" data-id="${l.id}">Open full lead</button></div><dl class="kv" style="grid-template-columns:100px 1fr"><dt>Lead</dt><dd class="mono">${l.id}</dd><dt>Status</dt><dd>${G.statusBadge(l.status)}</dd><dt>Recruiter</dt><dd>${l.contacts.map(c => esc(c.name) + ', ' + esc(c.email)).join('<br>') || '-'}</dd>${cf ? `<dt>Confirmed</dt><dd>${day(cf.date)} by ${esc(conf.name)}</dd>` : ''}${l.conv.state === 'requested' ? `<dt>Request</dt><dd>${esc(l.conv.roles)}, ${esc(l.conv.openings)} openings${l.conv.timeline ? ', ' + esc(l.conv.timeline) : ''}</dd>` : ''}</dl>${cf ? `<div class="small mt8">${esc(cf.text)}</div>` : ''}</div>
      <div class="card"><div class="card-h"><h3>Engagement history</h3></div>${G.timeline(l).slice(0, 6).map(a => `<div class="msg"><div class="body"><span class="xs muted">${G.fmtDT(a.at)}</span> <b class="xs">${a.type === 'System' ? 'System' : nm(a.by) + ', ' + esc(a.type)}</b><div class="small ${a.type === 'System' ? 'muted' : ''}">${esc(a.text)}</div></div></div>`).join('')}${l.notes.length ? `<div class="lbl mt12 mb8">Internal notes</div>${l.notes.map(n => `<div class="small mb8"><b>${nm(n.by)}:</b> ${esc(n.text)}</div>`).join('')}` : ''}</div></div></div>`;
    return h;
  }

  /* ---------- Opportunities ---------- */
  function opps(u) {
    const all = G.visibleOpps(u), t = U().f.opp.tab, tabs = ['all', 'Draft', 'Pending Review', 'Returned', 'Published'];
    const list = all.filter(o => t === 'all' || o.status === t).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const title = u.role === 'coordinator' ? 'My Opportunities' : (u.role === 'teamlead' ? 'Team Opportunities' : 'Converted Opportunities');
    const sub = u.role === 'coordinator' ? 'Opportunities created by your Team Lead from your leads.' : (u.role === 'teamlead' ? 'Opportunities you converted from ' + esc(G.teamName(u.teamId)) + ' leads. Complete the details and submit them for leadership review.' : 'Every lead converted into an opportunity, across both teams.');
    let h = pageH(title, sub);
    h += `<div class="tabs mb12">${tabs.map(k => `<button class="${t === k ? 'on' : ''}" data-a="setVal" data-path="f.opp.tab" data-v="${k}">${k === 'all' ? 'All' : (k === 'Returned' ? 'Returned' : k)} (${k === 'all' ? all.length : all.filter(o => o.status === k).length})</button>`).join('')}</div>`;
    return h + (list.length ? oppTable(list, u) : G.empty('No opportunities here', u.role === 'coordinator' ? 'When your Team Lead converts one of your leads, the opportunity appears here.' : 'Opportunities appear here after a lead is converted.'));
  }

  function opp(u) {
    const o = G.opp(U().id); if (!o || !G.canSeeOpp(o, u)) return notFound();
    const l = G.oppLead(o), el = G.eligibleStudents(o), apps = G.S.applications.filter(a => a.oppId === o.id), c = o.criteria;
    const crumbs = `<button class="lnk" data-a="slNav" data-view="opps">${u.role === 'coordinator' ? 'My Opportunities' : (u.role === 'teamlead' ? 'Team Opportunities' : 'Converted Opportunities')}</button> / ${o.id}`;
    let act = `<button class="btn" data-a="slNav" data-view="opps">${G.icon('back')}Back</button>`;
    if (G.canEditOpp(o, u)) act += `<button class="btn" data-a="slEditOpp" data-id="${o.id}">${o.status === 'Draft' ? 'Complete details' : 'Edit'}</button>${G.oppMissing({ title: o.title, jd: o.jd, type: o.type, ctc: o.ctc, openings: o.openings, location: o.location, deadline: o.deadline, depts: c.depts, minCgpa: c.minCgpa, class10: c.class10, class12: c.class12, maxBacklogs: c.maxBacklogs, maxHist: c.maxHist, gradYear: c.gradYear, skills: c.skills.join(',') }).length ? '' : `<button class="btn primary" data-a="slSubmitOpp" data-id="${o.id}">Submit for leadership review</button>`}`;
    if (G.canReviewOpp(o, u)) act += `<button class="btn danger" data-a="slOppReturn" data-id="${o.id}">Return with reason</button><button class="btn green" data-a="slPublish" data-id="${o.id}">Approve and publish</button>`;
    let h = pageH(esc(o.title) + ' ' + G.oppBadge(o.status), esc(o.company) + ' / ' + esc(G.deptName(o.dept)) + ' <span class="mono">' + o.id + '</span>', act, crumbs);
    const idx = { 'Draft': 0, 'Returned': 0, 'Pending Review': 1, 'Published': 2 }[o.status];
    const stp = [['Converted', 'By ' + G.uname(o.createdBy), day(o.createdAt)], ['Leadership review', o.status === 'Pending Review' ? 'Waiting for Manager or Super Admin' : (o.reviewedBy ? 'Reviewed by ' + G.uname(o.reviewedBy) : 'Not submitted yet'), o.submittedAt ? day(o.submittedAt) : ''], ['Published', o.status === 'Published' ? 'Visible to eligible students' : 'Not visible to students', o.status === 'Published' ? day(o.reviewedAt) : '']];
    h += `<div class="card"><div class="time">${stp.map((x, i) => `<div class="${i < idx || (i === 2 && idx === 2) ? 'on' : (i === idx ? 'cur' : '')}"><b>${x[0]}</b><div class="xs">${esc(x[1])}</div><div class="xs">${x[2]}</div></div>`).join('')}</div>${o.status === 'Returned' ? `<div class="mt12">${G.alert('warn', `<div><b>Returned by ${nm(o.reviewedBy)}.</b> ${esc(o.reviewNote)}</div>`)}</div>` : ''}${o.status === 'Published' ? `<div class="mt12">${G.alert('ok', `<div>Published. ${el.length} of ${G.S.students.length} students currently meet the criteria and can see it in the Student Portal.</div>`)}</div>` : `<div class="mt12">${G.alert('info', `<div>Not visible to students. Only approved opportunities are published to the Student Portal.</div>`)}</div>`}</div>`;
    h += `<div class="two mt16"><div class="card"><div class="card-h"><h3>Role details</h3></div><dl class="kv"><dt>Employment type</dt><dd>${esc(o.type)}</dd><dt>Location</dt><dd>${esc(o.location) || '-'}</dd><dt>Compensation</dt><dd>${esc(o.ctc) || '-'}</dd><dt>Openings</dt><dd>${o.openings || '-'}</dd><dt>Deadline</dt><dd>${o.deadline ? day(o.deadline) : '-'}</dd><dt>Source lead</dt><dd>${l && G.canSeeLead(l, u) ? `<button class="lnk" data-a="slOpenLead" data-id="${l.id}">${esc(G.leadLabel(l))}</button>` : '-'}</dd><dt>Lead owner</dt><dd>${l ? nm(l.ownerId) : '-'}</dd><dt>Converted by</dt><dd>${nm(o.createdBy)}</dd></dl><div class="lbl mt16 mb8">Job description</div><p class="small" style="margin:0">${esc(o.jd) || '<span class="muted">Not written yet.</span>'}</p></div>
      <div class="card"><div class="card-h"><h3>Eligibility criteria</h3></div><dl class="kv"><dt>Departments</dt><dd>${c.depts.map(G.deptName).join(', ')}</dd><dt>Courses</dt><dd>${c.courses.length ? esc(c.courses.join(', ')) : 'All courses in these departments'}</dd><dt>Minimum CGPA</dt><dd>${(+c.minCgpa).toFixed(1)}</dd><dt>Class 10</dt><dd>${c.class10}% minimum</dd><dt>Class 12</dt><dd>${c.class12}% minimum</dd><dt>Active backlogs</dt><dd>Maximum ${c.maxBacklogs}</dd><dt>Historical backlogs</dt><dd>Maximum ${c.maxHist}</dd><dt>Graduation year</dt><dd>${c.gradYear}</dd><dt>Required skills</dt><dd>${c.skills.length ? c.skills.map(k => `<span class="chip">${esc(k)}</span>`).join(' ') : '-'}</dd><dt>Additional</dt><dd>${esc(c.additional) || '-'}</dd></dl><div class="mt12 small"><b>${el.length} of ${G.S.students.length}</b> students match</div>${G.bar(el.length / G.S.students.length * 100, true)}<div class="small muted mt8">${el.length ? el.map(s => esc(s.name)).join(', ') : 'No students match yet. Consider relaxing the criteria.'}</div></div></div>`;
    if (o.status === 'Published') {
      h += `<div class="card mt16"><div class="card-h"><h3>Applicants (${apps.length})</h3><span class="small muted">Stage changes appear in the student's My Applications</span></div>${apps.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Student</th><th>Course</th><th>CGPA</th><th>Applied</th><th>Status</th><th></th></tr></thead><tbody>${apps.map(a => { const s = G.student(a.studentId); return `<tr><td><b>${esc(s.name)}</b><div class="xs muted mono">${s.id}</div></td><td class="small">${esc(s.course)}</td><td>${s.cgpa.toFixed(1)}</td><td>${day(a.date)}</td><td>${G.appBadge(a)}</td><td>${a.outcome === 'active' && G.canManageApps(o, u) ? `<div class="row"><button class="btn sm" data-a="slAdvance" data-id="${a.id}">Advance stage</button><button class="btn sm danger" data-a="slRejectApp" data-id="${a.id}">Not selected</button></div>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : G.empty('No applications yet', 'Students who apply in the portal will be listed here.')}</div>`;
    }
    return h;
  }

  /* ---------- Manager: opportunity review, teams, department progress ---------- */
  function oppReview(u) {
    const q = G.S.opportunities.filter(o => o.status === 'Pending Review'), done = G.S.opportunities.filter(o => o.reviewedAt).sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt)).slice(0, 6);
    let h = pageH('Opportunity Review', 'Opportunities converted by Team Leads. Approved opportunities are published to the Student Portal.');
    h += `<div class="card"><div class="card-h"><h3>Awaiting review (${q.length})</h3></div>${reviewCards(u, q)}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Recently reviewed</h3></div>${done.length ? done.map(o => `<div class="msg"><div class="body"><button class="lnk" data-a="slOpenOpp" data-id="${o.id}">${esc(o.company)}: ${esc(o.title)}</button> ${G.oppBadge(o.status)} <span class="muted small">by ${nm(o.reviewedBy)}, ${day(o.reviewedAt)}</span></div></div>`).join('') : G.empty('No reviews yet', '')}</div>`;
    return h;
  }
  function teams(u) {
    const s = U(), t = G.team(s.teamTab) || G.S.teams[0], tl = t.leadId ? G.user(t.leadId) : null, co = G.S.users.filter(x => x.role === 'coordinator' && x.teamId === t.id), L = G.visibleLeads(u).filter(l => G.leadTeam(l) === t.id), O = G.visibleOpps(u).filter(o => G.oppTeam(o) === t.id);
    let h = pageH('Team 1 and Team 2', 'Each team, its coordinators and every lead with full details.');
    h += `<div class="tabs mb12">${G.S.teams.map(x => `<button class="${x.id === t.id ? 'on' : ''}" data-a="setVal" data-path="teamTab" data-v="${x.id}">${esc(x.name)} (${G.visibleLeads(u).filter(l => G.leadTeam(l) === x.id).length} leads)</button>`).join('')}</div>`;
    h += `<div class="grid c4">${G.tile('Team Lead', tl ? esc(tl.name) : 'None', t.note)}${G.tile('Leads', L.length, L.filter(l => l.approval === 'Pending Approval').length + ' awaiting approval')}${G.tile('Conversion requests', L.filter(l => l.conv.state === 'requested').length)}${G.tile('Opportunities', O.length, O.filter(o => o.status === 'Published').length + ' published')}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>Coordinators</h3></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Coordinator</th><th>Leads</th><th>Awaiting approval</th><th>Active</th><th>Confirmed</th><th>Converted</th></tr></thead><tbody>${co.map(c => { const m = L.filter(l => l.ownerId === c.id); return `<tr><td><div class="row">${G.avatar(c.name)}${esc(c.name)}</div></td><td>${m.length}</td><td>${m.filter(l => l.approval === 'Pending Approval').length}</td><td>${m.filter(l => l.approval === 'Approved' && l.status !== 'Converted').length}</td><td>${m.filter(l => l.status === 'Participation Confirmed').length}</td><td>${m.filter(l => l.status === 'Converted').length}</td></tr>`; }).join('')}</tbody></table></div></div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>${esc(t.name)} leads, full details</h3></div>${leadTable(L, 'wide', G.empty('No leads in this team', ''))}</div>`;
    h += `<div class="card mt16"><div class="card-h"><h3>${esc(t.name)} opportunities</h3></div>${oppTable(O, u, G.empty('No opportunities yet', ''))}</div>`;
    return h;
  }
  function dept(u) {
    const leads = G.visibleLeads(u), opps = G.visibleOpps(u);
    let h = pageH('Department-wise Progress', 'How leads move through approval, conversion and publication in each department.', `<button class="btn" data-a="slExport">Export summary</button>`);
    h += `<div class="card"><div class="card-h"><h3>Both teams</h3></div>${deptTable(leads, opps)}</div>`;
    h += `<div class="grid c2 mt16">${G.S.teams.map(t => `<div class="card"><div class="card-h"><h3>${esc(t.name)}</h3></div>${deptBars(leads.filter(l => G.leadTeam(l) === t.id))}</div>`).join('')}</div>`;
    return h;
  }

  /* ---------- Users and Teams (Super Admin) ---------- */
  function users(u) {
    if (!G.can('manageUsers', u)) return notFound();
    const un = G.S.users.filter(x => !x.teamId && x.role !== 'superadmin' && x.role !== 'manager');
    let h = pageH('Users and Teams', 'Quick team changes from Slack. Use the Admin Console for full configuration.', `<button class="btn primary" data-a="goAdmin" data-view="hierarchy">Open Admin Console</button>`);
    h += G.S.teams.map(t => { const co = G.S.users.filter(x => x.role === 'coordinator' && x.teamId === t.id); return `<div class="card mb12"><div class="card-h"><div><h3>${esc(t.name)}</h3><div class="small muted">${esc(t.note || '')}</div></div><button class="btn sm" data-a="slLead" data-id="${t.id}">Change Team Lead</button></div>
      <div class="row mb8">${t.leadId ? G.avatar(G.uname(t.leadId)) : ''}<div><b>${t.leadId ? nm(t.leadId) : 'No Team Lead'}</b><div class="xs muted">Team Lead</div></div></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Coordinator</th><th>Leads</th><th></th></tr></thead><tbody>${co.map(c => `<tr><td>${esc(c.name)}</td><td>${G.S.leads.filter(l => l.ownerId === c.id).length}</td><td><button class="btn sm" data-a="slMove" data-id="${c.id}">Move</button></td></tr>`).join('') || '<tr><td colspan="3" class="muted">No coordinators</td></tr>'}</tbody></table></div></div>`; }).join('');
    if (un.length) h += `<div class="card"><div class="card-h"><h3>Unassigned</h3></div>${un.map(x => `<div class="msg"><div class="body">${esc(x.name)} <span class="muted small">${esc(G.ROLES[x.role])}</span></div><button class="btn sm" data-a="slMove" data-id="${x.id}">Assign to team</button></div>`).join('')}</div>`;
    return h;
  }

  /* ---------- Search: same visibility rules as every other screen ---------- */
  function search(u) {
    const q = U().q.trim(), r = G.search(q, u), n = r.leads.length + r.opps.length;
    let h = pageH('Search results', q ? 'Results for "' + esc(q) + '". Search only covers records you are authorised to see.' : 'Type in the search bar above and press Enter.');
    if (!q) return h + G.empty('Nothing to search for', 'Search by company, department, recruiter, lead ID or opportunity.');
    if (!n) return h + G.empty('No results', 'Nothing you can access matches "' + q + '".');
    if (r.leads.length) h += `<div class="card"><div class="card-h"><h3>Leads (${r.leads.length})</h3></div>${leadTable(r.leads, u.role === 'coordinator' ? 'own' : 'wide')}</div>`;
    if (r.opps.length) h += `<div class="card mt16"><div class="card-h"><h3>Opportunities (${r.opps.length})</h3></div>${oppTable(r.opps, u)}</div>`;
    return h;
  }

  /* ---------- Messages and About ---------- */
  function messages(u) {
    const list = G.S.notifications.filter(n => n.userId === u.id);
    let h = pageH('Messages', 'Direct notifications from Placement Assistant', list.some(n => !n.read) ? `<button class="btn" data-a="slReadAll">Mark all as read</button>` : '');
    return h + (list.length ? `<div class="card">${list.map(n => `<div class="msg"><span class="avatar" style="background:#2B63D9">PA</span><div class="body"><span class="nm">Placement Assistant</span> <span class="app-tag">APP</span> <span class="xs muted">${G.fmtDT(n.at)}</span>${n.read ? '' : ' <span class="badge blue">New</span>'}<div>${esc(n.text)}</div>${n.link ? `<button class="btn sm mt8" data-a="slOpenNote" data-id="${n.id}">View record</button>` : ''}</div></div>`).join('')}</div>` : G.empty('No messages yet', 'Approval requests, decisions and student applications will be sent here.'));
  }
  function about() {
    return pageH('About this prototype', 'Placement Management Platform, Galgotias University') + `<div class="col gap12">${G.alert('warn', '<div><b>UI prototype only.</b> All data is fictional and stored in this browser. Nothing here is connected to Slack, a backend or a database.</div>')}
      <div class="card"><h3 class="mb8">Lead lifecycle</h3><ol class="small" style="margin:0;padding-left:18px;line-height:1.8"><li>A coordinator creates a lead and submits it to their Team Lead.</li><li>The Team Lead sees the full lead and approves, rejects with a reason, or returns it for modification.</li><li>After approval the coordinator manages the lead privately: status, activities, notes and recruiter contacts.</li><li>When the company confirms participation, the coordinator requests conversion. Coordinators cannot convert on their own.</li><li>The Team Lead reviews the full history and converts the lead to an opportunity, completing every required field.</li><li>The Placement Manager or Super Admin reviews the opportunity. Only approved opportunities reach the Student Portal.</li></ol></div>
      <div class="card"><h3 class="mb8">Who sees a lead</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Role</th><th>Sees</th><th>Can do</th></tr></thead><tbody>
      <tr><td><b>Coordinator</b></td><td>Own leads only</td><td>Create, submit, manage after approval, request conversion</td></tr><tr><td><b>Team Lead</b></td><td>Own team's leads, in full</td><td>Approve, reject, return, convert, complete opportunities</td></tr>
      <tr><td><b>Placement Manager</b></td><td>Both teams, in full, including pending</td><td>Review and publish opportunities, reports</td></tr><tr><td><b>Super Admin</b></td><td>Everything</td><td>Users, hierarchy, permissions, departments, audit, plus any role action</td></tr></tbody></table></div></div>
      <div class="card"><h3 class="mb8">Questions for the placement team to confirm</h3><ol class="small" style="margin:0;padding-left:18px;line-height:1.7">${G.OPEN_QUESTIONS.map(q => `<li>${esc(q)}</li>`).join('')}</ol></div></div>`;
  }
  G.OPEN_QUESTIONS = ['Duplicate checks need to know a lead exists even when it is private. The prototype tells a coordinator only that an active lead exists for that company and department, with no owner, team or status. Is that acceptable, or should the Team Lead resolve duplicates after submission instead?', 'If a lead is rejected, can another coordinator raise the same company and department later? The prototype allows it.', 'If a Team Lead is on leave, who approves leads and converts opportunities: the Manager, a deputy, or the Super Admin? The prototype lets the Super Admin act.', 'Should a Team Lead be able to create leads personally, or reassign a lead to another coordinator in the team?', 'Should the Manager only view leads, or also add internal notes?', 'Which roles review opportunities: Manager only, or Manager and designated senior leaders? The permission is configurable in the Admin Console.', 'Where do student academic details (Class 10, Class 12, backlogs) come from: the university record, or entered by students?'];
})(window.GU);

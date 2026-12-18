/* Slack Placement Assistant: modals and actions */
(function (G) {
  'use strict';
  const esc = G.esc, U = () => G.ui.slack, me = () => G.me(), opts = G.opts, A = G.A, St = G.store;
  const D = () => U().modal.data;
  const field = (label, inner, hint) => `<div class="field"><label>${label}</label>${inner}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  const inp = (path, val, o) => { o = o || {}; return `<input class="input" ${o.type ? `type="${o.type}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} data-set="modal.data.${path}" ${o.rr ? 'data-rr' : ''} aria-label="${esc(o.aria || path)}" value="${esc(val == null ? '' : val)}" ${o.min != null ? `min="${o.min}"` : ''}>`; };
  const area = (path, val, aria, ph) => `<textarea class="textarea" data-set="modal.data.${path}" aria-label="${esc(aria)}" ${ph ? `placeholder="${esc(ph)}"` : ''}>${esc(val)}</textarea>`;
  const errBox = (d) => d.err ? `<div class="mb12" role="alert">${G.alert('err', `<div>${esc(d.err)}</div>`)}</div>` : '';
  const open = (type, data) => { U().modal = { type, data: Object.assign({ err: '' }, data) }; G.render(); };
  const cancel = `<button class="btn" data-a="closeModal">Cancel</button>`;
  const shortName = (p) => p.name.replace('Somya Sharma', 'Super Admin').replace('Manager Test', 'Manager').replace('Team Lead ', 'TL ').replace('Coordinator ', 'Coord ');

  G.slackModal = function (u) {
    const m = U().modal; const T = { decide, oppReturn, confirm, activity, outcome, contact, reqConv, lead, move, compare }[m.type];
    return T ? T(u) : '';
  };

  /* ---------- Lead decisions (Team Lead) ---------- */
  function decide() {
    const d = D(), l = G.lead(d.id), ret = d.kind === 'return';
    return G.modalHTML({ title: ret ? 'Return for modification' : 'Reject lead', body: errBox(d) + `<p style="margin-top:0"><b>${esc(G.leadLabel(l))}</b> <span class="mono muted">${l.id}</span><br><span class="small muted">Owned by ${esc(G.uname(l.ownerId))}</span></p>` + field(ret ? 'What should the coordinator change?' : 'Reason for rejection', area('reason', d.reason, 'Reason')) + `<div class="small muted">${ret ? 'The lead goes back to the coordinator, who can edit it and submit it again.' : 'The coordinator is notified with your reason. A rejected lead does not block the same company later.'}</div>`, footer: cancel + `<button class="btn ${ret ? 'primary' : 'danger'}" data-a="slDoDecide">${ret ? 'Return to coordinator' : 'Reject lead'}</button>` });
  }
  A.slDecide = (d) => open('decide', { id: d.id, kind: d.kind, reason: '' });
  A.slDoDecide = () => { const m = D(), r = (m.kind === 'return' ? St.returnLead : St.rejectLead)(m.id, m.reason, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast(m.kind === 'return' ? 'Returned to the coordinator with your note.' : 'Lead rejected. The coordinator was notified.', { kind: 'ok' }); U().modal = null; G.render(); };
  A.slApproveLead = (d) => { const l = G.lead(d.id), r = St.approveLead(d.id, me()); if (!r.ok) { G.toast(r.error, { kind: 'err' }); return; } G.toast('Approved. ' + G.uname(l.ownerId) + ' can now manage ' + G.leadLabel(l) + ' in their private workspace.', { kind: 'ok' }); G.render(); };

  /* ---------- Coordinator work on an approved lead ---------- */
  function confirm() {
    const d = D(), l = G.lead(d.id);
    return G.modalHTML({ title: 'Record company confirmation', body: errBox(d) + `<p style="margin-top:0" class="small muted">Record that <b>${esc(l.company)}</b> has agreed to participate. This sets the status to Participation Confirmed and lets you request conversion.</p><div class="fgrid">${field('Date confirmed', inp('date', d.date, { type: 'date', aria: 'Date confirmed' }), d.date ? G.fmtDate(d.date) : 'dd MMM yyyy')}${field('Confirmed by', `<select class="select" data-set="modal.data.contactId" aria-label="Confirmed by">${opts(l.contacts.map(c => [c.id, c.name]), d.contactId, 'Select recruiter')}</select>`)}${field('Mode', `<select class="select" data-set="modal.data.mode" aria-label="Mode">${opts(['Email', 'Call', 'Meeting', 'Message'], d.mode)}</select>`)}</div>` + field('What did they confirm?', area('text', d.text, 'Confirmation details', 'Roles, number of openings, expected drive timeline')), footer: cancel + `<button class="btn primary" data-a="slDoConfirm">Record confirmation</button>` });
  }
  A.slConfirm = (d) => { const l = G.lead(d.id); open('confirm', { id: d.id, date: G.today(), contactId: l.contacts[0] ? l.contacts[0].id : '', mode: 'Email', text: '' }); };
  A.slDoConfirm = () => { const m = D(), r = St.recordConfirmation(m.id, m, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Confirmation recorded. You can now request conversion.', { kind: 'ok' }); U().modal = null; G.render(); };
  A.slSetStatus = (d) => { if (d.value === 'Participation Confirmed') { A.slConfirm({ id: d.id }); return; } const r = St.setLeadStatus(d.id, d.value, me()); if (!r.ok) G.toast(r.error, { kind: 'err' }); else G.toast('Status updated to ' + d.value + '.', { kind: 'ok' }); G.render(); };

  function activity() { const d = D(); return G.modalHTML({ title: 'Log activity', body: errBox(d) + field('Type', `<select class="select" data-set="modal.data.type" aria-label="Type">${opts(G.ACTIVITY_TYPES, d.type)}</select>`) + field('What happened?', area('text', d.text, 'Activity details')), footer: cancel + `<button class="btn primary" data-a="slDoActivity">Save activity</button>` }); }
  A.slActivity = (d) => open('activity', { id: d.id, type: 'Call', text: '' });
  A.slDoActivity = () => { const m = D(), r = St.addActivity(m.id, m, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Activity logged.', { kind: 'ok' }); U().modal = null; G.render(); };
  function outcome() { const d = D(); return G.modalHTML({ title: 'Add outcome', body: errBox(d) + field('Outcome or progress', area('text', d.text, 'Outcome', 'For example headcount confirmed, drive date fixed, JD received')), footer: cancel + `<button class="btn primary" data-a="slDoOutcome">Save outcome</button>` }); }
  A.slOutcome = (d) => open('outcome', { id: d.id, text: '' });
  A.slDoOutcome = () => { const m = D(), r = St.addOutcome(m.id, m.text, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Outcome recorded.', { kind: 'ok' }); U().modal = null; G.render(); };
  function contact() { const d = D(); return G.modalHTML({ title: 'Add recruiter contact', body: errBox(d) + `<div class="fgrid">${field('Name', inp('name', d.name, { aria: 'Name' }))}${field('Title', inp('title', d.title, { aria: 'Title' }))}${field('Email', inp('email', d.email, { aria: 'Email' }))}${field('Phone', inp('phone', d.phone, { aria: 'Phone' }))}</div>`, footer: cancel + `<button class="btn primary" data-a="slDoContact">Save contact</button>` }); }
  A.slAddContact = (d) => open('contact', { id: d.id, name: '', title: '', email: '', phone: '' });
  A.slDoContact = () => { const m = D(), r = St.addContact(m.id, m, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Recruiter contact added.', { kind: 'ok' }); U().modal = null; G.render(); };

  function reqConv() {
    const d = D(), l = G.lead(d.id), miss = G.convReady(l), tl = G.tlOf(G.leadTeam(l));
    return G.modalHTML({ title: 'Request conversion', body: errBox(d) + `<p style="margin-top:0"><b>${esc(G.leadLabel(l))}</b> <span class="mono muted">${l.id}</span><br><span class="small muted">You cannot convert a lead yourself. ${esc(tl ? tl.name : 'Your Team Lead')} reviews the full history and converts it.</span></p>
      <div class="mb12">${miss.length ? G.alert('warn', `<div><b>Not ready yet.</b><ul style="margin:6px 0 0;padding-left:18px">${miss.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`) : G.alert('ok', `<div><b>Ready.</b> The lead is approved and the company confirmed on ${G.fmtDate(l.confirmation.date)}.</div>`)}</div>` +
      `<div class="fgrid">${field('Roles the company will hire for', inp('roles', d.roles, { aria: 'Roles' }))}${field('Expected openings', inp('openings', d.openings, { type: 'number', min: 1, aria: 'Openings' }))}</div>` + field('Expected timeline', inp('timeline', d.timeline, { aria: 'Timeline', ph: 'For example drive in the last week of January' })) + field('Note for the Team Lead (optional)', area('note', d.note, 'Note')),
      footer: cancel + `<button class="btn primary" data-a="slDoReqConv" ${miss.length ? 'disabled' : ''}>Send conversion request</button>` });
  }
  A.slReqConv = (d) => open('reqConv', { id: d.id, roles: '', openings: '', timeline: '', note: '' });
  A.slDoReqConv = () => { const m = D(), l = G.lead(m.id), r = St.requestConversion(m.id, m, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Conversion requested. ' + G.uname((G.tlOf(G.leadTeam(l)) || {}).id) + ' has been notified.', { kind: 'ok' }); U().modal = null; G.render(); };

  /* ---------- Opportunity review ---------- */
  function oppReturn() { const d = D(), o = G.opp(d.id); return G.modalHTML({ title: 'Return opportunity', body: errBox(d) + `<p style="margin-top:0"><b>${esc(o.company)}: ${esc(o.title)}</b></p>` + field('What should the Team Lead change?', area('reason', d.reason, 'Reason')), footer: cancel + `<button class="btn danger" data-a="slDoOppReturn">Return to Team Lead</button>` }); }
  A.slOppReturn = (d) => open('oppReturn', { id: d.id, reason: '' });
  A.slDoOppReturn = () => { const m = D(), r = St.reviewReturn(m.id, m.reason, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Returned to the Team Lead with your note.', { kind: 'ok' }); U().modal = null; G.render(); };
  A.slPublish = (d) => { const r = St.reviewPublish(d.id, me()); if (!r.ok) { G.toast(r.error, { kind: 'err' }); return; } G.toast('Approved and published. ' + G.eligibleStudents(G.opp(d.id)).length + ' eligible students can now see it in the Student Portal.', { kind: 'ok' }); G.render(); };
  A.slSubmitOpp = (d) => { const r = St.submitOpp(d.id, me()); if (!r.ok) { G.toast(r.error, { kind: 'err' }); return; } G.toast('Submitted for leadership review. Reviewers were notified.', { kind: 'ok' }); G.render(); };
  A.slAdvance = (d) => { St.advance(d.id); G.toast('Application moved to the next stage. The student sees this in My Applications.', { kind: 'ok' }); G.render(); };
  A.slRejectApp = (d) => { St.rejectApp(d.id); G.toast('Application marked Not Selected.', { kind: 'ok' }); G.render(); };

  /* ---------- Team changes (Super Admin) ---------- */
  function lead() {
    const d = D(), t = G.team(d.id), c = G.S.users.filter(x => x.status === 'Active' && (x.role === 'teamlead' || x.role === 'coordinator') && x.id !== t.leadId);
    return G.modalHTML({ title: 'Change Team Lead: ' + t.name, body: errBox(d) + `<p style="margin-top:0" class="small muted">Current lead: <b>${t.leadId ? esc(G.uname(t.leadId)) : 'None'}</b>. The previous lead becomes unassigned. A coordinator can become Team Lead only after their open leads are transferred.</p>` + field('New Team Lead', `<select class="select" data-set="modal.data.userId" aria-label="New Team Lead">${opts(c.map(x => [x.id, x.name + ' (' + G.ROLES[x.role] + ')']), d.userId, 'Select user')}</select>`), footer: cancel + `<button class="btn primary" data-a="slDoLead">Save</button>` });
  }
  A.slLead = (d) => open('lead', { id: d.id, userId: '' });
  A.slDoLead = () => { const m = D(), r = St.setLead(m.id, m.userId, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Team Lead updated.', { kind: 'ok' }); U().modal = null; G.render(); };
  function move() {
    const d = D(), x = G.user(d.id), n = G.S.leads.filter(l => l.ownerId === x.id).length;
    return G.modalHTML({ title: 'Move ' + x.name, body: errBox(d) + field('Team', `<select class="select" data-set="modal.data.teamId" aria-label="Team">${opts(G.S.teams.map(t => [t.id, t.name]), d.teamId, 'Select team')}</select>`) + `<div class="small muted">${n} lead${n === 1 ? '' : 's'} owned by ${esc(x.name)} move with them. The new Team Lead will see them and the old Team Lead will not.</div>`, footer: cancel + `<button class="btn primary" data-a="slDoMove">Move</button>` });
  }
  A.slMove = (d) => open('move', { id: d.id, teamId: '' });
  A.slDoMove = () => { const m = D(); if (!m.teamId) { m.err = 'Select a team.'; G.render(); return; } const r = St.moveCoord(m.id, m.teamId, me()); if (!r.ok) { m.err = r.error; G.render(); return; } G.toast('Moved. Their leads moved with them.', { kind: 'ok' }); U().modal = null; G.render(); };

  /* ---------- Visibility check (prototype tool) ---------- */
  function compare() {
    const d = D(), P = G.S.users.filter(x => x.status === 'Active').slice().sort((a, b) => G.ROLE_ORDER.indexOf(a.role) - G.ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name)), cur = me(), all = G.S.leads;
    const tgt = G.lead(d.leadId) || all[all.length - 1];
    const yn = (v) => v ? '<span class="badge green">Yes</span>' : '<span class="badge gray">No</span>';
    const body = `<div class="mb12">${G.alert('warn', '<div><b>Prototype tool.</b> This panel can see every record so you can verify the privacy rules. The real product never shows it to users.</div>')}</div>
      <div class="fgrid">${field('Search term to test', inp('q', d.q, { rr: true, aria: 'Search term' }))}${field('Record to open directly by ID', `<select class="select" data-set="modal.data.leadId" aria-label="Lead to open">${opts(all.map(l => [l.id, l.id + ' ' + G.leadLabel(l) + ' (' + G.uname(l.ownerId) + ')']), tgt.id)}</select>`)}</div>
      <div class="tbl-wrap"><table class="tbl mx"><thead><tr><th>Identity</th><th>Leads visible</th><th>Search "${esc(d.q)}"</th><th>Opens ${esc(tgt.id)}</th><th>Opportunities</th><th>Decides leads</th><th></th></tr></thead><tbody>${P.map(p => { const sr = G.search(d.q, p), okOpen = G.canSeeLead(tgt, p); return `<tr><td><b>${esc(p.name)}</b><div class="xs muted">${esc(G.ROLES[p.role])}</div></td><td>${G.visibleLeads(p).length} of ${all.length}</td><td>${sr.leads.length + sr.opps.length}</td><td>${okOpen ? '<span class="badge green">Opens</span>' : '<span class="badge gray">Not found</span>'}</td><td>${G.visibleOpps(p).length}</td><td>${yn(G.can('approveLead', p))}</td><td>${p.id === cur.id ? '<span class="badge blue">Current</span>' : `<button class="btn sm" data-a="slAsUser" data-id="${p.id}">View as</button>`}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="lbl mt16 mb8">Which identities can see each lead</div>
      <div class="tbl-wrap"><table class="tbl mx"><thead><tr><th>Lead</th>${P.map(p => `<th>${esc(shortName(p))}</th>`).join('')}</tr></thead><tbody>${all.map(l => `<tr><td><b>${esc(l.id)}</b> ${esc(G.leadLabel(l))}<div class="xs muted">${esc(G.uname(l.ownerId))}, ${esc(G.approvalLabel(l.approval))}</div></td>${P.map(p => `<td>${G.canSeeLead(l, p) ? '<span class="badge green">Yes</span>' : '<span class="muted">-</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return G.modalHTML({ title: 'Visibility check', body, wide: true, footer: `<button class="btn" data-a="closeModal">Close</button>` });
  }
  A.slCompare = () => { const all = G.S.leads; open('compare', { q: 'EY', leadId: all.length ? all[all.length - 1].id : '' }); };
  A.slAsUser = (d) => A.slRole({ value: d.id });

  /* ---------- Navigation and misc actions ---------- */
  const go = (view, id) => G.nav(() => { const s = U(); s.view = view; s.id = id || null; s.tab = 'home'; s.modal = null; s.form = null; });
  A.slNav = (d) => go(d.view, d.id);
  A.slTab = (d) => G.nav(() => { U().tab = d.tab; U().modal = null; });
  A.slOpenLead = (d) => go('lead', d.id);
  A.slOpenOpp = (d) => go('opp', d.id);
  A.slEditLead = (d) => go('editLead', d.id);
  A.slEditOpp = (d) => go('oppForm', d.id);
  A.slConvert = (d) => go('oppForm', d.id);
  A.slSearch = () => go('search');
  A.slRole = (d) => {
    G.S.session.slackUserId = d.value; const u = me(), s = U();
    s.modal = null; s.form = null; s.f.leads = { q: '', dept: '', owner: '', approval: '', status: '', team: '' };
    if (!['lead', 'opp', 'search'].includes(s.view)) s.view = 'home';
    G.toast('Now viewing as ' + u.name + ' (' + G.roleLabel(u) + ').', { kind: 'ok' }); G.nav(() => { });
  };
  A.slClear = () => { U().f.leads = { q: '', dept: '', owner: '', approval: '', status: '', team: '' }; G.render(); };
  A.slPost = (d) => { const r = St.addNote(d.id, U().reply, me()); if (!r.ok) { G.toast(r.error, { kind: 'err' }); return; } U().reply = ''; G.render(); };
  A.slSubmitLead = (d) => { const r = St.submitLead(d.id, me()); if (!r.ok) { G.toast(r.error === 'duplicate' ? 'An active lead for this company and department already exists.' : r.error + ' Open Edit lead to fix it.', { kind: 'err' }); return; } G.toast('Submitted to ' + G.uname(G.tlOf(G.leadTeam(G.lead(d.id))).id) + ' for approval.', { kind: 'ok' }); G.render(); };
  A.slSaveLead = (d) => {
    const s = U(), f = s.form, u = me(), submit = d.submit === '1', r = f.id ? St.updateLead(f.id, f, u, submit) : St.createLead(f, u, submit);
    if (!r.ok) { f.err = r.error === 'duplicate' ? 'An active lead for this company and department already exists, so a duplicate cannot be created.' : r.error; G.toast(f.err, { kind: 'err' }); G.render(); return; }
    G.toast(submit ? 'Submitted to ' + G.uname(G.tlOf(u.teamId).id) + ' for approval.' : 'Saved as a draft. Submit it when you are ready.', { kind: 'ok' });
    G.nav(() => { s.view = 'lead'; s.id = r.lead.id; s.form = null; });
  };
  A.slSaveOpp = (d) => {
    const s = U(), f = s.form, u = me(), submit = d.submit === '1', r = f.mode === 'convert' ? St.convertLead(f.id, f, u, submit) : St.saveOpp(f.id, f, u, submit);
    if (!r.ok) { f.err = r.error; G.toast(r.error, { kind: 'err' }); G.render(); return; }
    G.toast(f.mode === 'convert' ? r.opp.id + ' created and ' + (submit ? 'submitted for leadership review.' : 'saved as a draft.') : (submit ? r.opp.id + ' submitted for leadership review.' : r.opp.id + ' saved.'), { kind: 'ok' });
    G.nav(() => { s.view = 'opp'; s.id = r.opp.id; s.form = null; });
  };
  A.slExport = () => G.toast('Prototype only: a real export would download a CSV or PDF report here.', { kind: 'ok' });
  A.slReadAll = () => { G.S.notifications.filter(n => n.userId === me().id).forEach(n => { n.read = true; }); G.render(); };
  A.slOpenNote = (d) => { const n = G.S.notifications.find(x => x.id === d.id); n.read = true; if (n.link) go(n.link[0], n.link[1]); else G.render(); };
  A.goAdmin = (d) => G.nav(() => { G.ui.app = 'admin'; G.ui.admin.view = d.view && d.view !== 'admin' ? d.view : 'overview'; G.ui.admin.preview = 'superadmin'; });
})(window.GU);

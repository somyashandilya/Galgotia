/* Guided demo scripts for reviewing the end-to-end workflows */
(function (G) {
  'use strict';
  const esc = G.esc, A = G.A, St = G.store;
  const slackAs = (uid, view, id, modal) => { G.S.session.slackUserId = uid; const s = G.ui.slack; G.ui.app = 'slack'; s.tab = 'home'; s.view = view || 'home'; s.id = id || null; s.modal = modal || null; s.form = null; s.q = ''; s.reply = ''; s.f.leads = { q: '', dept: '', owner: '', approval: '', status: '', team: '' }; G.ui.demoOpen = false; G.ui.scrollReset = true; };
  const studentAs = (sid, view, id) => { G.ui.app = 'student'; G.S.session.studentId = sid; const s = G.ui.student; s.view = view; s.id = id || null; s.modal = null; s.nav = false; G.ui.demoOpen = false; G.ui.scrollReset = true; };
  const adminAt = (view) => { G.ui.app = 'admin'; G.ui.admin.view = view; G.ui.admin.preview = 'superadmin'; G.ui.admin.modal = null; G.ui.demoOpen = false; G.ui.scrollReset = true; };

  /* The EY scenario. Each step button first completes any earlier steps that have not happened yet, so any step can be opened on its own. */
  const EY = { company: 'EY', industry: 'Professional Services', website: 'ey.com', hq: 'Gurugram', dept: 'law', source: 'Alumni referral', summary: 'EY GDS wants to hire legal and tax associates for its Gurugram practice from the 2027 Law batch. Contact came through an alumnus in the partner group.', status: 'In Discussion', cName: 'Ritu Malhotra', cTitle: 'Campus Hiring Lead', cEmail: 'ritu.malhotra@ey.example.com', cPhone: '+91 90000 55501', note: 'Alumni contact says the firm wants roughly six associates and will confirm after its internal headcount review.' };
  const OPP = { title: 'Legal and Tax Associate', jd: 'Support the tax and regulatory team on advisory engagements, contract reviews and compliance research for corporate clients.', type: 'Full-time', ctc: '9.0 LPA', openings: '6', location: 'Gurugram', deadline: '2027-01-31', depts: ['law'], courses: ['B.A. LL.B. (Hons)', 'BBA LL.B. (Hons)'], minCgpa: '6.5', class10: '70', class12: '70', maxBacklogs: '0', maxHist: '1', gradYear: '2027', skills: 'Legal Research, Contract Drafting', additional: 'Moot court or internship exposure is preferred.' };
  const eyLead = () => G.S.leads.find(l => l.company === 'EY' && l.dept === 'law' && l.approval !== 'Rejected');
  const done = [];
  function ensure(stage) {
    const A5 = G.user('u5'), TL = G.user('u3'), MG = G.user('u2'); let l = eyLead(), did = [];
    if (stage >= 1 && !l) { const r = St.createLead(EY, A5, true); if (r.ok) { l = r.lead; did.push('Coordinator A created and submitted the EY lead'); } }
    if (stage >= 5 && l && l.approval === 'Pending Approval') { if (St.approveLead(l.id, TL).ok) did.push('Team Lead 1 approved it'); }
    if (stage >= 6 && l && l.approval === 'Approved' && !l.confirmation) { const r = St.recordConfirmation(l.id, { date: G.today(), contactId: l.contacts[0].id, mode: 'Email', text: 'Ritu Malhotra confirmed by email that EY GDS will participate and hire about six Law associates.' }, A5); if (r.ok) did.push('Coordinator A recorded the company confirmation'); }
    if (stage >= 7 && l && l.confirmation && l.conv.state === 'none') { if (St.requestConversion(l.id, { roles: 'Legal and Tax Associate', openings: '6', timeline: 'Drive in February 2027', note: 'Confirmation email is in the activity log.' }, A5).ok) did.push('Coordinator A requested conversion'); }
    if (stage >= 8 && l && l.conv.state === 'requested') { const r = St.convertLead(l.id, Object.assign(G.oppDefaults('convert', l), OPP), TL, false); if (r.ok) did.push('Team Lead 1 converted it to ' + r.opp.id); }
    if (stage >= 9 && l && l.conv.oppId) { const o = G.opp(l.conv.oppId); if (o.status === 'Draft' || o.status === 'Returned') { if (St.submitOpp(o.id, TL).ok) did.push('Team Lead 1 submitted ' + o.id + ' for leadership review'); } }
    if (stage >= 10 && l && l.conv.oppId) { const o = G.opp(l.conv.oppId); if (o.status === 'Pending Review') { if (St.reviewPublish(o.id, MG).ok) did.push('The Manager approved and published ' + o.id); } }
    if (did.length) setTimeout(() => G.toast('Caught up first: ' + did.join('; ') + '.', { kind: 'ok' }), 50);
    return l;
  }
  const L = () => (eyLead() || {}).id;
  const O = () => (eyLead() || { conv: {} }).conv.oppId;

  G.DEMOS = [
    { id: 'ey', title: 'Scenario 1: the EY lead, from creation to the Student Portal', who: 'Coordinator A, then Team Lead 1, the Manager and a student',
      steps: ['Coordinator A creates an EY lead for the Law department and submits it.', 'Team Lead 1 sees the complete EY lead: company, recruiter, activity, notes.', 'Coordinator B cannot see it: not in the list, not in search, and a direct link says not found.', 'The Manager sees the complete EY lead too.', 'Team Lead 1 approves the lead.', 'Coordinator A manages the private lead and records the company confirmation.', 'Coordinator A requests conversion. Coordinators cannot convert on their own.', 'Team Lead 1 converts the lead and fills in the opportunity details.', 'Team Lead 1 submits the opportunity for leadership review.', 'The Manager approves it, and it appears in the Student Portal for an eligible Law student.'],
      go: [['1. Coordinator A creates the lead', () => { if (eyLead()) { slackAs('u5', 'lead', L()); G.toast('The EY lead already exists. Use Reset data to run the scenario again.', { kind: 'ok' }); } else { slackAs('u5', 'createLead'); G.ui.slack.form = Object.assign(G.leadDefaults(G.user('u5')), EY); } }],
        ['2. Team Lead 1 sees it in full', () => { const l = ensure(1); slackAs('u3', 'lead', l.id); }],
        ['3. Coordinator B: list, search, direct open', () => { ensure(1); slackAs('u6', 'search'); G.ui.slack.q = 'EY'; }],
        ['3b. Coordinator B opens it by ID', () => { const l = ensure(1); slackAs('u6', 'lead', l.id); }],
        ['4. Manager sees it in full', () => { const l = ensure(1); slackAs('u2', 'lead', l.id); }],
        ['5. Team Lead 1 approves', () => { const l = ensure(1); slackAs('u3', 'approvals'); }],
        ['6. Coordinator A manages it', () => { const l = ensure(5); slackAs('u5', 'lead', l.id); }],
        ['7. Coordinator A requests conversion', () => { const l = ensure(6); slackAs('u5', 'lead', l.id); G.A.slReqConv({ id: l.id }); const m = G.ui.slack.modal.data; m.roles = 'Legal and Tax Associate'; m.openings = '6'; m.timeline = 'Drive in February 2027'; }],
        ['8. Team Lead 1 converts', () => { const l = ensure(7); slackAs('u3', 'conversions'); }],
        ['9. Complete and submit for review', () => { const l = ensure(7); slackAs('u3', 'oppForm', l.id); G.ui.slack.form = Object.assign(G.oppDefaults('convert', l), OPP); }],
        ['10a. Manager reviews', () => { ensure(9); slackAs('u2', 'oppReview'); }],
        ['10b. Ananya Verma sees it', () => { ensure(10); studentAs('GU23LAW101', 'opportunity', O()); }]] },
    { id: 'priv', title: 'Scenario 2: team boundaries', who: 'Team Lead 2, Coordinator B, Manager',
      steps: ['Team Lead 2 opens All Team Leads. Only Team 2 leads appear, and Team 1 leads are not searchable.', 'Coordinator B (Team 1) sees only their own two leads, not Coordinator A or C.', 'The Manager sees both teams in full, including leads awaiting approval.', 'The Visibility check panel shows every identity against every lead, and tests search and direct opening.'],
      go: [['Team Lead 2: All Team Leads', () => slackAs('u4', 'teamLeads')], ['Team Lead 2 searches "Infosys"', () => { slackAs('u4', 'search'); G.ui.slack.q = 'Infosys'; }], ['Coordinator B: My Leads', () => slackAs('u6', 'myLeads')], ['Manager: Team 1 and Team 2', () => slackAs('u2', 'teams')], ['Open Visibility check', () => { slackAs('u2', 'home'); G.A.slCompare(); }]] },
    { id: 'appr', title: 'Scenario 3: approve, return and reject', who: 'Team Lead 1 and Team Lead 2',
      steps: ['Team Lead 1 has the Wipro lead waiting. Review it, then try Return for modification with a reason.', 'Team Lead 2 has Deloitte / Law waiting. Try Reject with a reason.', 'Coordinator C has KPMG / Law returned. Open it, fix the missing recruiter email and submit again.'],
      go: [['Team Lead 1: approval queue', () => slackAs('u3', 'approvals')], ['Team Lead 2: approval queue', () => slackAs('u4', 'approvals')], ['Coordinator C: returned KPMG lead', () => slackAs('u7', 'lead', 'LD-1005')]] },
    { id: 'conv', title: 'Scenario 4: conversion queue and opportunity review', who: 'Team Lead 1, Manager',
      steps: ['Deloitte / MBA has a conversion request from Coordinator C. Team Lead 1 reviews the full history and converts it.', 'Khaitan and Co already has a drafted opportunity waiting for the Manager. Review it, publish or return it with a reason.'],
      go: [['Team Lead 1: conversion queue', () => slackAs('u3', 'conversions')], ['Manager: opportunity review', () => slackAs('u2', 'oppReview')], ['Manager: department progress', () => slackAs('u2', 'dept')]] },
    { id: 's', title: 'Student journey: eligibility and applying', who: 'Student',
      steps: ['Rahul Sharma is eligible for TCS. Open the role and apply.', 'Aditya Singh is not eligible for Accenture. Open it to see which criteria fail, including Class 10, Class 12 and backlogs.', 'In My Applications, simulate recruiter updates to change status and stages.'],
      go: [['Rahul applies to TCS', () => studentAs('GU23TEC301', 'opportunity', 'OPP-102')], ['Aditya is ineligible', () => studentAs('GU23TEC303', 'opportunity', 'OPP-101')], ['Neha has no resume', () => studentAs('GU23TEC302', 'opportunity', 'OPP-102')]] },
    { id: 'adm', title: 'Super Admin: users, hierarchy and permissions', who: 'Somya Sharma',
      steps: ['In User Directory, transfer a coordinator\'s open leads to another coordinator.', 'In Hierarchy Configuration, review the visibility rules and move a coordinator between teams.', 'In Permission Management, remove lead approval from Team Leads and see the Approve button disappear. The visibility scope table is fixed and cannot be changed.'],
      go: [['User Directory', () => adminAt('users')], ['Hierarchy', () => adminAt('hierarchy')], ['Permissions', () => adminAt('permissions')], ['Audit History', () => adminAt('audit')]] }
  ];

  G.demoDrawer = function () {
    return `<aside class="drawer" role="dialog" aria-label="Guided demos"><div class="m-h"><div><h3>Guided demos</h3><div class="small muted">Click a button to jump to that step. Earlier steps are completed for you if needed.</div></div><button class="x" data-a="demoClose" aria-label="Close">&times;</button></div>
      <div class="m-b" data-keep="demo-body">${G.DEMOS.map((d, i) => `<div class="demo"><b>${esc(d.title)}</b><div class="xs muted">Start as: ${esc(d.who)}</div><ol>${d.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol><div class="row wrap">${d.go.map((g, j) => `<button class="btn sm primary" data-a="demoGo" data-i="${i}" data-j="${j}">${esc(g[0])}</button>`).join('')}</div></div>`).join('')}
      <div class="demo"><b>Open questions for the placement team</b><ol>${G.OPEN_QUESTIONS.map(q => `<li>${esc(q)}</li>`).join('')}</ol></div></div></aside>`;
  };
  A.demoOpen = () => { G.ui.demoOpen = !G.ui.demoOpen; G.render(); };
  A.demoClose = () => { G.ui.demoOpen = false; G.render(); };
  A.demoGo = (d) => { G.DEMOS[+d.i].go[+d.j][1](); G.render(); };
})(window.GU);

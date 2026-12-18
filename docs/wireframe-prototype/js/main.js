/* Prototype shell and start-up */
(function (G) {
  'use strict';
  const esc = G.esc;
  const UI0 = JSON.stringify(G.ui);
  G.shellHTML = function () {
    const app = G.ui.app;
    const tabs = [['slack', 'Slack: Placement Team'], ['student', 'Student Portal'], ['admin', 'Admin Console']];
    const bar = `<div class="proto-bar" role="banner"><div class="brand"><span class="logo">GU</span>Placement Platform</div><span class="pill-note">UI prototype &middot; mock data &middot; browser-local state &middot; not a live system</span>
      <div class="seg" role="tablist" aria-label="Interface">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${app === k}" class="${app === k ? 'on' : ''}" data-a="appSwitch" data-app="${k}">${l}</button>`).join('')}</div>
      <span class="spacer"></span><button class="btn" data-a="demoOpen">Guided demos</button><button class="btn" data-a="resetData">Reset data</button></div>`;
    const body = app === 'slack' ? G.slackHTML() : (app === 'student' ? G.studentHTML() : G.adminHTML());
    return bar + `<div class="stage">${body}</div>` + (G.ui.demoOpen ? G.demoDrawer() : '');
  };
  G.A.appSwitch = (d) => G.nav(() => { G.ui.app = d.app; G.ui.demoOpen = false; });
  G.A.resetData = () => {
    G.reset(); G.ui = JSON.parse(UI0); G.render(); G.toast('Demo data reset to the original sample records.', { kind: 'ok' });
  };
  G.load(); G.bindEvents();
  if (G.S.session.studentId) G.ui.student.view = 'dashboard';
  G.render();
})(window.GU);

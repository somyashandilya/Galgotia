import { test, expect } from '@playwright/test';
import { ADMIN, STUDENT, call, signIn as signInRaw } from './helpers';
import type { Page } from '@playwright/test';
/** Starts from a signed-out browser so one test can act as several people in turn. */
const signIn = async (page: Page, base: string, login: string) => { await page.goto(base); await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); }); await signInRaw(page, base, login); };

// Return and rejection paths, role boundaries and privacy, driven through the real UIs and the shared API.
// Coordinators create and submit leads in Slack, which calls the same API, so those steps use the API here.
const S: Record<string, any> = {};
const today = (n = 0) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const lead = (name: string, dept: any, who = 'coordinator.a') => ({ company: { name, industry: 'professional_services', hqCity: 'Gurugram' }, departmentId: dept.id, summary: 'Associates for ' + dept.name,
  contact: { name: 'Recruiter ' + name, email: `hr@${name.toLowerCase().replace(/\W/g, '')}.example`, phone: '+91 90000 00000' }, _who: who });
const open = async (page: any, base: string, login: string, nav: string, text: RegExp | string) => {
  await signIn(page, base, login); await page.getByRole('button', { name: nav, exact: true }).click(); await page.getByRole('button', { name: text }).first().click();
};

test.describe.serial('Lifecycle: return and rejection paths with role boundaries', () => {
  test('setup: coordinator A registers and submits two leads', async ({ request }) => {
    const lk = (await call(request, 'coordinator.a', 'get', '/api/v1/lookups')).body; S.law = lk.departments.find((d: any) => d.code === 'LAW');
    for (const name of ['Accord Legal', 'Brightline Chambers']) {
      const { _who, ...body } = lead(name, S.law); void _who;
      const r = await call(request, 'coordinator.a', 'post', '/api/v1/engagements', body); expect(r.status).toBe(201); S[name] = r.body;
      expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${r.body.id}/submit`)).status).toBe(200);
    }
  });

  test('Team Lead 1 returns a lead with a reason; the owner sees the reason and the notice; the lead is editable and can be resubmitted', async ({ page, request }) => {
    await open(page, ADMIN, 'team.lead.1', 'Leads', 'Accord Legal');
    await page.getByRole('button', { name: 'Return for modification' }).click();
    await expect(page.getByRole('button', { name: 'Return', exact: true })).toBeDisabled();   // a reason is required
    await page.getByLabel('Reason').fill('Add the company PAN and a second contact.'); await page.getByRole('button', { name: 'Return', exact: true }).click();
    await expect(page.getByText('Lead returned')).toBeVisible();
    const det = (await call(request, 'coordinator.a', 'get', `/api/v1/engagements/${S['Accord Legal'].id}`)).body;
    expect(det.approval).toBe('returned'); expect(det.decision.reason).toContain('second contact');
    const notes = (await call(request, 'coordinator.a', 'get', '/api/v1/notifications')).body.items;
    expect(notes.some((n: any) => /returned/i.test(n.body) && n.body.includes('second contact'))).toBe(true);
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${S['Accord Legal'].id}/contacts`, { name: 'Second Contact', email: 'second@accordlegal.example' })).status).toBe(201);
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${S['Accord Legal'].id}/submit`)).status).toBe(200);
  });

  test('Team Lead 1 rejects the resubmitted lead; it is final for the owner and the decision is visible', async ({ page, request }) => {
    await open(page, ADMIN, 'team.lead.1', 'Leads', 'Accord Legal');
    await page.getByRole('button', { name: 'Reject', exact: true }).click(); await page.getByLabel('Reason').fill('Not hiring Law graduates this year.');
    await page.getByRole('button', { name: 'Reject', exact: true }).last().click();
    await expect(page.getByText('Lead rejected')).toBeVisible(); await expect(page.getByRole('dialog')).toContainText('Rejected');
    const det = (await call(request, 'coordinator.a', 'get', `/api/v1/engagements/${S['Accord Legal'].id}`)).body;
    expect(det.approval).toBe('rejected'); expect(det.decision.reason).toContain('Not hiring');
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${S['Accord Legal'].id}/submit`)).status).toBe(409);
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${S['Accord Legal'].id}/status`, { status: 'contacted' })).status).toBe(409);
  });

  test('privacy: Team 2, the other coordinators and students cannot see either lead by list, id, search or notification', async ({ request }) => {
    for (const who of ['team.lead.2', 'coordinator.b', 'coordinator.d']) {
      for (const name of ['Accord Legal', 'Brightline Chambers']) {
        const id = S[name].id;
        if (who === 'coordinator.b' && name === 'Brightline Chambers') continue;   // same team, still not theirs: checked below
        expect((await call(request, who, 'get', `/api/v1/engagements/${id}`)).status, `${who} open ${name}`).toBe(404);
        expect(JSON.stringify((await call(request, who, 'get', `/api/v1/search?q=${encodeURIComponent(name.split(' ')[0])}`)).body), `${who} search`).not.toContain(name);
      }
      const list = (await call(request, who, 'get', '/api/v1/engagements')).body.items;
      expect(list.map((e: any) => e.company)).not.toEqual(expect.arrayContaining(['Accord Legal']));
      expect(JSON.stringify((await call(request, who, 'get', '/api/v1/notifications')).body)).not.toMatch(/Accord|Brightline/);
    }
    expect((await call(request, 'coordinator.b', 'get', `/api/v1/engagements/${S['Brightline Chambers'].id}`)).status).toBe(404);   // same team, different owner
    expect((await call(request, 'ananya.verma', 'get', `/api/v1/engagements/${S['Brightline Chambers'].id}`)).status).toBe(403);
    expect((await call(request, 'ananya.verma', 'get', '/api/v1/search?q=Brightline')).status).toBe(403);
    expect((await call(request, 'team.lead.2', 'post', `/api/v1/engagements/${S['Brightline Chambers'].id}/approve`)).status).toBe(404);
    expect((await call(request, 'manager.test', 'post', `/api/v1/engagements/${S['Brightline Chambers'].id}/approve`)).status).toBe(403);   // the Manager reads but does not decide
  });

  test('Brightline: approved, confirmed, converted; the opportunity is completed and submitted', async ({ request }) => {
    const id = S['Brightline Chambers'].id;
    expect((await call(request, 'team.lead.1', 'post', `/api/v1/engagements/${id}/approve`)).status).toBe(200);
    const det = (await call(request, 'coordinator.a', 'get', `/api/v1/engagements/${id}`)).body;
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${id}/confirmation`, { confirmedOn: today(), contactId: det.contacts[0].id, mode: 'Email', details: 'Confirmed in writing.' })).status).toBe(200);
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${id}/conversion-request`, { roles: 'Associate', openings: 2 })).status).toBe(200);
    const conv = await call(request, 'team.lead.1', 'post', `/api/v1/engagements/${id}/convert`, {}); expect(conv.status).toBe(201); S.opp = conv.body;
    const save = await call(request, 'team.lead.1', 'patch', `/api/v1/opportunities/${S.opp.id}`, { title: 'Litigation Associate', jd: 'Assist on litigation matters.', location: 'Delhi', compensationLabel: '8 LPA', openings: 2, deadline: today(21),
      departmentIds: [S.law.id], minCgpa: 7, class10Min: 70, class12Min: 70, maxActiveBacklogs: 0, maxHistoricalBacklogs: 1, graduationYear: 2027, requiredSkills: ['Litigation'] });
    expect(save.status).toBe(200);
    expect((await call(request, 'team.lead.1', 'post', `/api/v1/opportunities/${S.opp.id}/submit`)).status).toBe(200);
  });

  test('the Manager returns the opportunity with a note; the Team Lead sees it, resubmits; the Super Admin publishes', async ({ page, request }) => {
    await open(page, ADMIN, 'manager.test', 'Opportunities', 'Brightline');
    await page.getByRole('button', { name: 'Return for changes' }).click(); await expect(page.getByRole('button', { name: 'Return', exact: true })).toBeDisabled();
    await page.getByLabel('Review note').fill('State the interview process in the job description.'); await page.getByRole('button', { name: 'Return', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Returned for changes' })).toBeVisible();
    expect((await call(request, 'ananya.verma', 'get', '/api/v1/student/opportunities')).body.items.find((o: any) => o.title === 'Litigation Associate')).toBeUndefined();   // not visible while returned
    const tl = (await call(request, 'team.lead.1', 'get', '/api/v1/notifications')).body.items;
    expect(tl.some((n: any) => /returned/i.test(n.body) && n.body.includes('interview process'))).toBe(true);
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Opportunities', exact: true }).click(); await page.getByRole('button', { name: 'Brightline' }).first().click();
    await expect(page.getByRole('dialog')).toContainText('interview process');
    expect((await call(request, 'team.lead.1', 'patch', `/api/v1/opportunities/${S.opp.id}`, { jd: 'Assist on litigation matters. Two interview rounds.' })).status).toBe(200);
    await page.getByRole('button', { name: 'Submit for review' }).click(); await expect(page.getByText('Submitted for review')).toBeVisible();
    expect((await call(request, 'team.lead.1', 'post', `/api/v1/opportunities/${S.opp.id}/review`, { action: 'approve' })).status).toBe(403);   // the Team Lead cannot publish
    await open(page, ADMIN, 'somya.sharma', 'Opportunities', 'Brightline');
    await page.getByRole('button', { name: 'Approve and publish' }).click(); await expect(page.getByText('Opportunity published')).toBeVisible();
  });

  test('a student who fails the criteria cannot apply; an eligible student applies, is advanced, then not selected, and sees each step', async ({ page, request }) => {
    expect((await call(request, 'rohan.kapoor', 'post', `/api/v1/student/opportunities/${S.opp.id}/apply`, {})).body.error.code).toBe('NOT_ELIGIBLE');
    const applied = await call(request, 'ananya.verma', 'post', `/api/v1/student/opportunities/${S.opp.id}/apply`, {}); expect(applied.status).toBe(201); S.app = applied.body;
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/applications/${S.app.id}/advance`)).status).toBe(200);
    expect((await call(request, 'manager.test', 'post', `/api/v1/applications/${S.app.id}/reject`)).status).toBe(403);
    expect((await call(request, 'team.lead.2', 'post', `/api/v1/applications/${S.app.id}/reject`)).status).toBe(404);
    expect((await call(request, 'team.lead.1', 'post', `/api/v1/applications/${S.app.id}/reject`)).status).toBe(200);   // the applicant list screen arrives with PR #2
    await signIn(page, STUDENT, 'ananya.verma'); await page.getByRole('button', { name: 'My applications' }).click();
    await expect(page.getByText('Not selected').first()).toBeVisible();
    const notes = (await call(request, 'ananya.verma', 'get', '/api/v1/student/notifications')).body.items.map((n: any) => n.body).join(' ');
    expect(notes).toContain('Resume Screening'); expect(notes).toMatch(/not taken forward/);
    expect(notes).not.toMatch(/Brightline Chambers.*(owner|coordinator|lead)/i);
    expect((await call(request, 'team.lead.1', 'post', `/api/v1/applications/${S.app.id}/advance`)).status).toBe(409);   // a rejected application cannot move
  });
});

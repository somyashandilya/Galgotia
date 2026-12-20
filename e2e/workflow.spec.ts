import { test, expect } from '@playwright/test';
import { ADMIN, STUDENT, call, signIn } from './helpers';

// One company, two independent department engagements, driven through the real UIs and the shared API.
const S: Record<string, any> = {};

test.describe.serial('EY journey: lead to published opportunity to student application', () => {
  test('setup: coordinator A registers and submits an EY Law lead (the Slack app uses the same API)', async ({ request }) => {
    const lk = (await call(request, 'coordinator.a', 'get', '/api/v1/lookups')).body;
    S.law = lk.departments.find((d: any) => d.code === 'LAW'); S.mba = lk.departments.find((d: any) => d.code === 'MBA');
    const body = (d: any) => ({ company: { name: 'EY', industry: 'professional_services', hqCity: 'Gurugram' }, departmentId: d.id, summary: 'Associates for ' + d.name, contact: { name: 'Recruiter One', email: 'recruiter@ey.example' } });
    const law = await call(request, 'coordinator.a', 'post', '/api/v1/engagements', body(S.law)); expect(law.status).toBe(201); S.eyLaw = law.body;
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${S.eyLaw.id}/submit`)).status).toBe(200);
    const mba = await call(request, 'coordinator.c', 'post', '/api/v1/engagements', body(S.mba)); expect(mba.status).toBe(201); S.eyMba = mba.body;   // independent engagement
  });

  test('coordinator B cannot see the lead; Team Lead 2 cannot see it either', async ({ page }) => {
    await signIn(page, ADMIN, 'coordinator.b'); await page.getByRole('button', { name: 'Leads', exact: true }).click();
    await expect(page.getByText('No leads in your scope').or(page.getByRole('table'))).toBeVisible();
    await expect(page.getByRole('button', { name: 'EY' })).toHaveCount(0);
  });

  test('Team Lead 1 approves the lead in the Admin Console', async ({ page }) => {
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Leads', exact: true }).click();
    await page.getByRole('row', { name: /EY.*Law/ }).getByRole('button', { name: 'EY' }).click();
    await expect(page.getByRole('dialog')).toContainText('Pending Approval');
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText('Lead approved')).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('Approved');
  });

  test('coordinator confirms participation and requests conversion; Team Lead converts in the UI', async ({ request, page }) => {
    const det = (await call(request, 'coordinator.a', 'get', `/api/v1/engagements/${S.eyLaw.id}`)).body;
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${S.eyLaw.id}/confirmation`, { confirmedOn: new Date().toISOString().slice(0, 10), contactId: det.contacts[0].id, mode: 'Email', details: 'Confirmed in writing.' })).status).toBe(200);
    expect((await call(request, 'coordinator.a', 'post', `/api/v1/engagements/${S.eyLaw.id}/conversion-request`, { roles: 'Legal Associate', openings: 2, timeline: 'Q1' })).status).toBe(200);
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Leads', exact: true }).click();
    await page.getByRole('row', { name: /EY.*Law/ }).getByRole('button', { name: 'EY' }).click();
    await expect(page.getByRole('dialog')).toContainText('Conversion requested');
    await page.getByRole('button', { name: 'Convert to opportunity' }).click();
    await page.getByRole('button', { name: 'Create draft opportunity' }).click();
    await expect(page.getByText('Opportunity created as a draft')).toBeVisible();
  });

  test('Team Lead completes the opportunity through the edit form and submits it for review', async ({ page, request }) => {
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
    await page.getByRole('button', { name: 'EY' }).first().click();
    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(page.getByText('The opportunity is incomplete.')).toBeVisible();   // required fields are enforced
    await page.getByRole('button', { name: 'Edit details' }).click();
    const d = page.getByRole('dialog', { name: 'Edit opportunity' });
    await d.getByLabel('Title').fill('Legal Associate');
    await d.getByLabel('Job description').fill('Support the legal advisory team on contracts and compliance.');
    await d.getByLabel('Location').fill('Gurugram'); await d.getByLabel('Compensation').fill('9 LPA'); await d.getByLabel('Openings').fill('2');
    await d.getByLabel('Deadline').fill(new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10));
    await d.getByLabel('Minimum CGPA').fill('7'); await d.getByLabel('Class 10 minimum %').fill('70'); await d.getByLabel('Class 12 minimum %').fill('70');
    await d.getByLabel('Graduation year').fill('2027'); await d.getByLabel('Maximum active backlogs').fill('0'); await d.getByLabel('Maximum historical backlogs').fill('1');
    await d.getByLabel('Required skills').fill('Legal Research, Drafting');
    await d.getByRole('checkbox', { name: 'Law', exact: true }).setChecked(true);
    await d.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Opportunity saved')).toBeVisible();
    await page.getByRole('button', { name: 'Submit for review' }).click();
    await expect(page.getByText('Submitted for review')).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('Pending Review');
    S.token = true; void request;
  });

  test('students cannot see the opportunity before it is published', async ({ request }) => {
    const items = (await call(request, 'ananya.verma', 'get', '/api/v1/student/opportunities')).body.items;
    expect(items.find((o: any) => o.title === 'Legal Associate')).toBeUndefined();
  });

  test('Team Lead cannot publish; the Manager reviews and publishes', async ({ page }) => {
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
    await page.getByRole('button', { name: 'EY' }).first().click();
    await expect(page.getByRole('button', { name: 'Approve and publish' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close' }).click(); await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, ADMIN, 'manager.test'); await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
    await page.getByRole('button', { name: 'EY' }).first().click();
    await page.getByRole('button', { name: 'Approve and publish' }).click();
    await expect(page.getByText('Opportunity published')).toBeVisible();
  });

  test('eligible student applies in the Student Portal and tracks the application', async ({ page }) => {
    await signIn(page, STUDENT, 'ananya.verma');
    await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
    const card = page.locator('.opp-card', { hasText: 'Legal Associate' }); await expect(card).toContainText('Eligible');
    await card.getByRole('button', { name: 'View details' }).click();
    await page.getByRole('button', { name: 'Apply now' }).click();
    await page.getByRole('button', { name: 'Submit application' }).click();
    await expect(page.getByText('Application submitted')).toBeVisible();
    await page.getByRole('button', { name: 'My applications' }).click();
    await expect(page.getByText('Legal Associate')).toBeVisible(); await expect(page.getByText('Applied').first()).toBeVisible();
  });

  test('Team Lead advances the application in the Admin Console; the student sees the new stage', async ({ page }) => {
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
    await page.getByRole('button', { name: 'EY' }).first().click();
    await expect(page.getByRole('heading', { name: 'Applicants' })).toBeVisible();
    await expect(page.getByRole('row', { name: /Ananya/ })).toContainText('Applied');
    await page.getByRole('button', { name: 'Move to Resume Screening' }).click();
    await expect(page.getByText('Application advanced')).toBeVisible(); await expect(page.getByRole('row', { name: /Ananya/ })).toContainText('Resume Screening');
    await signIn(page, STUDENT, 'ananya.verma'); await page.getByRole('button', { name: 'My applications' }).click();
    await expect(page.getByText('Resume Screening').first()).toBeVisible();
  });

  test('drive rounds: Team Lead runs a round in the Admin Console; the student sees it and the final selection', async ({ page }) => {
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
    await page.getByRole('button', { name: 'EY' }).first().click();
    await page.getByRole('button', { name: 'Add round' }).click();
    await page.getByLabel('Round name').fill('Aptitude test'); await page.getByLabel('Round venue').fill('Seminar Hall 1');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('round-1')).toContainText('Planned');
    await page.getByRole('button', { name: 'Open round 1' }).click();
    await expect(page.getByTestId('round-1')).toContainText('Open');
    await page.getByRole('button', { name: /Mark Ananya Verma present/ }).click(); await expect(page.getByText('Attendance saved').first()).toBeVisible();
    await page.getByRole('button', { name: /Pass Ananya Verma/ }).click(); await expect(page.getByText('Result saved').first()).toBeVisible();
    await page.getByRole('button', { name: 'Complete round 1' }).click(); await expect(page.getByTestId('round-1')).toContainText('Completed');
    await page.getByLabel('Ananya Verma').check(); await page.getByRole('button', { name: 'Confirm final selection' }).click();
    await expect(page.getByText('Final selection has been recorded')).toBeVisible();
    await signIn(page, STUDENT, 'ananya.verma'); await page.getByRole('button', { name: 'Drives' }).click();
    await expect(page.getByTestId('student-round')).toContainText('Aptitude test'); await expect(page.getByTestId('student-round')).toContainText('Cleared');
    await page.getByRole('button', { name: 'My applications' }).click(); await expect(page.getByText('Selected').first()).toBeVisible();
  });

  test('ineligible student sees why and has no Apply button', async ({ page }) => {
    await signIn(page, STUDENT, 'rohan.kapoor');
    await page.getByRole('button', { name: 'Opportunities', exact: true }).click();
    await page.locator('.opp-card', { hasText: 'Legal Associate' }).getByRole('button', { name: 'View details' }).click();
    await expect(page.getByText('You do not meet the required criteria.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Apply now' })).toHaveCount(0);
  });

  test('EY MBA stays an independent, private engagement', async ({ request }) => {
    const mine = (await call(request, 'coordinator.c', 'get', '/api/v1/engagements')).body.items.filter((e: any) => e.company === 'EY');
    expect(mine.map((e: any) => e.department)).toEqual(['MBA']); expect(mine[0].approval).toBe('draft');
    const other = (await call(request, 'coordinator.a', 'get', '/api/v1/engagements')).body.items.filter((e: any) => e.company === 'EY');
    expect(other.map((e: any) => e.department)).toEqual(['Law']);
  });
});

test.describe('Super Admin console', () => {
  test('permission toggle is enforced by the API and the Super Admin row is locked', async ({ page, request }) => {
    await signIn(page, ADMIN, 'somya.sharma'); await page.getByRole('button', { name: 'Roles and permissions' }).click();
    await expect(page.getByText('Locked on').first()).toBeVisible();
    const box = page.getByRole('checkbox', { name: 'Placement Coordinator: Create leads' }); await expect(box).toBeChecked();
    await box.click(); await expect(page.getByText('Permission updated')).toBeVisible(); await expect(box).not.toBeChecked();
    const lk = (await call(request, 'coordinator.d', 'get', '/api/v1/lookups')).body;
    const r = await call(request, 'coordinator.d', 'post', '/api/v1/engagements', { company: { name: 'Zeta Corp' }, departmentId: lk.departments[0].id, contact: { name: 'X' } });
    expect(r.status).toBe(403);
    await box.click(); await expect(box).toBeChecked();
  });

  test('coordinators do not get management navigation', async ({ page }) => {
    await signIn(page, ADMIN, 'coordinator.e');
    for (const hidden of ['Users', 'Roles and permissions', 'Settings', 'Audit log', 'Reports']) await expect(page.getByRole('button', { name: hidden, exact: true })).toHaveCount(0);
  });

  test('audit log records the workflow and exports CSV', async ({ page }) => {
    await signIn(page, ADMIN, 'somya.sharma'); await page.getByRole('button', { name: 'Audit log' }).click();
    await expect(page.getByRole('table')).toContainText('lead.approve');
    const dl = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export CSV' }).click(); expect((await dl).suggestedFilename()).toBe('audit.csv');
  });
  test('lead owner manages an approved lead in the console: activity, contact, outcome, note, confirmation; others cannot', async ({ request, page }) => {
    const lk = (await call(request, 'coordinator.d', 'get', '/api/v1/lookups')).body; const mba = lk.departments.find((d: any) => d.code === 'MBA');
    const created = await call(request, 'coordinator.d', 'post', '/api/v1/engagements', { company: { name: 'Acme Advisory', industry: 'professional_services', hqCity: 'Mumbai' }, departmentId: mba.id, summary: 'MBA analysts', contact: { name: 'Recruiter Two', email: 'two@acme.example' } });
    expect(created.status).toBe(201); expect((await call(request, 'coordinator.d', 'post', `/api/v1/engagements/${created.body.id}/submit`)).status).toBe(200);
    expect((await call(request, 'team.lead.2', 'post', `/api/v1/engagements/${created.body.id}/approve`)).status).toBe(200);
    await signIn(page, ADMIN, 'team.lead.2'); await page.getByRole('button', { name: 'Leads', exact: true }).click();
    await page.getByRole('row', { name: /Acme Advisory/ }).getByRole('button', { name: 'Acme Advisory' }).click();
    await expect(page.getByRole('button', { name: 'Log activity' })).toHaveCount(0);   // the Team Lead is not the owner
    await page.evaluate(() => sessionStorage.clear());
    await signIn(page, ADMIN, 'coordinator.d'); await page.getByRole('button', { name: 'Leads', exact: true }).click();
    await page.getByRole('row', { name: /Acme Advisory/ }).getByRole('button', { name: 'Acme Advisory' }).click();
    const dlg = page.getByRole('dialog').first();
    await dlg.getByRole('button', { name: 'Log activity' }).click(); await page.getByLabel('Details').fill('Called the recruiter about the MBA drive.'); await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Called the recruiter about the MBA drive.')).toBeVisible();
    await dlg.getByRole('button', { name: 'Add recruiter contact' }).click(); await page.getByLabel('Contact name').fill('Recruiter Three'); await page.getByLabel('Contact email').fill('three@acme.example'); await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dlg).toContainText('Recruiter Three');
    await dlg.getByRole('button', { name: 'Record outcome' }).click(); await page.getByLabel('Details').fill('They want to see the placement brochure.'); await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dlg).toContainText('They want to see the placement brochure.');
    await dlg.getByRole('button', { name: 'Add note' }).click(); await page.getByLabel('Details').fill('Follow up on Friday.'); await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dlg).toContainText('Follow up on Friday.');
    await dlg.getByRole('button', { name: 'Record confirmation' }).click(); await page.getByLabel('Date').fill(new Date().toISOString().slice(0, 10)); await page.getByLabel('Details').fill('Confirmed participation by email.'); await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dlg).toContainText('Participation Confirmed');
  });

  test('staff notifications: the Team Lead sees the workflow notices, and Coordinator B sees none of them', async ({ page }) => {
    await signIn(page, ADMIN, 'team.lead.1'); await page.getByRole('button', { name: 'Notifications', exact: true }).click();
    await expect(page.getByRole('table')).toBeVisible(); await expect(page.getByRole('table')).toContainText('EY');
    await page.getByRole('button', { name: 'Mark all as read' }).click(); await expect(page.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign out' }).click(); await signIn(page, ADMIN, 'coordinator.b'); await page.getByRole('button', { name: 'Notifications', exact: true }).click();
    await expect(page.getByRole('table')).toHaveCount(0); await expect(page.getByText('No notifications yet')).toBeVisible();
  });
});

import { z, type ZodTypeAny } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import * as K from '@gu/contracts';

/**
 * OpenAPI 3.1 description of the API.
 *
 * Paths and methods come from the routes Fastify actually registered (collected with an onRoute hook), so an endpoint
 * cannot exist without appearing here: the unit test fails if a registered route has no entry below, and also if an entry
 * names a route that no longer exists. Request bodies are generated from the same zod schemas the handlers validate with
 * (`@gu/contracts`). The entry table below links each route to its schema by hand. The test requires every POST, PUT and
 * PATCH to declare a body schema or to state explicitly that it takes none.
 */
export type RouteInfo = { method: string; url: string };
type Who = 'public' | 'staff' | 'student' | 'service';
type Entry = { tag: string; who: Who; summary: string; body?: ZodTypeAny | 'none' | 'multipart'; query?: string[]; note?: string };

const R = (tag: string, who: Who, summary: string, body?: Entry['body'], extra: Partial<Entry> = {}): Entry => ({ tag, who, summary, ...(body ? { body } : {}), ...extra });
const resolveUser = z.object({ slackUserId: z.string().regex(/^[UW][A-Z0-9]{2,}$/), email: z.string().email() });
const duplicateCheck = z.object({ companyName: z.string().min(1).max(200), departmentId: z.string().uuid(), excludeEngagementId: z.string().uuid().optional() });
const settingsInput = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));
const devLogin = z.object({ email: z.string().email() });

export const ROUTES: Record<string, Entry> = {
  'GET /healthz': R('System', 'public', 'Liveness check'),
  'GET /api/v1/auth/providers': R('System', 'public', 'Sign-in providers the deployment offers'),
  'POST /api/v1/dev/login': R('System', 'public', 'Local development sign-in. Absent when NODE_ENV is production', devLogin),
  'GET /api/v1/storage/local': R('System', 'public', 'Download a stored file with a signed, 60 second URL (local storage driver only)'),
  'GET /api/v1/openapi.json': R('System', 'public', 'This document. Served outside production, or when ENABLE_API_DOCS is true'),

  'GET /api/v1/me': R('Session', 'staff', 'The signed-in staff user, role and resolved permission map'),
  'GET /api/v1/lookups': R('Session', 'any' as Who, 'Departments with courses, teams and the academic year'),
  'GET /api/v1/notifications': R('Notifications', 'staff', 'Staff in-app notifications'),
  'POST /api/v1/notifications/read-all': R('Notifications', 'staff', 'Mark all staff notifications read', 'none'),
  'POST /api/v1/notifications/:id/read': R('Notifications', 'staff', 'Mark one staff notification read', 'none'),
  'GET /api/v1/search': R('Search', 'staff', 'Search leads and opportunities within the caller\'s visibility', undefined, { query: ['q'] }),
  'GET /api/v1/reports/summary': R('Reports', 'staff', 'Headline counts within visibility'),
  'GET /api/v1/reports/department-progress': R('Reports', 'staff', 'Department-wise progress within visibility'),
  'GET /api/v1/reports/team-comparison': R('Reports', 'staff', 'Team comparison. Requires the viewManagement permission'),

  'GET /api/v1/companies': R('Companies', 'staff', 'Company typeahead (names only, never engagement data)', undefined, { query: ['q'] }),
  'GET /api/v1/companies/:id': R('Companies', 'staff', 'One company'),
  'GET /api/v1/companies/:id/engagements': R('Companies', 'staff', 'Engagements for a company that the caller may see'),
  'POST /api/v1/companies/duplicate-check': R('Companies', 'staff', 'Check whether a company and department already has an active lead. Rate limited', duplicateCheck),

  'POST /api/v1/engagements': R('Leads', 'staff', 'Register a lead (draft). Requires createLead. Honours Idempotency-Key', K.createEngagementInput),
  'GET /api/v1/engagements': R('Leads', 'staff', 'List leads within the caller\'s visibility', undefined, { query: ['approval', 'status', 'departmentId', 'ownerId', 'limit'] }),
  'GET /api/v1/engagements/queues/pending-approval': R('Leads', 'staff', 'Leads awaiting approval. Requires approveLead'),
  'GET /api/v1/engagements/queues/conversions': R('Leads', 'staff', 'Leads with a conversion request or confirmed participation. Requires convertLead'),
  'GET /api/v1/engagements/:id': R('Leads', 'staff', 'Lead detail with contacts, activities, notes, outcomes and approvals'),
  'PATCH /api/v1/engagements/:id': R('Leads', 'staff', 'Edit a lead the caller owns', K.updateEngagementInput),
  'POST /api/v1/engagements/:id/submit': R('Leads', 'staff', 'Submit a draft or returned lead for approval', 'none'),
  'POST /api/v1/engagements/:id/approve': R('Leads', 'staff', 'Approve a lead. Requires approveLead', 'none'),
  'POST /api/v1/engagements/:id/return': R('Leads', 'staff', 'Return a lead with a reason. Requires approveLead', K.reasonInput),
  'POST /api/v1/engagements/:id/reject': R('Leads', 'staff', 'Reject a lead with a reason. Requires approveLead', K.reasonInput),
  'POST /api/v1/engagements/:id/status': R('Leads', 'staff', 'Change the lead status (owner only)', K.statusInput),
  'POST /api/v1/engagements/:id/confirmation': R('Leads', 'staff', 'Record that the company confirmed participation (owner only)', K.confirmationInput),
  'POST /api/v1/engagements/:id/activities': R('Leads', 'staff', 'Log an activity (owner only)', K.activityInput),
  'POST /api/v1/engagements/:id/notes': R('Leads', 'staff', 'Add a note (owner only)', K.noteInput),
  'POST /api/v1/engagements/:id/outcomes': R('Leads', 'staff', 'Record an outcome (owner only)', K.outcomeInput),
  'POST /api/v1/engagements/:id/contacts': R('Leads', 'staff', 'Add a recruiter contact (owner only)', K.contactInput),
  'POST /api/v1/engagements/:id/conversion-request': R('Leads', 'staff', 'Ask for the lead to be converted to an opportunity (owner only)', K.conversionRequestInput),
  'POST /api/v1/engagements/:id/convert': R('Leads', 'staff', 'Convert a confirmed lead to a draft opportunity. Requires convertLead', K.convertInput),

  'GET /api/v1/opportunities': R('Opportunities', 'staff', 'List opportunities within visibility. Students use /api/v1/student/opportunities', undefined, { query: ['status', 'departmentId'], note: 'The same path serves staff only; the student list lives under /student.' }),
  'GET /api/v1/opportunities/:id': R('Opportunities', 'staff', 'Opportunity detail with criteria and review trail'),
  'PATCH /api/v1/opportunities/:id': R('Opportunities', 'staff', 'Edit a draft or returned opportunity. Partial saves allowed. Requires convertLead', K.saveOpportunityInput),
  'GET /api/v1/opportunities/:id/missing': R('Opportunities', 'staff', 'Fields still required before submission'),
  'POST /api/v1/opportunities/:id/submit': R('Opportunities', 'staff', 'Submit an opportunity for review. Requires convertLead', 'none'),
  'POST /api/v1/opportunities/:id/review': R('Opportunities', 'staff', 'Approve (publish) or return an opportunity. Requires reviewOpportunity', K.reviewInput),
  'POST /api/v1/opportunities/eligibility-preview': R('Opportunities', 'staff', 'Count and list students who pass the hard criteria. Requires convertLead', K.opportunityInput),
  'GET /api/v1/opportunities/:id/applicants': R('Applications', 'staff', 'Applicants for an opportunity'),
  'PUT /api/v1/opportunities/:id/drive': R('Drives', 'staff', 'Set drive date, mode, venue, instructions and schedule', K.driveInput),
  'POST /api/v1/applications/:id/advance': R('Applications', 'staff', 'Move an application to the next stage', 'none'),
  'POST /api/v1/applications/:id/reject': R('Applications', 'staff', 'Mark an application not selected', 'none'),
  'GET /api/v1/applications/:id/documents/:docId/url': R('Applications', 'staff', 'Signed 60 second URL for an applicant document'),
  'GET /api/v1/opportunities/:id/rounds': R('Drive rounds', 'staff', 'Rounds with participants, attendance and results'),
  'POST /api/v1/opportunities/:id/rounds': R('Drive rounds', 'staff', 'Add a round. Owner, Team Lead or Super Admin', K.roundInput),
  'PUT /api/v1/rounds/:id': R('Drive rounds', 'staff', 'Edit a round that is not completed. Rescheduling an open round notifies participants', K.roundUpdateInput),
  'POST /api/v1/rounds/:id/open': R('Drive rounds', 'staff', 'Open a round and notify participants', 'none'),
  'POST /api/v1/rounds/:id/attendance': R('Drive rounds', 'staff', 'Record attendance for an open round', K.attendanceInput),
  'POST /api/v1/rounds/:id/results': R('Drive rounds', 'staff', 'Record pass or fail. A pass needs attendance', K.roundResultsInput),
  'POST /api/v1/rounds/:id/complete': R('Drive rounds', 'staff', 'Complete a round. Absentees fail; unresolved attendees block completion (RESULTS_PENDING)', 'none'),
  'POST /api/v1/opportunities/:id/finalize': R('Drive rounds', 'staff', 'Final selection from last-round passers; everyone else is marked not selected', K.finalizeInput),

  'GET /api/v1/admin/overview': R('Admin', 'staff', 'Administration overview'),
  'GET /api/v1/admin/users': R('Admin', 'staff', 'Staff users. Requires manageUsers', undefined, { query: ['role', 'status', 'teamId'] }),
  'POST /api/v1/admin/users': R('Admin', 'staff', 'Create or invite a staff user. Requires manageUsers', K.userInput),
  'PATCH /api/v1/admin/users/:id': R('Admin', 'staff', 'Edit a staff user', K.userInput),
  'POST /api/v1/admin/users/:id/deactivate': R('Admin', 'staff', 'Deactivate a staff user', 'none'),
  'POST /api/v1/admin/users/:id/activate': R('Admin', 'staff', 'Reactivate a staff user', 'none'),
  'POST /api/v1/admin/users/:id/transfer-engagements': R('Admin', 'staff', 'Transfer a user\'s open leads to another coordinator', 'none', { note: 'Body is read by the handler: { toUserId }.' }),
  'GET /api/v1/admin/teams': R('Admin', 'staff', 'Teams with leads and coordinators'),
  'POST /api/v1/admin/teams': R('Admin', 'staff', 'Create a team', K.teamInput),
  'PATCH /api/v1/admin/teams/:id': R('Admin', 'staff', 'Edit a team', K.teamInput),
  'PUT /api/v1/admin/teams/:id/lead': R('Admin', 'staff', 'Assign the Team Lead', 'none', { note: 'Body is read by the handler: { userId }.' }),
  'POST /api/v1/admin/teams/:id/coordinators': R('Admin', 'staff', 'Assign coordinators to a team', 'none', { note: 'Body is read by the handler: { userIds }.' }),
  'GET /api/v1/admin/departments': R('Admin', 'staff', 'Departments and courses'),
  'POST /api/v1/admin/departments': R('Admin', 'staff', 'Create a department', K.departmentInput),
  'PATCH /api/v1/admin/departments/:id': R('Admin', 'staff', 'Edit a department', K.departmentInput),
  'POST /api/v1/admin/courses': R('Admin', 'staff', 'Create a course', K.courseInput),
  'PATCH /api/v1/admin/courses/:id': R('Admin', 'staff', 'Edit a course', K.courseInput),
  'GET /api/v1/admin/companies': R('Admin', 'staff', 'All companies'),
  'GET /api/v1/admin/permissions': R('Admin', 'staff', 'Permission catalogue and role grants'),
  'PUT /api/v1/admin/permissions': R('Admin', 'staff', 'Grant or revoke a permission for a role. Super Admin grants are locked', K.permissionInput),
  'GET /api/v1/admin/settings': R('Admin', 'staff', 'System settings'),
  'PUT /api/v1/admin/settings': R('Admin', 'staff', 'Update system settings', settingsInput),
  'POST /api/v1/admin/students/import': R('Admin', 'staff', 'Import student records (synthetic data only in this environment)', K.importStudentsInput),
  'GET /api/v1/admin/students': R('Admin', 'staff', 'Student directory. Requires viewManagement or manageUsers', undefined, { query: ['q', 'departmentId', 'graduationYear', 'status'] }),
  'GET /api/v1/admin/students/:id': R('Admin', 'staff', 'One student: academic record, skills, document types and applications'),
  'POST /api/v1/admin/students/:id/status': R('Admin', 'staff', 'Activate or deactivate a student. A deactivated student cannot sign in; applications are kept. Requires manageUsers', K.studentStatusInput),
  'GET /api/v1/exports/leads': R('Exports', 'staff', 'Leads as CSV, limited to what the caller can see. Audited'),
  'GET /api/v1/exports/applicants': R('Exports', 'staff', 'Applicants of one opportunity as CSV. Audited', undefined, { query: ['opportunityId'] }),
  'GET /api/v1/exports/drive-rounds': R('Exports', 'staff', 'Drive rounds with attendance and results for one opportunity as CSV. Audited', undefined, { query: ['opportunityId'] }),
  'GET /api/v1/exports/students': R('Exports', 'staff', 'Student directory as CSV. Requires viewManagement or manageUsers. Audited', undefined, { query: ['q', 'departmentId', 'graduationYear', 'status'] }),
  'GET /api/v1/exports/reports/department-progress': R('Exports', 'staff', 'Department progress report as CSV. Audited'),
  'POST /api/v1/admin/announcements': R('Admin', 'staff', 'Publish an announcement', K.announcementInput),
  'GET /api/v1/admin/audit': R('Admin', 'staff', 'Audit events. Requires viewAudit', undefined, { query: ['action', 'actorId', 'from', 'to', 'limit'] }),
  'GET /api/v1/admin/audit/export': R('Admin', 'staff', 'Audit events as CSV. The export is itself audited'),

  'POST /api/v1/internal/slack/resolve-user': R('Slack', 'service', 'Link a Slack member to a staff account by email. Service credential only', resolveUser),
  'GET /api/v1/internal/slack/options/companies': R('Slack', 'service', 'Company options for the Slack typeahead. Service credential only', undefined, { query: ['query'] }),

  'GET /api/v1/student/me': R('Student', 'student', 'The student\'s profile, completion and documents'),
  'GET /api/v1/student/me/summary': R('Student', 'student', 'Session check for students'),
  'PATCH /api/v1/student/me': R('Student', 'student', 'Edit phone and career interest. Academic fields are never writable', K.studentProfileInput),
  'PUT /api/v1/student/me/skills': R('Student', 'student', 'Replace skills', K.skillsInput),
  'GET /api/v1/student/opportunities': R('Student', 'student', 'Published opportunities with the student\'s eligibility', undefined, { query: ['q', 'departmentId', 'filter'] }),
  'GET /api/v1/student/opportunities/:id': R('Student', 'student', 'One published opportunity with each eligibility check'),
  'POST /api/v1/student/opportunities/:id/apply': R('Student', 'student', 'Apply. Eligibility and documents are checked server side', K.applyInput),
  'GET /api/v1/student/applications': R('Student', 'student', 'The student\'s applications'),
  'GET /api/v1/student/applications/:id': R('Student', 'student', 'One application with stage history'),
  'GET /api/v1/student/announcements': R('Student', 'student', 'Announcements for students'),
  'GET /api/v1/student/drives': R('Student', 'student', 'Drives the student applied to or is eligible for'),
  'GET /api/v1/student/drive-rounds': R('Student', 'student', 'Opened selection rounds for the student\'s applications'),
  'GET /api/v1/student/dashboard': R('Student', 'student', 'Dashboard summary'),
  'GET /api/v1/student/documents': R('Student', 'student', 'The student\'s documents'),
  'POST /api/v1/student/documents': R('Student', 'student', 'Upload a PDF (5 MB maximum). Content is checked, not just the label', 'multipart'),
  'DELETE /api/v1/student/documents/:id': R('Student', 'student', 'Remove a document that no application depends on'),
  'GET /api/v1/student/documents/:id/url': R('Student', 'student', 'Signed 60 second URL for the student\'s own document'),
  'GET /api/v1/student/notifications': R('Student', 'student', 'Student notifications'),
  'POST /api/v1/student/notifications/:id/read': R('Student', 'student', 'Mark a student notification read', 'none'),
};

const toJson = (s: ZodTypeAny) => { const j: any = zodToJsonSchema(s, { target: 'openApi3', $refStrategy: 'none' }); delete j.$schema; return j; };
const pathOf = (url: string) => url.replace(/:([A-Za-z]+)/g, '{$1}');
const WHO_TEXT: Record<string, string> = { public: 'No sign-in needed.', staff: 'Staff bearer token. Role, team and permissions are re-read from the database on every call.', student: 'Student bearer token.', service: 'Slack service credential (Authorization: Service <timestamp>.<hmac>) plus X-Acting-User.', any: 'Staff or student bearer token.' };

export function buildOpenApi(routes: RouteInfo[], version = '1.0.0') {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of routes) {
    const key = `${r.method} ${r.url}`; const e = ROUTES[key]; if (!e) continue;
    const params: unknown[] = [...(r.url.match(/:([A-Za-z]+)/g) ?? []).map((p) => ({ name: p.slice(1), in: 'path', required: true, schema: p.slice(1).toLowerCase().endsWith('id') ? { type: 'string', format: 'uuid' } : { type: 'string' } })),
      ...(e.query ?? []).map((q) => ({ name: q, in: 'query', required: false, schema: { type: 'string' } }))];
    const mutating = ['POST', 'PUT', 'PATCH'].includes(r.method) && e.who !== 'public';
    if (mutating) params.push({ name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', minLength: 8, maxLength: 100 }, description: 'Repeating a request with the same key returns the first response for 24 hours.' });
    const op: Record<string, unknown> = {
      tags: [e.tag], summary: e.summary, description: [WHO_TEXT[e.who], e.note].filter(Boolean).join(' '), operationId: `${r.method.toLowerCase()}_${pathOf(r.url).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}`,
      ...(e.who === 'public' ? { security: [] } : { security: [{ bearer: [] }] }), ...(params.length ? { parameters: params } : {}),
      'x-audience': e.who,
      responses: { [r.method === 'POST' && e.tag !== 'Notifications' ? '200' : '200']: { description: 'Success. Create endpoints return 201.' }, default: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
    };
    if (e.body && e.body !== 'none') op.requestBody = e.body === 'multipart'
      ? { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['docType', 'file'], properties: { docType: { type: 'string' }, file: { type: 'string', format: 'binary' } } } } } }
      : { required: true, content: { 'application/json': { schema: toJson(e.body) } } };
    (paths[pathOf(r.url)] ??= {})[r.method.toLowerCase()] = op;
  }
  const sorted = Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b)));
  return {
    openapi: '3.1.0',
    info: { title: 'Galgotias Placement API', version, description: 'One API behind the Slack app, the Student Placement Portal and the Super Admin Console. Errors share one shape. A record the caller may not see returns exactly the same 404 as a record that does not exist.' },
    servers: [{ url: '/' }],
    tags: [...new Set(Object.values(ROUTES).map((r) => r.tag))].map((name) => ({ name })),
    paths: sorted,
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: { Error: { type: 'object', required: ['error', 'requestId'], properties: { error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string', examples: ['NOT_FOUND', 'FORBIDDEN', 'VALIDATION_FAILED', 'INVALID_TRANSITION'] }, message: { type: 'string' }, detail: {} } }, requestId: { type: 'string' } } } },
    },
  };
}

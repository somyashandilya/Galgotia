import { z } from 'zod';
import { AppError } from '@gu/db';
import * as K from '@gu/contracts';
import type { Ctx } from '../app.js';
import { OPP_LIST, Where, all, one, seq } from './sql.js';

const idParam = z.object({ id: z.string().uuid() });

export function registerOpportunityRoutes(x: Ctx) {
  const { app } = x; const P = '/api/v1';

  app.get(`${P}/opportunities`, async (req) => {
    x.staffOnly(req); const q = req.query as Record<string, string>;
    return x.db(req, async (c) => {
      const w = new Where();
      if (q.status) w.add('o.status = ?', q.status);
      if (q.departmentId) w.add('o.department_id = ?', q.departmentId);
      return { items: await all(c, `${OPP_LIST} ${w.sql} order by o.created_at desc, o.id limit 200`, w.vals) };
    });
  });

  app.get(`${P}/opportunities/:id`, async (req) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.db(req, async (c) => {
      const o = await one(c, `${OPP_LIST} where o.id = $1`, [id]);
      if (!o) throw new AppError('NOT_FOUND');
      const [full, crit, depts, courses, docs, reviews, drive, src] = await seq([
        () => one(c, `select jd from app.opportunities where id = $1`, [id]),
        () => one(c, `select min_cgpa as "minCgpa", class10_min as "class10Min", class12_min as "class12Min", max_active_backlogs as "maxActiveBacklogs", max_historical_backlogs as "maxHistoricalBacklogs", graduation_year as "graduationYear", required_skills as "requiredSkills", additional_criteria as "additionalCriteria" from app.opportunity_criteria where opportunity_id = $1`, [id]),
        () => all(c, `select d.id, d.name from app.opportunity_departments od join app.departments d on d.id = od.department_id where od.opportunity_id = $1 order by d.name`, [id]),
        () => all(c, `select k.id, k.name from app.opportunity_courses oc join app.courses k on k.id = oc.course_id where oc.opportunity_id = $1 order by k.name`, [id]),
        () => all(c, `select doc_type as "docType" from app.opportunity_required_documents where opportunity_id = $1 order by doc_type`, [id]),
        () => all(c, `select action, note, at, app.user_name(actor_id) as actor from app.opportunity_reviews where opportunity_id = $1 order by at`, [id]),
        () => one(c, `select id, code, drive_date as "driveDate", mode, venue, link, instructions, (select coalesce(jsonb_agg(jsonb_build_object('time', time_label, 'label', label) order by sort), '[]'::jsonb) from app.drive_schedule_items where drive_id = drives.id) as schedule from app.drives where opportunity_id = $1`, [id]),
        () => one(c, `select e.id, e.code, e.owner_id as "ownerId", app.user_name(e.owner_id) as owner, e.summary from app.engagements e where e.id = $1`, [o.engagementId]),
      ]);
      return { ...o, jd: full.jd, criteria: { ...crit, departmentIds: depts.map((d: any) => d.id), courseIds: courses.map((d: any) => d.id) }, departments: depts, courses, requiredDocuments: docs.map((d: any) => d.docType), reviews, drive: drive ?? null, engagement: src ?? null };
    });
  });

  app.patch(`${P}/opportunities/:id`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const { version, ...payload } = x.parse(K.saveOpportunityInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_opportunity', [id, payload, version ?? null]) }));
  });
  app.get(`${P}/opportunities/:id/missing`, async (req) => { x.staffOnly(req); const { id } = x.parse(idParam, req.params); return x.call(req, 'fn_opportunity_missing', [id]); });
  app.post(`${P}/opportunities/:id/submit`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_submit_opportunity', [id]) }));
  });
  app.post(`${P}/opportunities/:id/review`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.reviewInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_review_opportunity', [id, b.action, b.note ?? null]) }));
  });
  app.post(`${P}/opportunities/eligibility-preview`, async (req) => {
    x.staffOnly(req); const b = x.parse(K.opportunityInput, req.body);
    return x.call(req, 'fn_eligibility_preview', [{ departmentIds: b.departmentIds ?? [], courseIds: b.courseIds ?? [], minCgpa: b.minCgpa, class10Min: b.class10Min, class12Min: b.class12Min, maxActiveBacklogs: b.maxActiveBacklogs, maxHistoricalBacklogs: b.maxHistoricalBacklogs, graduationYear: b.graduationYear, requiredSkills: b.requiredSkills ?? [], additionalCriteria: b.additionalCriteria }]);
  });
  app.get(`${P}/opportunities/:id/applicants`, async (req) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.db(req, async (c) => {
      if (!(await one(c, `select 1 from app.opportunities where id = $1`, [id]))) throw new AppError('NOT_FOUND');
      return { items: await all(c, `select a.id, a.code, s.university_id as "universityId", s.full_name as "studentName", s.cgpa, a.current_stage as "currentStage", a.outcome, a.applied_at as "appliedAt",
        (select name from app.courses where id = s.course_id) as course from app.applications a join app.students s on s.id = a.student_id where a.opportunity_id = $1 order by a.applied_at`, [id]) };
    });
  });
  app.put(`${P}/opportunities/:id/drive`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.driveInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_drive', [id, b]) }));
  });
  app.get(`${P}/opportunities/:id/rounds`, async (req) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.call(req, 'fn_drive_rounds', [id]);
  });
  app.post(`${P}/opportunities/:id/rounds`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.roundInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_add_round', [id, b]) }));
  });
  app.put(`${P}/rounds/:id`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.roundUpdateInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_update_round', [id, b]) }));
  });
  for (const [path, fnName] of [['open', 'fn_open_round'], ['complete', 'fn_complete_round']] as const) {
    app.post(`${P}/rounds/:id/${path}`, async (req, reply) => {
      x.staffOnly(req); const { id } = x.parse(idParam, req.params);
      return x.mutate(req, reply, async () => ({ body: await x.call(req, fnName, [id]) }));
    });
  }
  app.post(`${P}/rounds/:id/attendance`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.attendanceInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_record_attendance', [id, JSON.stringify(b.entries)]) }));
  });
  app.post(`${P}/rounds/:id/results`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.roundResultsInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_record_round_results', [id, JSON.stringify(b.entries)]) }));
  });
  app.post(`${P}/opportunities/:id/finalize`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.finalizeInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_finalize_selection', [id, b.applicationIds]) }));
  });
  for (const action of ['advance', 'reject'] as const) {
    app.post(`${P}/applications/:id/${action}`, async (req, reply) => {
      x.staffOnly(req); const { id } = x.parse(idParam, req.params);
      return x.mutate(req, reply, async () => ({ body: await x.call(req, action === 'advance' ? 'fn_advance_application' : 'fn_reject_application', [id]) }));
    });
  }
  app.get(`${P}/applications/:id/documents/:docId/url`, async (req) => {
    x.staffOnly(req); const p = x.parse(z.object({ id: z.string().uuid(), docId: z.string().uuid() }), req.params);
    const path = await x.call<string>(req, 'fn_document_path', [p.docId, p.id]);
    return { url: await x.storage.signedUrl(path), expiresInSeconds: 60 };
  });
}

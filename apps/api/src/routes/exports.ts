import { z } from 'zod';
import { AppError } from '@gu/db';
import type { FastifyReply } from 'fastify';
import type { Ctx } from '../app.js';
import { toCsv } from '../csv.js';
import { ENG_LIST, all, one } from './sql.js';

const MAX_ROWS = 5000;
const STAGES = ['Applied', 'Resume Screening', 'Online Assessment', 'Technical Interview', 'HR Interview', 'Selected'];

/**
 * CSV exports. Each one reads through the caller's own database session, so row-level security decides what is included:
 * a coordinator exports only their own leads, a Team Lead only their team's. Every export is recorded in the audit log.
 */
export function registerExportRoutes(x: Ctx) {
  const { app } = x; const P = '/api/v1/exports';
  const send = (reply: FastifyReply, name: string, csv: string) => reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${name}"`).header('cache-control', 'no-store').send(csv);
  const stamp = () => new Date().toISOString().slice(0, 10);

  app.get(`${P}/leads`, async (req, reply) => {
    x.staffOnly(req);
    const csv = await x.db(req, async (c) => {
      const rows = await all(c, `${ENG_LIST} order by e.created_at desc, e.id desc limit ${MAX_ROWS}`);
      await c.query(`select app.fn_record_export('leads', $1)`, [rows.length]);
      return toCsv([{ key: 'code', label: 'Lead' }, { key: 'company', label: 'Company' }, { key: 'department', label: 'Department' }, { key: 'owner', label: 'Owner' }, { key: 'team', label: 'Team' }, { key: 'approval', label: 'Approval' },
        { key: 'status', label: 'Status' }, { key: 'conversion', label: 'Conversion' }, { key: 'source', label: 'Source' }, { key: 'recruiter', label: 'Primary recruiter' }, { key: 'submittedAt', label: 'Submitted' }, { key: 'createdAt', label: 'Created' }], rows);
    });
    return send(reply, `leads-${stamp()}.csv`, csv);
  });

  app.get(`${P}/applicants`, async (req, reply) => {
    x.staffOnly(req); const { opportunityId } = x.parse(z.object({ opportunityId: z.string().uuid() }), req.query);
    const csv = await x.db(req, async (c) => {
      const o = await one(c, `select code, title from app.opportunities where id = $1`, [opportunityId]);
      if (!o) throw new AppError('NOT_FOUND');   // same answer for missing and hidden opportunities
      const rows = await all(c, `select a.code, s.university_id as "universityId", s.full_name as "studentName", s.email, d.name as department, s.cgpa, a.current_stage as "currentStage", a.outcome, a.applied_at as "appliedAt"
        from app.applications a join app.students s on s.id = a.student_id join app.departments d on d.id = s.department_id where a.opportunity_id = $1 order by s.full_name limit ${MAX_ROWS}`, [opportunityId]);
      await c.query(`select app.fn_record_export('applicants', $1)`, [rows.length]);
      return toCsv([{ key: 'code', label: 'Application' }, { key: 'universityId', label: 'University ID' }, { key: 'studentName', label: 'Student' }, { key: 'email', label: 'Email' }, { key: 'department', label: 'Department' },
        { key: 'cgpa', label: 'CGPA' }, { key: 'stage', label: 'Stage' }, { key: 'result', label: 'Result' }, { key: 'appliedAt', label: 'Applied' }],
      rows.map((r: any) => ({ ...r, stage: STAGES[r.currentStage] ?? r.currentStage, result: r.outcome === 'rejected' ? 'Not selected' : r.currentStage === 5 ? 'Selected' : 'In process' })));
    });
    return send(reply, `applicants-${stamp()}.csv`, csv);
  });

  app.get(`${P}/drive-rounds`, async (req, reply) => {
    x.staffOnly(req); const { opportunityId } = x.parse(z.object({ opportunityId: z.string().uuid() }), req.query);
    const csv = await x.db(req, async (c) => {
      // fn_drive_rounds applies the same scope rules as the screens and answers NOT_FOUND for missing and hidden opportunities alike.
      const d = (await one(c, `select app.fn_drive_rounds($1) as r`, [opportunityId])).r as { rounds: any[] };
      const rows = d.rounds.flatMap((r) => r.participants.map((p: any) => ({ seq: r.seq, round: r.name, kind: r.kind, scheduledAt: r.scheduledAt, venue: r.venue, roundStatus: r.status,
        universityId: p.universityId, studentName: p.studentName, attended: p.attended == null ? '' : p.attended ? 'Yes' : 'No', result: p.result ?? '' })));
      await c.query(`select app.fn_record_export('drive-rounds', $1)`, [rows.length]);
      return toCsv([{ key: 'seq', label: 'Round' }, { key: 'round', label: 'Round name' }, { key: 'kind', label: 'Kind' }, { key: 'scheduledAt', label: 'Scheduled' }, { key: 'venue', label: 'Venue' }, { key: 'roundStatus', label: 'Round status' },
        { key: 'universityId', label: 'University ID' }, { key: 'studentName', label: 'Student' }, { key: 'attended', label: 'Attended' }, { key: 'result', label: 'Result' }], rows);
    });
    return send(reply, `drive-rounds-${stamp()}.csv`, csv);
  });

  app.get(`${P}/students`, async (req, reply) => {
    x.staffOnly(req); const q = x.parse(z.object({ q: z.string().max(100).optional(), departmentId: z.string().uuid().optional(), graduationYear: z.coerce.number().int().optional(), status: z.enum(['active', 'inactive']).optional() }), req.query);
    const csv = await x.db(req, async (c) => {
      const rows = ((await one(c, `select app.fn_admin_students($1::jsonb) as r`, [JSON.stringify(q)])).r.items ?? []) as Record<string, unknown>[];
      await c.query(`select app.fn_record_export('students', $1)`, [rows.length]);
      return toCsv([{ key: 'universityId', label: 'University ID' }, { key: 'fullName', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'department', label: 'Department' }, { key: 'course', label: 'Course' }, { key: 'graduationYear', label: 'Graduation year' },
        { key: 'cgpa', label: 'CGPA' }, { key: 'class10Pct', label: 'Class 10 %' }, { key: 'class12Pct', label: 'Class 12 %' }, { key: 'activeBacklogs', label: 'Active backlogs' }, { key: 'historicalBacklogs', label: 'Historical backlogs' },
        { key: 'applications', label: 'Applications' }, { key: 'selected', label: 'Selected' }, { key: 'status', label: 'Status' }], rows);
    });
    return send(reply, `students-${stamp()}.csv`, csv);
  });

  app.get(`${P}/reports/department-progress`, async (req, reply) => {
    x.staffOnly(req);
    const csv = await x.db(req, async (c) => {
      if (!(await one(c, `select (app.has_permission('viewManagement') or app.current_role() = 'teamlead') as ok`)).ok) throw new AppError('FORBIDDEN');
      const rows = (await one(c, `select app.fn_report_department_progress() as r`)).r as Record<string, unknown>[];
      await c.query(`select app.fn_record_export('reports', $1)`, [rows.length]);
      return toCsv([{ key: 'department', label: 'Department' }, { key: 'leads', label: 'Leads' }, { key: 'awaitingApproval', label: 'Awaiting approval' }, { key: 'active', label: 'Active' }, { key: 'confirmed', label: 'Confirmed' },
        { key: 'converted', label: 'Converted' }, { key: 'inReview', label: 'In review' }, { key: 'published', label: 'Published' }, { key: 'applications', label: 'Applications' }, { key: 'selected', label: 'Selected' }], rows);
    });
    return send(reply, `department-progress-${stamp()}.csv`, csv);
  });
}

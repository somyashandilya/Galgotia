import { z } from 'zod';
import { AppError, asService, withPrincipal } from '@gu/db';
import * as K from '@gu/contracts';
import type { Ctx } from '../app.js';
import { Where, all, clampLimit, decodeCursor, encodeCursor, one } from './sql.js';
import { toCsv } from '../csv.js';

const idParam = z.object({ id: z.string().uuid() });

export function registerAdminRoutes(x: Ctx) {
  const { app } = x; const P = '/api/v1/admin';
  const perm = (req: any, key: string) => x.db(req, async (c) => {
    if (!(await one(c, `select app.has_permission($1) as ok`, [key])).ok) throw new AppError('FORBIDDEN', { permission: key });
  });

  app.get(`${P}/overview`, async (req) => {
    x.staffOnly(req); await perm(req, 'manageUsers');
    return x.db(req, async (c) => ({
      counts: await one(c, `select (select count(*) from app.app_users)::int users, (select count(*) from app.teams)::int teams, (select count(*) from app.departments where active)::int departments,
        (select count(*) from app.engagements)::int engagements, (select count(*) from app.opportunities where status='published')::int published,
        (select count(*) from app.students)::int students, (select count(*) from app.applications)::int applications`),
      recentAudit: await all(c, `select id, at, action, target_label as "targetLabel", app.user_name(actor_id) as actor from app.audit_events order by id desc limit 8`),
    }));
  });

  app.get(`${P}/users`, async (req) => {
    x.staffOnly(req); await perm(req, 'manageUsers'); const q = req.query as Record<string, string>;
    return x.db(req, async (c) => {
      const w = new Where();
      if (q.q) { const like = `%${q.q.replace(/[%_]/g, '')}%`; w.add('(u.full_name ilike ? or u.email ilike ?)', like, like); }
      if (q.role) w.add('u.role = ?', q.role);
      if (q.status) w.add('u.status = ?', q.status);
      return { items: await all(c, `select u.id, u.email, u.full_name as "fullName", u.role, u.team_id as "teamId", t.name as team, u.title, u.status, u.slack_user_id is not null as "slackLinked",
        (select count(*) from app.engagements e where e.owner_id = u.id and (e.approval in ('draft','pending_approval','returned') or (e.approval = 'approved' and e.status not in ('closed','converted'))))::int as "openEngagements" from app.app_users u left join app.teams t on t.id = u.team_id ${w.sql} order by u.role, u.full_name`, w.vals) };
    });
  });
  app.post(`${P}/users`, async (req, reply) => {
    x.staffOnly(req); const b = x.parse(K.userInput, req.body);
    return x.mutate(req, reply, async () => {
      // Hosted: the id is the Supabase Auth user id created by the invite. Locally a fresh id is generated.
      const id = b.id ?? crypto.randomUUID();
      return { status: 201, body: await x.call(req, 'fn_save_user', [id, b]) };
    });
  });
  app.patch(`${P}/users/:id`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.userInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_user', [id, b]) }));
  });
  for (const [path, status] of [['deactivate', 'inactive'], ['activate', 'active']] as const) {
    app.post(`${P}/users/:id/${path}`, async (req, reply) => {
      x.staffOnly(req); const { id } = x.parse(idParam, req.params);
      return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_set_user_status', [id, status]) }));
    });
  }
  app.post(`${P}/users/:id/transfer-engagements`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(z.object({ toUserId: z.string().uuid() }), req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_transfer_engagements', [id, b.toUserId]) }));
  });

  app.get(`${P}/teams`, async (req) => {
    x.staffOnly(req); await perm(req, 'manageUsers');
    return x.db(req, async (c) => ({ items: await all(c, `select t.id, t.name, t.note, t.active, t.lead_user_id as "leadUserId", app.user_name(t.lead_user_id) as "leadName",
      (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'fullName', u.full_name, 'status', u.status) order by u.full_name), '[]'::jsonb) from app.app_users u where u.team_id = t.id and u.role = 'coordinator') as coordinators,
      (select count(*) from app.engagements e where e.team_id = t.id)::int as leads from app.teams t order by t.name`) }));
  });
  app.post(`${P}/teams`, async (req, reply) => { x.staffOnly(req); const b = x.parse(K.teamInput, req.body); return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_save_team', [null, b.name, b.note ?? null, b.active ?? true]) })); });
  app.patch(`${P}/teams/:id`, async (req, reply) => { x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.teamInput, req.body); return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_team', [id, b.name, b.note ?? null, b.active ?? true]) })); });
  app.put(`${P}/teams/:id/lead`, async (req, reply) => { x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(z.object({ userId: z.string().uuid() }), req.body); return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_set_team_lead', [id, b.userId]) })); });
  app.post(`${P}/teams/:id/coordinators`, async (req, reply) => { x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(z.object({ userId: z.string().uuid() }), req.body); return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_move_user', [b.userId, id]) })); });

  app.get(`${P}/departments`, async (req) => {
    x.staffOnly(req); await perm(req, 'configSystem');
    return x.db(req, async (c) => ({ items: await all(c, `select d.id, d.code, d.name, d.head_name as "headName", d.active,
      (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'active', k.active) order by k.name), '[]'::jsonb) from app.courses k where k.department_id = d.id) as courses from app.departments d order by d.name`) }));
  });
  app.post(`${P}/departments`, async (req, reply) => { x.staffOnly(req); const b = x.parse(K.departmentInput, req.body); return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_save_department', [null, b]) })); });
  app.patch(`${P}/departments/:id`, async (req, reply) => { x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.departmentInput, req.body); return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_department', [id, b]) })); });
  app.post(`${P}/courses`, async (req, reply) => { x.staffOnly(req); const b = x.parse(K.courseInput, req.body); return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_save_course', [null, b.departmentId, b.name, b.active ?? true]) })); });
  app.patch(`${P}/courses/:id`, async (req, reply) => { x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.courseInput, req.body); return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_course', [id, b.departmentId, b.name, b.active ?? true]) })); });

  app.get(`${P}/permissions`, async (req) => {
    x.staffOnly(req); await perm(req, 'manageUsers');
    return x.db(req, async (c) => ({
      catalog: await all(c, `select key, label, description from app.permission_catalog order by key`),
      matrix: await all(c, `select role, permission_key as key, allowed from app.role_permissions`),
      lockedSuperAdmin: true,
      visibilityRules: [
        { role: 'coordinator', sees: 'Own leads only' }, { role: 'teamlead', sees: 'Leads of their own team' },
        { role: 'manager', sees: 'All leads' }, { role: 'superadmin', sees: 'All leads' }, { role: 'student', sees: 'No leads. Published opportunities only' },
      ],
    }));
  });
  app.put(`${P}/permissions`, async (req, reply) => {
    x.staffOnly(req); const b = x.parse(K.permissionInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_set_permission', [b.role, b.key, b.allowed]) }));
  });
  app.get(`${P}/settings`, async (req) => { x.staffOnly(req); await perm(req, 'configSystem'); return x.db(req, async (c) => Object.fromEntries((await all(c, `select key, value from app.system_settings`)).map((r: any) => [r.key, r.value]))); });
  app.put(`${P}/settings`, async (req, reply) => {
    x.staffOnly(req); const b = x.parse(z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), req.body);
    return x.mutate(req, reply, async () => { for (const [k, v] of Object.entries(b)) await x.call(req, 'fn_save_setting', [k, JSON.stringify(v)]); return { body: { ok: true } }; });
  });
  app.post(`${P}/announcements`, async (req, reply) => { x.staffOnly(req); const b = x.parse(K.announcementInput, req.body); return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_post_announcement', [b.title, b.body]) })); });

  app.get(`${P}/companies`, async (req) => {
    x.staffOnly(req);
    return x.db(req, async (c) => {
      if (!(await one(c, `select (app.has_permission('manageUsers') or app.has_permission('viewManagement')) as ok`)).ok) throw new AppError('FORBIDDEN');
      return { items: await all(c, `select c.id, c.name, c.website, c.industry, c.hq_city as "hqCity", c.visibility, (select count(*) from app.engagements e where e.company_id = c.id)::int as engagements from app.companies c order by c.name`) };
    });
  });

  app.get(`${P}/audit`, async (req) => {
    x.staffOnly(req); const q = req.query as Record<string, string>; const limit = clampLimit(q.limit);
    return x.db(req, async (c) => {
      if (!(await one(c, `select (app.has_permission('manageUsers') or app.has_permission('viewManagement')) as ok`)).ok) throw new AppError('FORBIDDEN');
      const w = new Where();
      if (q.q) { const like = `%${q.q.replace(/[%_]/g, '')}%`; w.add('(a.action ilike ? or a.target_label ilike ?)', like, like); }
      if (q.actor) w.add('a.actor_id = ?', q.actor);
      if (q.action) w.add('a.action = ?', q.action);
      if (q.targetType) w.add('a.target_type = ?', q.targetType);
      if (q.from) w.add('a.at >= ?::timestamptz', q.from);
      if (q.to) w.add('a.at <= ?::timestamptz', q.to);
      const cur = q.cursor ? Number(Buffer.from(q.cursor, 'base64url').toString()) : null;
      if (cur) w.add('a.id < ?', cur);
      const rows = await all(c, `select a.id, a.at, a.actor_id as "actorId", app.user_name(a.actor_id) as actor, a.actor_role as "actorRole", a.action, a.target_type as "targetType", a.target_id as "targetId", a.target_label as "targetLabel", a.detail from app.audit_events a ${w.sql} order by a.id desc limit ${limit + 1}`, w.vals);
      const items = rows.slice(0, limit);
      return { items, nextCursor: rows.length > limit ? Buffer.from(String(items[items.length - 1].id)).toString('base64url') : null };
    });
  });
  app.get(`${P}/audit/export`, async (req, reply) => {
    x.staffOnly(req); await perm(req, 'manageUsers');
    const rows = await x.db(req, async (c) => {
      await c.query(`select app.fn_audit_export_event()`);
      return all(c, `select a.at, app.user_name(a.actor_id) as actor, a.actor_role, a.action, a.target_type, a.target_label from app.audit_events a order by a.id desc limit 5000`);
    });
    const csv = toCsv([{ key: 'at', label: 'at' }, { key: 'actor', label: 'actor' }, { key: 'actor_role', label: 'actor_role' }, { key: 'action', label: 'action' }, { key: 'target_type', label: 'target_type' }, { key: 'target_label', label: 'target_label' }], rows);
    return reply.header('content-type', 'text/csv').header('content-disposition', 'attachment; filename="audit.csv"').send(csv);
  });
  // ----- student administration: directory, record, and activate or deactivate. Academic data is changed only by import.
  app.get(`${P}/students`, async (req) => {
    x.staffOnly(req);
    const q = x.parse(z.object({ q: z.string().max(100).optional(), departmentId: z.string().uuid().optional(), graduationYear: z.coerce.number().int().optional(), status: z.enum(['active', 'inactive']).optional() }), req.query);
    return x.call(req, 'fn_admin_students', [JSON.stringify(q)]);
  });
  app.get(`${P}/students/:id`, async (req) => { x.staffOnly(req); const { id } = x.parse(idParam, req.params); return x.call(req, 'fn_admin_student', [id]); });
  app.post(`${P}/students/:id/status`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.studentStatusInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_set_student_status', [id, b.status]) }));
  });
  app.post(`${P}/students/import`, async (req, reply) => {
    x.staffOnly(req);
    if (x.cfg.NODE_ENV === 'production') throw new AppError('FORBIDDEN', { reason: 'Student import is disabled in production' });
    const b = x.parse(K.importStudentsInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_import_students', [JSON.stringify(b.rows)]) }));
  });
  void asService; void withPrincipal; void decodeCursor; void encodeCursor;
}

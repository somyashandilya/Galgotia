import { z } from 'zod';
import { AppError, asService } from '@gu/db';
import type { Ctx } from '../app.js';
import { ENG_LIST, OPP_LIST, all, one } from './sql.js';
import { signServiceCredential } from '../auth.js';

export function registerMiscRoutes(x: Ctx) {
  const { app } = x; const P = '/api/v1';

  app.get(`${P}/me`, async (req) => { x.staffOnly(req); return x.call(req, 'fn_my_permissions'); });
  app.get(`${P}/student/me/summary`, async (req) => { x.studentOnly(req); return { ok: true }; });
  app.get(`${P}/lookups`, async (req) => x.db(req, async (c) => ({
    departments: await all(c, `select d.id, d.code, d.name, d.active, (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by k.name), '[]'::jsonb) from app.courses k where k.department_id = d.id and k.active) as courses from app.departments d order by d.name`),
    teams: req.principal.kind === 'staff' ? await all(c, `select id, name from app.teams where active order by name`) : [],
    academicYear: (await one(c, `select value from app.system_settings where key = 'academic_year'`))?.value,
  })));

  app.get(`${P}/notifications`, async (req) => {
    x.staffOnly(req);
    return x.db(req, async (c) => ({ items: await all(c, `select id, kind, body, link_type as "linkType", link_id as "linkId", read_at as "readAt", created_at as "createdAt" from app.notifications order by created_at desc limit 50`) }));
  });
  app.post(`${P}/notifications/read-all`, async (req) => { x.staffOnly(req); return { updated: await x.call(req, 'fn_mark_notifications_read', [null]) }; });
  app.post(`${P}/notifications/:id/read`, async (req) => { x.staffOnly(req); const { id } = x.parse(z.object({ id: z.string().uuid() }), req.params); return { updated: await x.call(req, 'fn_mark_notifications_read', [[id]]) }; });

  app.get(`${P}/search`, async (req) => {
    x.staffOnly(req); const q = String((req.query as any).q ?? '').trim().slice(0, 100);
    if (q.length < 2) return { engagements: [], opportunities: [] };
    const like = `%${q.replace(/[%_]/g, '')}%`;
    return x.db(req, async (c) => ({
      engagements: await all(c, `${ENG_LIST} where c.name ilike $1 or e.code ilike $1 or d.name ilike $1
        or exists (select 1 from app.engagement_contacts k where k.engagement_id = e.id and (k.name ilike $1 or k.email ilike $1))
        or exists (select 1 from app.engagement_notes n where n.engagement_id = e.id and n.body ilike $1)
        or exists (select 1 from app.engagement_activities a where a.engagement_id = e.id and a.text ilike $1) order by e.created_at desc limit 25`, [like]),
      opportunities: await all(c, `${OPP_LIST} where o.title ilike $1 or o.code ilike $1 or c.name ilike $1 order by o.created_at desc limit 25`, [like]),
    }));
  });

  app.get(`${P}/reports/summary`, async (req) => { x.staffOnly(req); return x.call(req, 'fn_report_summary'); });
  app.get(`${P}/reports/department-progress`, async (req) => {
    x.staffOnly(req);
    return x.db(req, async (c) => {
      const ok = await one(c, `select (app.has_permission('viewManagement') or app.current_role() = 'teamlead') as ok`);
      if (!ok.ok) throw new AppError('FORBIDDEN');
      return { items: (await one(c, `select app.fn_report_department_progress() as r`)).r };
    });
  });
  app.get(`${P}/reports/team-comparison`, async (req) => {
    x.staffOnly(req);
    return x.db(req, async (c) => {
      if (!(await one(c, `select app.has_permission('viewManagement') as ok`)).ok) throw new AppError('FORBIDDEN');
      return { items: (await one(c, `select app.fn_report_team_comparison() as r`)).r };
    });
  });

  // ----- Slack plumbing. Only reachable with the Slack service credential.
  const slackOnly = (req: any) => {
    if (!String(req.headers.authorization ?? '').startsWith('Service ')) throw new AppError('FORBIDDEN');
  };
  app.post(`${P}/internal/slack/resolve-user`, async (req) => {
    slackOnly(req);
    const b = x.parse(z.object({ slackUserId: z.string().regex(/^[UW][A-Z0-9]{2,}$/), email: z.string().email() }), req.body);
    const r = await asService(x.pool, async (c) => {
      const u = await c.query(`select id, role, slack_user_id from app.app_users where email = $1 and status = 'active'`, [b.email.toLowerCase()]);
      const row = u.rows[0];
      if (!row) return null;
      if (row.slack_user_id && row.slack_user_id !== b.slackUserId) return null;   // already linked to someone else
      if (!row.slack_user_id) await c.query(`update app.app_users set slack_user_id = $2 where id = $1`, [row.id, b.slackUserId]);
      return { userId: row.id as string, role: row.role as string };
    });
    if (!r) throw new AppError('NOT_LINKED', null, 404);
    return r;
  });
  app.get(`${P}/internal/slack/options/companies`, async (req) => {
    slackOnly(req); const q = String((req.query as any).query ?? '').trim().slice(0, 100);
    return x.db(req, async (c) => {
      const items = await all(c, `select id, name from app.companies where name ilike $1 order by name limit 20`, [`%${q.replace(/[%_]/g, '')}%`]);
      return { options: items.map((i: any) => ({ text: { type: 'plain_text', text: i.name.slice(0, 75) }, value: i.id })) };
    });
  });
  void signServiceCredential;
}

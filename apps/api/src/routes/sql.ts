import type pg from 'pg';

export const ENG_LIST = `
select e.id, e.code, c.name as company, e.company_id as "companyId", d.name as department, d.code as "departmentCode", e.department_id as "departmentId",
  e.owner_id as "ownerId", app.user_name(e.owner_id) as owner, t.name as team, e.team_id as "teamId",
  e.approval, e.status, e.conversion, e.source, e.summary, e.submitted_at as "submittedAt", e.created_at as "createdAt",
  e.updated_at as "updatedAt", e.version, e.opportunity_id as "opportunityId",
  (select k.name from app.engagement_contacts k where k.engagement_id = e.id and k.is_primary limit 1) as recruiter
from app.engagements e
join app.companies c on c.id = e.company_id
join app.departments d on d.id = e.department_id
left join app.teams t on t.id = e.team_id`;

export const OPP_LIST = `
select o.id, o.code, o.title, c.name as company, o.company_id as "companyId", d.name as department, o.department_id as "departmentId",
  o.status, o.employment_type as "employmentType", o.location, o.compensation_label as "compensationLabel", o.openings, o.deadline,
  o.engagement_id as "engagementId", o.created_by as "createdBy", app.user_name(o.created_by) as "createdByName",
  o.submitted_at as "submittedAt", o.published_at as "publishedAt", o.review_note as "reviewNote", o.version,
  (select count(*) from app.applications a where a.opportunity_id = o.id)::int as applications
from app.opportunities o
join app.companies c on c.id = o.company_id
join app.departments d on d.id = o.department_id`;

export function encodeCursor(ts: unknown, id: string) { return Buffer.from(`${new Date(ts as string).toISOString()}|${id}`).toString('base64url'); }
export function decodeCursor(c?: string): { ts: string; id: string } | null {
  if (!c) return null;
  const [ts, id] = Buffer.from(c, 'base64url').toString().split('|');
  if (!ts || !id || Number.isNaN(Date.parse(ts)) || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return { ts, id };
}
export const clampLimit = (v: unknown) => Math.min(100, Math.max(1, Number(v) || 25));

/** Builds a WHERE clause from optional filters without string-concatenating values. */
export class Where {
  parts: string[] = []; vals: unknown[] = [];
  add(sql: string, ...v: unknown[]) {
    let s = sql; v.forEach((x) => { this.vals.push(x); s = s.replace('?', `$${this.vals.length}`); }); this.parts.push(s); return this;
  }
  get sql() { return this.parts.length ? 'where ' + this.parts.join(' and ') : ''; }
}

export async function one(c: pg.PoolClient, sql: string, vals: unknown[] = []) { return (await c.query(sql, vals)).rows[0]; }
export async function all(c: pg.PoolClient, sql: string, vals: unknown[] = []) { return (await c.query(sql, vals)).rows; }

/** Runs the given thunks one after another (pg does not support concurrent queries on one connection). */
export async function seq(items: Array<() => Promise<unknown>>): Promise<any[]> {
  const out: unknown[] = [];
  for (const it of items) out.push(await it());
  return out;
}

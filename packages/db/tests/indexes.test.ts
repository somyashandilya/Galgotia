import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import { resetDb, pool, asService } from './helpers';

beforeAll(() => resetDb());
afterAll(() => pool.end());

// Foreign keys on these columns are used in joins, filters, RLS predicates or cascades, so each needs a usable index.
// Audit-actor columns (created_by, recorded_by, actor_id and similar) are intentionally not listed.
const NEEDS_INDEX: [string, string][] = [['app_users', 'team_id'], ['application_stage_history', 'application_id'], ['engagement_notes', 'engagement_id'], ['engagement_outcomes', 'engagement_id'],
  ['engagements', 'department_id'], ['opportunities', 'company_id'], ['opportunities', 'department_id'], ['opportunity_reviews', 'opportunity_id'], ['opportunity_courses', 'course_id'],
  ['opportunity_departments', 'department_id'], ['students', 'department_id'], ['students', 'course_id'], ['notification_outbox', 'notification_id']];

describe('schema hygiene', () => {
  it('every listed foreign key column leads an index', async () => {
    const rows = (await asService(pool, (c) => c.query(`select t.relname as tbl, a.attname as col from pg_index i join pg_class t on t.oid = i.indrelid join pg_attribute a on a.attrelid = t.oid and a.attnum = i.indkey[0]
      where t.relnamespace = 'app'::regnamespace`))).rows.map((r: any) => `${r.tbl}.${r.col}`);
    expect(NEEDS_INDEX.filter(([t, c]) => !rows.includes(`${t}.${c}`))).toEqual([]);
  });
  it('every table has a primary key and row-level security on', async () => {
    const noPk = (await asService(pool, (c) => c.query(`select relname from pg_class where relnamespace = 'app'::regnamespace and relkind = 'r' and not exists (select 1 from pg_constraint where conrelid = pg_class.oid and contype = 'p')`))).rows;
    const noRls = (await asService(pool, (c) => c.query(`select relname from pg_class where relnamespace = 'app'::regnamespace and relkind = 'r' and not relrowsecurity`))).rows;
    expect(noPk).toEqual([]); expect(noRls).toEqual([]);
  });
});

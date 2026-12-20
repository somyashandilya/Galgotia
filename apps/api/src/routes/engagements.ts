import { z } from 'zod';
import { AppError } from '@gu/db';
import * as K from '@gu/contracts';
import type { Ctx } from '../app.js';
import { ENG_LIST, Where, all, clampLimit, decodeCursor, encodeCursor, one, seq } from './sql.js';

const idParam = z.object({ id: z.string().uuid() });

export function registerEngagementRoutes(x: Ctx) {
  const { app } = x;
  const P = '/api/v1';

  // ----- company typeahead and duplicate check (rate limited harder to slow existence probing)
  const probe = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  app.get(`${P}/companies`, probe, async (req) => {
    x.staffOnly(req);
    const q = String((req.query as any).query ?? '').trim().slice(0, 100);
    return x.db(req, async (c) => {
      const w = new Where().add('true');
      if (q) w.add(`c.name ilike ?`, `%${q.replace(/[%_]/g, '')}%`);
      const items = await all(c, `select c.id, c.name, c.website, c.industry, c.hq_city as "hqCity" from app.companies c ${w.sql} order by c.name limit 20`, w.vals);
      return { items };
    });
  });
  app.get(`${P}/companies/:id`, async (req) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.db(req, async (c) => {
      const r = await one(c, `select c.id, c.name, c.website, c.industry, c.hq_city as "hqCity" from app.companies c where c.id = $1`, [id]);
      if (!r) throw new AppError('NOT_FOUND'); return r;
    });
  });
  app.post(`${P}/companies/duplicate-check`, probe, async (req) => {
    x.staffOnly(req);
    const b = x.parse(z.object({ companyName: z.string().trim().min(1).max(200), departmentId: z.string().uuid(), excludeEngagementId: z.string().uuid().optional() }), req.body);
    return x.call(req, 'fn_check_duplicate', [b.companyName, b.departmentId, b.excludeEngagementId ?? null]);
  });
  app.get(`${P}/companies/:id/engagements`, async (req) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.db(req, async (c) => ({ items: await all(c, `${ENG_LIST} where e.company_id = $1 order by e.created_at desc`, [id]) }));
  });

  // ----- create / list / detail
  app.post(`${P}/engagements`, async (req, reply) => {
    x.staffOnly(req);
    const body = x.parse(K.createEngagementInput, req.body);
    const submit = (req.query as any).submit === 'true';
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_create_engagement', [{ ...body, submit }]) }));
  });

  app.get(`${P}/engagements`, async (req) => {
    x.staffOnly(req);
    const q = req.query as Record<string, string>;
    const limit = clampLimit(q.limit); const cur = decodeCursor(q.cursor);
    return x.db(req, async (c) => {
      const w = new Where();
      if (q.q) { const like = `%${q.q.replace(/[%_]/g, '').slice(0, 100)}%`; w.add(`(c.name ilike ? or e.code ilike ? or d.name ilike ? or exists (select 1 from app.engagement_contacts k where k.engagement_id = e.id and k.name ilike ?))`, like, like, like, like); }
      if (q.departmentId) w.add('e.department_id = ?', q.departmentId);
      if (q.ownerId) w.add('e.owner_id = ?', q.ownerId);
      if (q.teamId) w.add('e.team_id = ?', q.teamId);
      if (q.approval) w.add('e.approval = ?', q.approval);
      if (q.status) w.add('e.status = ?', q.status);
      if (q.conversion) w.add('e.conversion = ?', q.conversion);
      if (cur) w.add('(e.created_at, e.id) < (?::timestamptz, ?::uuid)', cur.ts, cur.id);
      const rows = await all(c, `${ENG_LIST} ${w.sql} order by e.created_at desc, e.id desc limit ${limit + 1}`, w.vals);
      const items = rows.slice(0, limit);
      return { items, nextCursor: rows.length > limit ? encodeCursor(items[items.length - 1].createdAt, items[items.length - 1].id) : null };
    });
  });

  app.get(`${P}/engagements/queues/pending-approval`, async (req) => {
    x.staffOnly(req);
    return x.db(req, async (c) => ({ items: await all(c, `${ENG_LIST} where e.approval = 'pending_approval' order by e.submitted_at asc nulls last, e.id`) }));
  });
  app.get(`${P}/engagements/queues/conversions`, async (req) => {
    x.staffOnly(req);
    return x.db(req, async (c) => ({
      requested: await all(c, `${ENG_LIST} where e.conversion = 'requested' order by e.conv_requested_at asc`),
      confirmed: await all(c, `${ENG_LIST} where e.status = 'participation_confirmed' and e.conversion = 'none' order by e.updated_at`),
      converted: await all(c, `${ENG_LIST} where e.conversion = 'converted' order by e.updated_at desc limit 20`),
    }));
  });

  app.get(`${P}/engagements/:id`, async (req) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.db(req, async (c) => {
      const e = await one(c, `${ENG_LIST} where e.id = $1`, [id]);
      if (!e) throw new AppError('NOT_FOUND');
      const [co, contacts, conf, outcomes, acts, notes, approvals, conv] = await seq([
        () => one(c, `select id, name, website, industry, hq_city as "hqCity", visibility from app.companies where id = $1`, [e.companyId]),
        () => all(c, `select id, name, title, email, phone, is_primary as "isPrimary" from app.engagement_contacts where engagement_id = $1 order by is_primary desc, created_at`, [id]),
        () => one(c, `select confirmed_on as "confirmedOn", contact_id as "contactId", mode, details, app.user_name(recorded_by) as "recordedBy" from app.engagement_confirmations where engagement_id = $1`, [id]),
        () => all(c, `select id, recorded_on as "recordedOn", text, app.user_name(recorded_by) as "recordedBy" from app.engagement_outcomes where engagement_id = $1 order by recorded_on desc, id`, [id]),
        () => all(c, `select id, type, text, occurred_at as "occurredAt", app.user_name(actor_id) as actor from app.engagement_activities where engagement_id = $1 order by occurred_at desc, id desc limit 25`, [id]),
        () => all(c, `select id, body, created_at as "createdAt", app.user_name(author_id) as author, author_id as "authorId" from app.engagement_notes where engagement_id = $1 order by created_at desc`, [id]),
        () => all(c, `select id, action, reason, at, app.user_name(actor_id) as actor from app.engagement_approvals where engagement_id = $1 order by at`, [id]),
        () => one(c, `select conv_requested_at as "requestedAt", conv_roles as roles, conv_openings as openings, conv_timeline as timeline, conv_note as note, converted_at as "convertedAt", app.user_name(converted_by) as "convertedBy" from app.engagements where id = $1`, [id]),
      ]);
      const decision = await one(c, `select decision_reason as reason, decided_at as "decidedAt", app.user_name(decided_by) as "decidedBy" from app.engagements where id = $1`, [id]);
      const ow = await one(c, `select owner_id as "ownerId" from app.engagements where id = $1`, [id]);
      return { ...e, isOwner: ow?.ownerId === req.principal.id, company: co, contacts, confirmation: conf ?? null, outcomes, activities: acts, notes, approvals, conversionInfo: conv, decision };
    });
  });

  app.patch(`${P}/engagements/:id`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.updateEngagementInput, req.body);
    const { version, ...payload } = b;
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_update_engagement', [id, payload, version ?? null]) }));
  });
  app.post(`${P}/engagements/:id/submit`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_submit_engagement', [id]) }));
  });
  for (const action of ['approve', 'return', 'reject'] as const) {
    app.post(`${P}/engagements/:id/${action}`, async (req, reply) => {
      x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.reasonInput, req.body);
      return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_decide_engagement', [id, action, b.reason ?? null]) }));
    });
  }
  app.post(`${P}/engagements/:id/status`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.statusInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_set_engagement_status', [id, b.status]) }));
  });
  app.post(`${P}/engagements/:id/confirmation`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.confirmationInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_record_confirmation', [id, b]) }));
  });
  app.post(`${P}/engagements/:id/activities`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.activityInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_add_activity', [id, b.type, b.text]) }));
  });
  app.post(`${P}/engagements/:id/notes`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.noteInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_add_note', [id, b.body]) }));
  });
  app.post(`${P}/engagements/:id/outcomes`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.outcomeInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_add_outcome', [id, b.text, b.recordedOn ?? null]) }));
  });
  app.post(`${P}/engagements/:id/contacts`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.contactInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_add_contact', [id, b]) }));
  });
  app.post(`${P}/engagements/:id/conversion-request`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.conversionRequestInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_request_conversion', [id, b]) }));
  });
  app.post(`${P}/engagements/:id/convert`, async (req, reply) => {
    x.staffOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.convertInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_convert_engagement', [id, b.opportunity ?? {}, b.submit ?? false]) }));
  });
}

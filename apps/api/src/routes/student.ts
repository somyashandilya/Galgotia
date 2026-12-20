import { z } from 'zod';
import { AppError, asService } from '@gu/db';
import * as K from '@gu/contracts';
import type { Ctx } from '../app.js';
import { LocalStorage } from '../storage.js';
import { all, one } from './sql.js';
import { randomUUID } from 'node:crypto';

const idParam = z.object({ id: z.string().uuid() });

export function registerStudentRoutes(x: Ctx) {
  const { app } = x; const P = '/api/v1/student';

  app.get(`${P}/me`, async (req) => { x.studentOnly(req); return x.call(req, 'fn_student_profile'); });
  app.patch(`${P}/me`, async (req, reply) => {
    x.studentOnly(req); const b = x.parse(K.studentProfileInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_student_profile', [b]) }));
  });
  app.put(`${P}/me/skills`, async (req, reply) => {
    x.studentOnly(req); const b = x.parse(K.skillsInput, req.body);
    return x.mutate(req, reply, async () => ({ body: await x.call(req, 'fn_save_student_profile', [{ skills: b.skills }]) }));
  });

  app.get(`${P}/opportunities`, async (req) => {
    x.studentOnly(req); const q = req.query as Record<string, string>;
    return { items: await x.call(req, 'fn_list_student_opportunities', [{ q: q.q, departmentId: q.departmentId, filter: q.filter }]) };
  });
  app.get(`${P}/opportunities/:id`, async (req) => { x.studentOnly(req); const { id } = x.parse(idParam, req.params); return x.call(req, 'fn_get_student_opportunity', [id]); });
  app.post(`${P}/opportunities/:id/apply`, async (req, reply) => {
    x.studentOnly(req); const { id } = x.parse(idParam, req.params); const b = x.parse(K.applyInput, req.body);
    return x.mutate(req, reply, async () => ({ status: 201, body: await x.call(req, 'fn_apply', [id, b.documentIds ?? null]) }));
  });

  app.get(`${P}/applications`, async (req) => { x.studentOnly(req); return { items: await x.call(req, 'fn_student_applications') }; });
  app.get(`${P}/applications/:id`, async (req) => { x.studentOnly(req); const { id } = x.parse(idParam, req.params); return x.call(req, 'fn_student_application', [id]); });
  app.get(`${P}/drives`, async (req) => { x.studentOnly(req); return { items: await x.call(req, 'fn_student_drives') }; });
  app.get(`${P}/drive-rounds`, async (req) => { x.studentOnly(req); return { items: await x.call(req, 'fn_student_drive_rounds') }; });
  app.get(`${P}/announcements`, async (req) => {
    x.studentOnly(req);
    return x.db(req, async (c) => ({ items: await all(c, `select id, title, body, published_at as "publishedAt" from app.announcements where audience = 'students' order by published_at desc limit 20`) }));
  });

  app.get(`${P}/dashboard`, async (req) => {
    x.studentOnly(req);
    const [profile, opps, apps, drives] = await Promise.all([
      x.call<any>(req, 'fn_student_profile'),
      x.call<any[]>(req, 'fn_list_student_opportunities', [{}]),
      x.call<any[]>(req, 'fn_student_applications'),
      x.call<any[]>(req, 'fn_student_drives'),
    ]);
    const announcements = await x.db(req, (c) => all(c, `select id, title, body, published_at as "publishedAt" from app.announcements order by published_at desc limit 3`));
    return {
      profile: { fullName: profile.fullName, completion: profile.completion, department: profile.department, course: profile.course },
      counts: { open: opps.filter((o) => !o.closed).length, eligible: opps.filter((o) => o.eligible && !o.closed).length, applications: apps.length, active: apps.filter((a) => a.outcome === 'active').length },
      eligibleOpportunities: opps.filter((o) => o.eligible && !o.closed && !o.applied).slice(0, 5),
      recentApplications: apps.slice(0, 5), upcomingDrives: drives.slice(0, 5), announcements,
    };
  });

  app.get(`${P}/notifications`, async (req) => {
    x.studentOnly(req);
    return x.db(req, async (c) => ({ items: await all(c, `select id, kind, body, link_type as "linkType", link_id as "linkId", read_at as "readAt", created_at as "createdAt" from app.notifications order by created_at desc limit 50`) }));
  });
  app.post(`${P}/notifications/:id/read`, async (req) => { x.studentOnly(req); const { id } = x.parse(idParam, req.params); return { updated: await x.call(req, 'fn_mark_notifications_read', [[id]]) }; });

  // ----- documents (private storage, PDF only, 5 MB)
  app.get(`${P}/documents`, async (req) => { x.studentOnly(req); const p = await x.call<any>(req, 'fn_student_profile'); return { items: p.documents }; });
  app.post(`${P}/documents`, async (req, reply) => {
    x.studentOnly(req);
    const file = await req.file();
    if (!file) throw new AppError('VALIDATION_FAILED', { fields: ['file'] });
    const docType = x.parse(K.docTypeEnum, (file.fields.docType as any)?.value);
    const buf = await file.toBuffer();
    if (file.file.truncated || buf.length > 5 * 1024 * 1024) throw new AppError('VALIDATION_FAILED', { fields: ['file'], reason: 'File is larger than 5 MB' });
    if (buf.length < 8 || buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new AppError('VALIDATION_FAILED', { fields: ['file'], reason: 'Only PDF files are accepted' });
    const path = `${req.principal.id}/${docType}/${randomUUID()}.pdf`;
    await x.storage.put(path, buf);
    const r = await x.call<{ id: string }>(req, 'fn_register_document', [docType, path, file.filename || 'document.pdf', buf.length]);
    return reply.status(201).send(r);
  });
  app.get(`${P}/documents/:id/url`, async (req) => {
    x.studentOnly(req); const { id } = x.parse(idParam, req.params);
    const path = await x.call<string>(req, 'fn_document_path', [id, null]);
    return { url: await x.storage.signedUrl(path), expiresInSeconds: 60 };
  });
  app.delete(`${P}/documents/:id`, async (req) => { x.studentOnly(req); const { id } = x.parse(idParam, req.params); return x.call(req, 'fn_remove_document', [id]); });

  // Local storage reads (development only). The URL is signed and expires after 60 seconds.
  app.get('/api/v1/storage/local', async (req, reply) => {
    if (!(x.storage instanceof LocalStorage)) throw new AppError('NOT_FOUND');
    const q = req.query as Record<string, string>;
    if (!q.p || !q.sig || !x.storage.verify(q.p, Number(q.exp), q.sig)) throw new AppError('FORBIDDEN');
    return reply.header('content-type', 'application/pdf').header('content-disposition', 'inline').send(await x.storage.read(q.p));
  });
  void asService; void one;
}

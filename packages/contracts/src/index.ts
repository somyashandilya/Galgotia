import { z } from 'zod';

export const uuid = z.string().uuid();
const optStr = z.string().trim().max(2000).optional().nullable();
const email = z.string().trim().toLowerCase().email().max(200);

export const industryEnum = z.enum(['professional_services', 'it_services', 'consulting_technology', 'banking_finance', 'manufacturing', 'legal_services', 'education', 'other']);
export const sourceEnum = z.enum(['alumni_referral', 'cold_outreach', 'recruiter_inbound', 'previous_year_partner', 'career_fair', 'other']);
export const activityTypeEnum = z.enum(['call', 'email', 'meeting', 'message', 'other']);
export const docTypeEnum = z.enum(['resume', 'class10_marksheet', 'class12_marksheet', 'semester_marksheets', 'photo_id', 'cover_letter', 'portfolio']);
export const employmentEnum = z.enum(['full_time', 'internship', 'internship_ppo']);
export const roleEnum = z.enum(['superadmin', 'manager', 'teamlead', 'coordinator']);

export const contactInput = z.object({ name: z.string().trim().min(1).max(200), title: optStr, email: email.optional().nullable().or(z.literal('').transform(() => null)), phone: optStr });

export const createEngagementInput = z.object({
  company: z.object({ id: uuid.optional(), name: z.string().trim().max(200).optional(), website: optStr, industry: industryEnum.optional().nullable(), hqCity: optStr }),
  departmentId: uuid,
  source: sourceEnum.optional().nullable(),
  summary: optStr,
  contact: contactInput,
  note: optStr,
  status: z.enum(['identified', 'contacted', 'in_discussion']).optional(),
});
export const updateEngagementInput = z.object({
  version: z.number().int().optional(),
  summary: optStr, source: sourceEnum.optional().nullable(),
  company: z.object({ website: optStr, industry: industryEnum.optional().nullable(), hqCity: optStr }).optional(),
  contact: contactInput.partial().optional(),
});
export const reasonInput = z.object({ reason: z.string().trim().max(2000).optional() });
export const statusInput = z.object({ status: z.enum(['identified', 'contacted', 'in_discussion', 'on_hold', 'closed']) });
export const confirmationInput = z.object({ confirmedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), contactId: uuid.optional().nullable(), mode: z.enum(['Email', 'Call', 'Meeting', 'Message']).optional().nullable(), details: z.string().trim().min(1).max(4000) });
export const activityInput = z.object({ type: activityTypeEnum, text: z.string().trim().min(1).max(4000) });
export const noteInput = z.object({ body: z.string().trim().min(1).max(4000) });
export const outcomeInput = z.object({ text: z.string().trim().min(1).max(4000), recordedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export const conversionRequestInput = z.object({ roles: z.string().trim().min(1).max(500), openings: z.number().int().positive().max(100000), timeline: optStr, note: optStr });

export const opportunityInput = z.object({
  title: z.string().trim().max(300).optional(), employmentType: employmentEnum.optional(), jd: z.string().max(20000).optional().nullable(),
  location: optStr, compensationLabel: optStr, compensationLpa: z.number().nonnegative().optional().nullable(),
  openings: z.number().int().positive().optional().nullable(), deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  departmentIds: z.array(uuid).optional(), courseIds: z.array(uuid).optional(),
  minCgpa: z.number().min(0).max(10).optional().nullable(), class10Min: z.number().min(0).max(100).optional().nullable(), class12Min: z.number().min(0).max(100).optional().nullable(),
  maxActiveBacklogs: z.number().int().min(0).optional().nullable(), maxHistoricalBacklogs: z.number().int().min(0).optional().nullable(),
  graduationYear: z.number().int().min(2000).max(2100).optional().nullable(),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(50).optional(), additionalCriteria: optStr, requiredDocuments: z.array(docTypeEnum).optional(),
});
export const saveOpportunityInput = opportunityInput.extend({ version: z.number().int().optional() });
export const convertInput = z.object({ submit: z.boolean().optional(), opportunity: opportunityInput.optional() });
export const reviewInput = z.object({ action: z.enum(['approve', 'return']), note: z.string().trim().max(2000).optional() });
export const driveInput = z.object({
  driveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(), mode: z.enum(['onsite', 'online']).optional().nullable(),
  venue: optStr, link: z.string().url().max(500).optional().nullable().or(z.literal('').transform(() => null)), instructions: optStr,
  schedule: z.array(z.object({ time: z.string().max(20), label: z.string().max(200) })).max(30).optional(),
});

export const studentProfileInput = z.object({ phone: z.string().trim().max(40).optional().nullable(), careerInterest: z.string().trim().max(300).optional().nullable() });
export const skillsInput = z.object({ skills: z.array(z.string().trim().min(1).max(80)).max(40) });
export const applyInput = z.object({ documentIds: z.array(uuid).optional() });

export const userInput = z.object({ id: uuid.optional(), email: email.optional(), fullName: z.string().trim().min(1).max(200).optional(), role: roleEnum.optional(), teamId: uuid.optional().nullable(), title: optStr });
export const teamInput = z.object({ name: z.string().trim().min(1).max(100), note: optStr, active: z.boolean().optional() });
export const departmentInput = z.object({ code: z.string().trim().min(2).max(10).optional(), name: z.string().trim().min(1).max(100).optional(), headName: optStr, active: z.boolean().optional(), courses: z.array(z.string().trim().min(1).max(100)).optional() });
export const courseInput = z.object({ departmentId: uuid, name: z.string().trim().min(1).max(100), active: z.boolean().optional() });
export const permissionInput = z.object({ role: roleEnum, key: z.string().max(50), allowed: z.boolean() });
export const announcementInput = z.object({ title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(4000) });
export const importStudentsInput = z.object({ rows: z.array(z.object({
  id: uuid.optional(), universityId: z.string().max(40), fullName: z.string().max(200), email, phone: z.string().max(40).optional(), department: z.string().max(10), course: z.string().max(100),
  graduationYear: z.number().int(), cgpa: z.number().min(0).max(10), class10: z.number().min(0).max(100), class12: z.number().min(0).max(100),
  activeBacklogs: z.number().int().min(0).optional(), historicalBacklogs: z.number().int().min(0).optional(),
})).max(500) });

export const ENGAGEMENT_STATUS_LABEL: Record<string, string> = {
  identified: 'Identified', contacted: 'Contacted', in_discussion: 'In Discussion', participation_confirmed: 'Participation Confirmed',
  on_hold: 'On Hold', closed: 'Closed (Not proceeding)', converted: 'Converted',
};
export const APPROVAL_LABEL: Record<string, string> = { draft: 'Draft', pending_approval: 'Pending Approval', returned: 'Returned for modification', rejected: 'Rejected', approved: 'Approved' };
export const STAGES = ['Applied', 'Resume Screening', 'Online Assessment', 'Technical Interview', 'HR Interview', 'Selected'] as const;

// Placement drive rounds
export const roundInput = z.object({
  name: z.string().trim().min(1).max(100), kind: z.enum(['aptitude', 'group_discussion', 'technical', 'hr', 'other']).optional(),
  scheduledAt: z.string().datetime({ offset: true }).optional().nullable(), venue: z.string().trim().max(300).optional().nullable(),
});
export const roundUpdateInput = roundInput.partial();
export const attendanceInput = z.object({ entries: z.array(z.object({ applicationId: z.string().uuid(), attended: z.boolean() })).min(1).max(500) });
export const roundResultsInput = z.object({ entries: z.array(z.object({ applicationId: z.string().uuid(), result: z.enum(['passed', 'failed']) })).min(1).max(500) });
export const finalizeInput = z.object({ applicationIds: z.array(z.string().uuid()).max(500) });

export const studentStatusInput = z.object({ status: z.enum(['active', 'inactive']) });

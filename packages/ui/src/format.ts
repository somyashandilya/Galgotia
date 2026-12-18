const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Dates are always shown as dd MMM yyyy (Asia/Kolkata). */
export function fmtDate(v?: string | Date | null): string {
  if (!v) return '';
  const s = typeof v === 'string' ? v : v.toISOString();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00+05:30') : new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'numeric', year: 'numeric' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g('day')} ${MONTHS[Number(g('month')) - 1]} ${g('year')}`;
}
export function fmtDateTime(v?: string | Date | null): string {
  if (!v) return '';
  const d = new Date(v);
  const t = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${fmtDate(d)}, ${t}`;
}
export const APPROVAL_LABEL: Record<string, string> = { draft: 'Draft', pending_approval: 'Pending Approval', returned: 'Returned for modification', rejected: 'Rejected', approved: 'Approved' };
export const STATUS_LABEL: Record<string, string> = { identified: 'Identified', contacted: 'Contacted', in_discussion: 'In Discussion', participation_confirmed: 'Participation Confirmed', on_hold: 'On Hold', closed: 'Closed (Not proceeding)', converted: 'Converted' };
export const OPP_LABEL: Record<string, string> = { draft: 'Draft', pending_review: 'Pending Review', returned: 'Returned for changes', published: 'Published' };
export const ROLE_LABEL: Record<string, string> = { superadmin: 'Super Admin', manager: 'Placement Manager', teamlead: 'Team Lead', coordinator: 'Placement Coordinator' };
export const EMP_LABEL: Record<string, string> = { full_time: 'Full-time', internship: 'Internship', internship_ppo: 'Internship with PPO' };
export const SOURCE_LABEL: Record<string, string> = { alumni_referral: 'Alumni referral', cold_outreach: 'Cold outreach', recruiter_inbound: 'Recruiter inbound', previous_year_partner: 'Previous year partner', career_fair: 'Career fair', other: 'Other' };
export const INDUSTRY_LABEL: Record<string, string> = { professional_services: 'Professional Services', it_services: 'IT Services', consulting_technology: 'Consulting & Technology', banking_finance: 'Banking & Finance', manufacturing: 'Manufacturing', legal_services: 'Legal Services', education: 'Education', other: 'Other' };
export const DOC_LABEL: Record<string, string> = { resume: 'Resume', class10_marksheet: 'Class 10 marksheet', class12_marksheet: 'Class 12 marksheet', semester_marksheets: 'Semester marksheets', photo_id: 'Photo ID', cover_letter: 'Cover letter', portfolio: 'Portfolio' };
export const STAGES = ['Applied', 'Resume Screening', 'Online Assessment', 'Technical Interview', 'HR Interview', 'Selected'];
export const badgeFor = (kind: 'approval' | 'status' | 'opp', v: string) => {
  const m: Record<string, string> = { draft: 'gray', pending_approval: 'amber', returned: 'amber', rejected: 'red', approved: 'green', identified: 'gray', contacted: 'blue', in_discussion: 'blue', participation_confirmed: 'green', on_hold: 'amber', closed: 'gray', converted: 'navy', pending_review: 'amber', published: 'green' };
  void kind; return m[v] ?? 'gray';
};
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

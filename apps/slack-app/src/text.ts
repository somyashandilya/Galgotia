export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** dd MMM yyyy in Asia/Kolkata. */
export function fmtDate(v?: string | Date | null): string {
  if (!v) return '';
  const s = typeof v === 'string' ? v : v.toISOString();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00+05:30') : new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'numeric', year: 'numeric' }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g('day')} ${MONTHS[Number(g('month')) - 1]} ${g('year')}`;
}
export const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const APPROVAL: Record<string, string> = { draft: 'Draft', pending_approval: 'Pending approval', returned: 'Returned for modification', rejected: 'Rejected', approved: 'Approved' };
export const STATUS: Record<string, string> = { identified: 'Identified', contacted: 'Contacted', in_discussion: 'In discussion', participation_confirmed: 'Participation confirmed', on_hold: 'On hold', closed: 'Closed', converted: 'Converted' };
export const OPP: Record<string, string> = { draft: 'Draft', pending_review: 'Pending review', returned: 'Returned for changes', published: 'Published' };
export const SOURCES: [string, string][] = [['alumni_referral', 'Alumni referral'], ['cold_outreach', 'Cold outreach'], ['recruiter_inbound', 'Recruiter inbound'], ['previous_year_partner', 'Previous year partner'], ['career_fair', 'Career fair'], ['other', 'Other']];
export const INDUSTRIES: [string, string][] = [['professional_services', 'Professional Services'], ['it_services', 'IT Services'], ['consulting_technology', 'Consulting and Technology'], ['banking_finance', 'Banking and Finance'], ['manufacturing', 'Manufacturing'], ['legal_services', 'Legal Services'], ['education', 'Education'], ['other', 'Other']];
export const EMPLOYMENT: [string, string][] = [['full_time', 'Full-time'], ['internship', 'Internship'], ['internship_ppo', 'Internship with PPO']];

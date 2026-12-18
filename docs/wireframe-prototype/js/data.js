/* Mock seed data. Fictional records only. Dates follow dd MMM yyyy when displayed. */
window.GU = window.GU || {};
(function (G) {
  G.TODAY = '2026-12-18';
  G.DOMAIN = 'galgotiasuniversity.edu.in';
  G.ROLES = { superadmin: 'Super Admin', manager: 'Placement Manager', teamlead: 'Team Lead', coordinator: 'Placement Coordinator' };
  G.ROLE_ORDER = ['superadmin', 'manager', 'teamlead', 'coordinator'];
  /* Lead status is managed by the owner after approval. Converted is set only by the conversion step. */
  G.LEAD_STATUSES = ['Identified', 'Contacted', 'In Discussion', 'Participation Confirmed', 'On Hold', 'Closed (Not proceeding)'];
  G.LEAD_FLOW = ['Identified', 'Contacted', 'In Discussion', 'Participation Confirmed', 'Converted'];
  G.ACTIVITY_TYPES = ['Call', 'Email', 'Meeting', 'Message', 'Other'];
  G.SOURCES = ['Alumni referral', 'Cold outreach', 'Recruiter inbound', 'Previous year partner', 'Career fair', 'Other'];
  G.EMP_TYPES = ['Full-time', 'Internship', 'Internship with PPO'];
  G.STAGES = ['Applied', 'Resume Screening', 'Online Assessment', 'Technical Interview', 'HR Interview', 'Selected'];
  G.INDUSTRIES = ['Professional Services', 'IT Services', 'Consulting & Technology', 'Banking & Finance', 'Manufacturing', 'Legal Services', 'Education', 'Other'];
  /* Capabilities an administrator can switch per role. Data visibility is NOT in this list: it is fixed by the hierarchy. */
  G.PERMS = [
    ['createLead', 'Create and submit leads', 'Raise a company lead for Team Lead approval'],
    ['approveLead', 'Approve, reject or return leads', 'Applies to leads in the user\'s own scope: own team for a Team Lead, both teams for Manager and Super Admin'],
    ['requestConversion', 'Request conversion of a confirmed lead', 'Only after the company has confirmed participation'],
    ['convertLead', 'Convert leads to opportunities', 'The designated conversion authority is the Team Lead'],
    ['reviewOpportunity', 'Review and publish opportunities', 'Approved opportunities are published to the Student Portal'],
    ['viewManagement', 'Open cross-team dashboards and reports', 'Both teams, department-wise progress'],
    ['manageUsers', 'Manage users, roles and teams', 'Admin Console user and hierarchy screens'],
    ['configSystem', 'Configure departments and system settings', 'Admin Console configuration screens']
  ];

  G.seed = function () {
    const E = G.DOMAIN, mail = (a) => a + '@' + E;
    const users = [
      { id: 'u1', name: 'Somya Sharma', role: 'superadmin', teamId: null, email: mail('somya.sharma'), status: 'Active', title: 'Super Admin' },
      { id: 'u2', name: 'Manager Test', role: 'manager', teamId: null, email: mail('manager.test'), status: 'Active', title: 'Placement Manager' },
      { id: 'u3', name: 'Team Lead 1', role: 'teamlead', teamId: 'T1', email: mail('team.lead.1'), status: 'Active', title: 'Team Lead, Team 1' },
      { id: 'u4', name: 'Team Lead 2', role: 'teamlead', teamId: 'T2', email: mail('team.lead.2'), status: 'Active', title: 'Team Lead, Team 2' },
      { id: 'u5', name: 'Coordinator A', role: 'coordinator', teamId: 'T1', email: mail('coordinator.a'), status: 'Active', title: 'Placement Coordinator' },
      { id: 'u6', name: 'Coordinator B', role: 'coordinator', teamId: 'T1', email: mail('coordinator.b'), status: 'Active', title: 'Placement Coordinator' },
      { id: 'u7', name: 'Coordinator C', role: 'coordinator', teamId: 'T1', email: mail('coordinator.c'), status: 'Active', title: 'Placement Coordinator' },
      { id: 'u8', name: 'Coordinator D', role: 'coordinator', teamId: 'T2', email: mail('coordinator.d'), status: 'Active', title: 'Placement Coordinator' },
      { id: 'u9', name: 'Coordinator E', role: 'coordinator', teamId: 'T2', email: mail('coordinator.e'), status: 'Active', title: 'Placement Coordinator' }
    ];
    const teams = [
      { id: 'T1', name: 'Team 1', leadId: 'u3', note: 'Corporate, consulting and legal outreach' },
      { id: 'T2', name: 'Team 2', leadId: 'u4', note: 'Technology, finance and campus drives' }
    ];
    const departments = [
      { id: 'law', name: 'Law', code: 'LAW', head: 'Dean, School of Law', active: true, courses: ['B.A. LL.B. (Hons)', 'BBA LL.B. (Hons)', 'LL.M. Corporate Law'] },
      { id: 'mba', name: 'MBA', code: 'MBA', head: 'Director, School of Business', active: true, courses: ['MBA (Finance)', 'MBA (Marketing)', 'MBA (Business Analytics)', 'MBA (HR)'] },
      { id: 'tech', name: 'Technology', code: 'TEC', head: 'Dean, School of Technology', active: true, courses: ['B.Tech CSE', 'B.Tech CSE (AI and ML)', 'B.Tech IT', 'B.Tech ECE'] }
    ];
    const ct = (id, name, title, em, ph) => ({ id, name, title, email: em, phone: ph });
    const act = (id, type, by, at, text) => ({ id, type, by, at, text });
    const sys = (id, by, at, text) => ({ id, type: 'System', by, at, text });
    const nt = (id, by, at, text) => ({ id, by, at, text });
    const leads = [
      { id: 'LD-1001', company: 'Infosys', industry: 'IT Services', website: 'infosys.com', hq: 'Bengaluru', dept: 'tech', ownerId: 'u6', source: 'Previous year partner', createdAt: '2026-11-08T09:45',
        summary: 'Specialist programmer track for high CGPA students of the 2027 batch.', approval: 'Approved', status: 'In Discussion', decision: { by: 'u3', at: '2026-11-09T10:10', reason: '' },
        contacts: [ct('C1', 'Suresh Pillai', 'University Relations Lead', 'suresh.pillai@infosys.example', '+91 98100 00103')],
        activities: [sys('X1', 'u6', '2026-11-08T09:45', 'Lead created and submitted for approval.'), sys('X2', 'u3', '2026-11-09T10:10', 'Approved by Team Lead 1.'), act('X3', 'Email', 'u6', '2026-11-10T11:00', 'Intro mail sent to Suresh with the 2027 batch profile.'), act('X4', 'Call', 'u6', '2026-11-20T15:30', 'Discussed the specialist programmer track. About 10 openings, strong coding assessment, CGPA cut off around 8.0.')],
        notes: [nt('N1', 'u6', '2026-11-20T16:00', 'Recruiter prefers students with competitive programming or hackathon experience.'), nt('N2', 'u3', '2026-11-21T09:20', 'Good. Ask for a written confirmation before we plan the drive.')],
        outcomes: [{ at: '2026-11-20', text: 'Recruiter shared an indicative plan of 10 openings for the specialist programmer track.' }], confirmation: null, conv: { state: 'none' } },
      { id: 'LD-1002', company: 'Deloitte', industry: 'Professional Services', website: 'deloitte.com', hq: 'Mumbai', dept: 'mba', ownerId: 'u7', source: 'Alumni referral', createdAt: '2026-11-11T13:20',
        summary: 'Business analyst roles for the MBA batch. Alumni referral from the consulting practice.', approval: 'Approved', status: 'Participation Confirmed', decision: { by: 'u3', at: '2026-11-12T09:30', reason: '' },
        contacts: [ct('C1', 'Nikhil Arora', 'Campus Recruitment Lead', 'nikhil.arora@deloitte.example', '+91 98100 00107')],
        activities: [sys('X1', 'u7', '2026-11-11T13:20', 'Lead created and submitted for approval.'), sys('X2', 'u3', '2026-11-12T09:30', 'Approved by Team Lead 1.'), act('X3', 'Call', 'u7', '2026-11-25T11:15', 'Intro call with Nikhil. Deloitte wants a case study round and partner interviews.'), act('X4', 'Email', 'u7', '2026-12-15T17:05', 'Nikhil confirmed participation in writing and shared the JD.'), sys('X5', 'u7', '2026-12-15T17:10', 'Company confirmation recorded. Status set to Participation Confirmed.'), sys('X6', 'u7', '2026-12-16T16:00', 'Conversion requested from Team Lead 1.')],
        notes: [nt('N1', 'u7', '2026-12-15T17:20', 'JD received on email. Strict CGPA cut off of 7.5 mentioned by the recruiter.')],
        outcomes: [{ at: '2026-12-15', text: 'Participation confirmed for MBA campus hiring. 8 openings.' }],
        confirmation: { date: '2026-12-15', contactId: 'C1', mode: 'Email', text: 'Nikhil confirmed in writing that Deloitte will participate in MBA campus hiring for Business Analyst roles, 8 openings, drive in the last week of January.' },
        conv: { state: 'requested', requestedAt: '2026-12-16T16:00', roles: 'Business Analyst, Consulting', openings: '8', timeline: 'Drive in the last week of January 2027', note: 'JD is on email. CGPA cut off 7.5. Please convert so we can open applications.' } },
      { id: 'LD-1003', company: 'Accenture', industry: 'Consulting & Technology', website: 'accenture.com', hq: 'Bengaluru', dept: 'tech', ownerId: 'u5', source: 'Previous year partner', createdAt: '2026-11-10T09:00',
        summary: 'Large volume hiring for associate engineers.', approval: 'Approved', status: 'Converted', decision: { by: 'u3', at: '2026-11-10T14:00', reason: '' },
        contacts: [ct('C1', 'Farhan Qureshi', 'University Programs Lead', 'farhan.qureshi@accenture.example', '+91 98100 00109')],
        activities: [sys('X1', 'u5', '2026-11-10T09:00', 'Lead created and submitted for approval.'), sys('X2', 'u3', '2026-11-10T14:00', 'Approved by Team Lead 1.'), act('X3', 'Meeting', 'u5', '2026-11-28T12:00', 'Campus visit planning meeting. Accenture will run an onsite drive.'), sys('X4', 'u5', '2026-12-02T10:00', 'Conversion requested from Team Lead 1.'), sys('X5', 'u3', '2026-12-06T10:00', 'Converted to opportunity OPP-101 by Team Lead 1.')],
        notes: [nt('N1', 'u5', '2026-11-28T12:30', 'Drive format: online test followed by interviews on campus.')],
        outcomes: [{ at: '2026-12-08', text: 'Opportunity OPP-101 published. Drive scheduled for 12 Jan 2027.' }],
        confirmation: { date: '2026-12-01', contactId: 'C1', mode: 'Email', text: 'Farhan confirmed an onsite drive for 40 associate software engineer roles.' },
        conv: { state: 'converted', requestedAt: '2026-12-02T10:00', roles: 'Associate Software Engineer', openings: '40', timeline: 'Drive 12 Jan 2027', note: '', convertedAt: '2026-12-06T10:00', convertedBy: 'u3', oppId: 'OPP-101' } },
      { id: 'LD-1004', company: 'Wipro', industry: 'IT Services', website: 'wipro.com', hq: 'Bengaluru', dept: 'tech', ownerId: 'u6', source: 'Cold outreach', createdAt: '2026-12-17T14:20',
        summary: 'Project engineer hiring for the 2027 batch. First conversation with the campus hiring manager is done.', approval: 'Pending Approval', status: 'Contacted', submittedAt: '2026-12-17T14:20', decision: null,
        contacts: [ct('C1', 'Ramesh Iyer', 'Campus Hiring Manager', 'ramesh.iyer@wipro.example', '+91 98100 00111')],
        activities: [sys('X1', 'u6', '2026-12-17T14:20', 'Lead created and submitted for approval.'), act('X2', 'Call', 'u6', '2026-12-16T12:30', 'Cold call with Ramesh. He asked for the batch profile and CGPA distribution.')],
        notes: [nt('N1', 'u6', '2026-12-17T14:25', 'Recruiter wants to see last year placement statistics before committing.')],
        outcomes: [], confirmation: null, conv: { state: 'none' } },
      { id: 'LD-1005', company: 'KPMG', industry: 'Professional Services', website: 'kpmg.com', hq: 'Gurugram', dept: 'law', ownerId: 'u7', source: 'Career fair', createdAt: '2026-12-14T10:10',
        summary: 'Legal and regulatory advisory team showed interest at the career fair.', approval: 'Returned', status: 'Identified', submittedAt: '2026-12-14T10:15',
        decision: { by: 'u3', at: '2026-12-15T11:40', reason: 'Add the recruiter email and mention which law courses KPMG is targeting before resubmitting.' },
        contacts: [ct('C1', 'Priyanka Rao', 'Legal Talent Partner', '', '+91 98100 00112')],
        activities: [sys('X1', 'u7', '2026-12-14T10:15', 'Lead created and submitted for approval.'), sys('X2', 'u3', '2026-12-15T11:40', 'Returned for modification by Team Lead 1.')],
        notes: [], outcomes: [], confirmation: null, conv: { state: 'none' } },
      { id: 'LD-1006', company: 'Khaitan & Co', industry: 'Legal Services', website: 'khaitanco.example', hq: 'Gurugram', dept: 'law', ownerId: 'u5', source: 'Alumni referral', createdAt: '2026-11-12T10:20',
        summary: 'Corporate and commercial law associates for the 2027 batch.', approval: 'Approved', status: 'Converted', decision: { by: 'u3', at: '2026-11-13T09:00', reason: '' },
        contacts: [ct('C1', 'Aditi Menon', 'Recruitment Manager', 'aditi.menon@khaitan.example', '+91 98100 00113')],
        activities: [sys('X1', 'u5', '2026-11-12T10:20', 'Lead created and submitted for approval.'), sys('X2', 'u3', '2026-11-13T09:00', 'Approved by Team Lead 1.'), act('X3', 'Meeting', 'u5', '2026-12-05T15:00', 'Met Aditi. Two rounds: written test and panel interview.'), sys('X4', 'u5', '2026-12-10T10:00', 'Conversion requested from Team Lead 1.'), sys('X5', 'u3', '2026-12-16T15:10', 'Converted to opportunity OPP-104 by Team Lead 1.')],
        notes: [], outcomes: [{ at: '2026-12-10', text: 'Participation confirmed. Six associate roles planned.' }],
        confirmation: { date: '2026-12-09', contactId: 'C1', mode: 'Meeting', text: 'Aditi confirmed participation for six associate roles in corporate and commercial practice.' },
        conv: { state: 'converted', requestedAt: '2026-12-10T10:00', roles: 'Legal Associate, Corporate and Commercial', openings: '6', timeline: 'Applications in January 2027', note: '', convertedAt: '2026-12-16T15:10', convertedBy: 'u3', oppId: 'OPP-104' } },
      { id: 'LD-1007', company: 'TCS', industry: 'IT Services', website: 'tcs.com', hq: 'Mumbai', dept: 'tech', ownerId: 'u9', source: 'Previous year partner', createdAt: '2026-11-09T10:30',
        summary: 'Digital hiring drive for the technology batch.', approval: 'Approved', status: 'Converted', decision: { by: 'u4', at: '2026-11-09T15:00', reason: '' },
        contacts: [ct('C1', 'Rakesh Menon', 'Campus Programs Head', 'rakesh.menon@tcs.example', '+91 98100 00105')],
        activities: [sys('X1', 'u9', '2026-11-09T10:30', 'Lead created and submitted for approval.'), sys('X2', 'u4', '2026-11-09T15:00', 'Approved by Team Lead 2.'), act('X3', 'Call', 'u9', '2026-11-30T10:00', 'Drive confirmed for 19 Jan 2027 in online mode.'), sys('X4', 'u4', '2026-12-04T11:00', 'Converted to opportunity OPP-102 by Team Lead 2.')],
        notes: [], outcomes: [{ at: '2026-12-05', text: 'Opportunity OPP-102 published.' }],
        confirmation: { date: '2026-11-30', contactId: 'C1', mode: 'Call', text: 'Rakesh confirmed the digital hiring drive and 25 openings.' },
        conv: { state: 'converted', requestedAt: '2026-12-02T09:00', roles: 'Systems Engineer (Digital)', openings: '25', timeline: 'Drive 19 Jan 2027', note: '', convertedAt: '2026-12-04T11:00', convertedBy: 'u4', oppId: 'OPP-102' } },
      { id: 'LD-1008', company: 'Genpact', industry: 'Consulting & Technology', website: 'genpact.com', hq: 'Gurugram', dept: 'mba', ownerId: 'u8', source: 'Cold outreach', createdAt: '2026-11-18T11:00',
        summary: 'Analytics and finance operations roles for MBA candidates.', approval: 'Approved', status: 'Contacted', decision: { by: 'u4', at: '2026-11-19T09:40', reason: '' },
        contacts: [ct('C1', 'Neha Bhatt', 'Talent Acquisition Partner', 'neha.bhatt@genpact.example', '+91 98100 00114')],
        activities: [sys('X1', 'u8', '2026-11-18T11:00', 'Lead created and submitted for approval.'), sys('X2', 'u4', '2026-11-19T09:40', 'Approved by Team Lead 2.'), act('X3', 'Email', 'u8', '2026-11-25T10:20', 'Sent the placement brochure and asked for a call.')],
        notes: [], outcomes: [], confirmation: null, conv: { state: 'none' } },
      { id: 'LD-1009', company: 'Deloitte', industry: 'Professional Services', website: 'deloitte.com', hq: 'Mumbai', dept: 'law', ownerId: 'u8', source: 'Recruiter inbound', createdAt: '2026-12-16T12:00',
        summary: 'Legal talent partner reached out about regulatory and tax law associates.', approval: 'Pending Approval', status: 'Contacted', submittedAt: '2026-12-16T12:05', decision: null,
        contacts: [ct('C1', 'Shruti Kulkarni', 'Legal Talent Partner', 'shruti.kulkarni@deloitte.example', '+91 98100 00108')],
        activities: [sys('X1', 'u8', '2026-12-16T12:05', 'Lead created and submitted for approval.')],
        notes: [nt('N1', 'u8', '2026-12-16T12:10', 'Inbound enquiry through the alumni network. Needs a Law-specific discussion.')], outcomes: [], confirmation: null, conv: { state: 'none' } },
      { id: 'LD-1010', company: 'Bajaj Finserv', industry: 'Banking & Finance', website: 'bajajfinserv.example', hq: 'Pune', dept: 'mba', ownerId: 'u8', source: 'Previous year partner', createdAt: '2026-11-14T10:10',
        summary: 'Management trainee programme for finance and sales.', approval: 'Approved', status: 'Converted', decision: { by: 'u4', at: '2026-11-14T16:00', reason: '' },
        contacts: [ct('C1', 'Meghna Shah', 'Campus Relations Manager', 'meghna.shah@bajaj.example', '+91 98100 00115')],
        activities: [sys('X1', 'u8', '2026-11-14T10:10', 'Lead created and submitted for approval.'), sys('X2', 'u4', '2026-11-14T16:00', 'Approved by Team Lead 2.'), sys('X3', 'u4', '2026-12-08T10:30', 'Converted to opportunity OPP-103 by Team Lead 2.')],
        notes: [], outcomes: [{ at: '2026-12-09', text: 'Opportunity OPP-103 published.' }],
        confirmation: { date: '2026-12-03', contactId: 'C1', mode: 'Meeting', text: 'Meghna confirmed eight management trainee roles with a case study round.' },
        conv: { state: 'converted', requestedAt: '2026-12-05T09:00', roles: 'Management Trainee', openings: '8', timeline: 'Drive 27 Jan 2027', note: '', convertedAt: '2026-12-08T10:30', convertedBy: 'u4', oppId: 'OPP-103' } },
      { id: 'LD-1011', company: 'Tech Mahindra', industry: 'IT Services', website: 'techmahindra.example', hq: 'Pune', dept: 'tech', ownerId: 'u9', source: 'Cold outreach', createdAt: '2026-12-10T10:00',
        summary: 'General engineering hiring enquiry.', approval: 'Rejected', status: 'Identified', submittedAt: '2026-12-10T10:05',
        decision: { by: 'u4', at: '2026-12-11T09:00', reason: 'Campus hiring for this company is handled centrally by the university placement office. Do not pursue a separate lead this year.' },
        contacts: [ct('C1', 'Varun Khanna', 'Talent Acquisition', 'varun.khanna@techm.example', '+91 98100 00116')],
        activities: [sys('X1', 'u9', '2026-12-10T10:05', 'Lead created and submitted for approval.'), sys('X2', 'u4', '2026-12-11T09:00', 'Rejected by Team Lead 2.')],
        notes: [], outcomes: [], confirmation: null, conv: { state: 'none' } }
    ];
    const crit = (depts, courses, cgpa, c10, c12, act, hist, gy, skills, add) => ({ depts, courses, minCgpa: cgpa, class10: c10, class12: c12, maxBacklogs: act, maxHist: hist, gradYear: gy, skills, additional: add });
    const opportunities = [
      { id: 'OPP-101', leadId: 'LD-1003', company: 'Accenture', dept: 'tech', title: 'Associate Software Engineer', type: 'Full-time', location: 'Bengaluru', ctc: '6.5 LPA', openings: 40, deadline: '2026-12-30',
        jd: 'Join Accenture delivery teams to build and test enterprise applications. Training is provided during the first three months, followed by placement on a client project.',
        criteria: crit(['tech'], [], 6.5, 60, 60, 0, 1, 2027, ['Data Structures', 'Java', 'SQL'], 'Willingness to relocate anywhere in India.'),
        status: 'Published', createdBy: 'u3', createdAt: '2026-12-06T10:00', submittedAt: '2026-12-06T10:30', reviewedBy: 'u2', reviewedAt: '2026-12-08T16:30', reviewNote: '' },
      { id: 'OPP-102', leadId: 'LD-1007', company: 'TCS', dept: 'tech', title: 'Systems Engineer (Digital)', type: 'Full-time', location: 'Noida', ctc: '7.0 LPA', openings: 25, deadline: '2027-01-05',
        jd: 'Work on digital transformation projects across cloud, data and application engineering for TCS clients.',
        criteria: crit(['tech'], ['B.Tech CSE', 'B.Tech CSE (AI and ML)', 'B.Tech IT'], 7.0, 65, 65, 0, 0, 2027, ['Python', 'Java', 'Databases'], 'Valid government photo ID is needed for the online assessment.'),
        status: 'Published', createdBy: 'u4', createdAt: '2026-12-04T11:00', submittedAt: '2026-12-04T11:20', reviewedBy: 'u2', reviewedAt: '2026-12-05T12:00', reviewNote: '' },
      { id: 'OPP-103', leadId: 'LD-1010', company: 'Bajaj Finserv', dept: 'mba', title: 'Management Trainee, Finance and Sales', type: 'Full-time', location: 'Pune', ctc: '9.0 LPA', openings: 8, deadline: '2027-01-08',
        jd: 'Rotational programme across lending, collections and sales. Includes a case study round and a business head interview.',
        criteria: crit(['mba'], ['MBA (Finance)', 'MBA (Marketing)', 'MBA (Business Analytics)'], 7.5, 75, 75, 1, 1, 2027, ['Excel', 'Financial Analysis', 'Communication'], 'Prior internship in financial services is preferred.'),
        status: 'Published', createdBy: 'u4', createdAt: '2026-12-08T10:30', submittedAt: '2026-12-08T11:00', reviewedBy: 'u2', reviewedAt: '2026-12-09T10:00', reviewNote: '' },
      { id: 'OPP-104', leadId: 'LD-1006', company: 'Khaitan & Co', dept: 'law', title: 'Legal Associate, Corporate and Commercial', type: 'Full-time', location: 'Gurugram', ctc: '10.0 LPA', openings: 6, deadline: '2027-01-15',
        jd: 'Assist partners on contracts, compliance reviews and regulatory research across the corporate and commercial practice.',
        criteria: crit(['law'], ['B.A. LL.B. (Hons)', 'BBA LL.B. (Hons)'], 6.5, 70, 70, 0, 0, 2027, ['Legal Research', 'Contract Drafting'], 'Moot court or internship experience is preferred.'),
        status: 'Pending Review', createdBy: 'u3', createdAt: '2026-12-16T15:10', submittedAt: '2026-12-16T15:20', reviewedBy: null, reviewedAt: null, reviewNote: '' }
    ];
    const st = (id, name, dept, course, gy, cgpa, c10, c12, bl, hist, skills, resume, phone) => ({ id, name, dept, course, gradYear: gy, cgpa, class10: c10, class12: c12, backlogs: bl, histBacklogs: hist, skills, resume, phone, email: (name.toLowerCase().replace(/ /g, '.') + '@' + E), prefs: '' });
    const students = [
      st('GU23LAW101', 'Ananya Verma', 'law', 'B.A. LL.B. (Hons)', 2027, 8.1, 92, 90, 0, 0, ['Legal Research', 'Contract Drafting', 'Moot Court'], 'Ananya_Verma_Resume.pdf', '+91 90000 10101'),
      st('GU23LAW102', 'Rohan Kapoor', 'law', 'LL.M. Corporate Law', 2027, 6.4, 78, 72, 1, 2, ['Corporate Law', 'Negotiation'], 'Rohan_Kapoor_CV.pdf', '+91 90000 10102'),
      st('GU23LAW103', 'Ishita Bansal', 'law', 'BBA LL.B. (Hons)', 2027, 7.2, 85, 81, 0, 0, ['Compliance', 'Legal Writing', 'IPR'], null, '+91 90000 10103'),
      st('GU23LAW104', 'Kabir Sethi', 'law', 'B.A. LL.B. (Hons)', 2027, 5.8, 66, 61, 2, 3, ['Debating'], null, ''),
      st('GU23MBA201', 'Priya Nair', 'mba', 'MBA (Finance)', 2027, 8.4, 94, 91, 0, 0, ['Financial Modelling', 'Excel', 'Valuation'], 'Priya_Nair_Resume.pdf', '+91 90000 20201'),
      st('GU23MBA202', 'Arjun Malhotra', 'mba', 'MBA (Marketing)', 2027, 7.1, 82, 79, 0, 0, ['Brand Strategy', 'Market Research'], 'Arjun_Malhotra_Resume.pdf', '+91 90000 20202'),
      st('GU23MBA203', 'Sneha Reddy', 'mba', 'MBA (Business Analytics)', 2027, 7.8, 88, 84, 1, 1, ['SQL', 'Power BI', 'Statistics', 'Excel'], 'Sneha_Reddy_Resume.pdf', '+91 90000 20203'),
      st('GU23MBA204', 'Vikram Chauhan', 'mba', 'MBA (HR)', 2027, 6.9, 75, 70, 0, 0, ['Talent Acquisition', 'HR Analytics'], null, '+91 90000 20204'),
      st('GU23TEC301', 'Rahul Sharma', 'tech', 'B.Tech CSE', 2027, 8.7, 90, 88, 0, 0, ['Java', 'Data Structures', 'React', 'SQL'], 'Rahul_Sharma_Resume.pdf', '+91 90000 30301'),
      st('GU23TEC302', 'Neha Gupta', 'tech', 'B.Tech IT', 2027, 7.4, 84, 80, 0, 0, ['Python', 'Django', 'Git'], null, '+91 90000 30302'),
      st('GU23TEC303', 'Aditya Singh', 'tech', 'B.Tech CSE', 2027, 6.2, 70, 65, 1, 2, ['C++', 'Linux'], 'Aditya_Singh_Resume.pdf', '+91 90000 30303'),
      st('GU23TEC304', 'Meera Joshi', 'tech', 'B.Tech CSE (AI and ML)', 2027, 9.0, 96, 94, 0, 0, ['Python', 'Machine Learning', 'Java', 'Cloud'], 'Meera_Joshi_Resume.pdf', '+91 90000 30304'),
      st('GU23TEC305', 'Siddharth Rao', 'tech', 'B.Tech ECE', 2027, 6.8, 77, 73, 0, 0, ['Embedded C', 'IoT', 'Python'], 'Siddharth_Rao_Resume.pdf', '+91 90000 30305'),
      st('GU24TEC306', 'Pooja Yadav', 'tech', 'B.Tech CSE', 2028, 8.0, 86, 82, 0, 0, ['JavaScript', 'Node.js', 'MongoDB'], 'Pooja_Yadav_Resume.pdf', '+91 90000 30306')
    ];
    const h = (arr) => arr.map(a => ({ stage: a[0], at: a[1] }));
    const applications = [
      { id: 'APP-1', studentId: 'GU23TEC301', oppId: 'OPP-101', date: '2026-12-10', stage: 2, outcome: 'active', history: h([[0, '2026-12-10'], [1, '2026-12-12'], [2, '2026-12-15']]) },
      { id: 'APP-2', studentId: 'GU23TEC304', oppId: 'OPP-101', date: '2026-12-09', stage: 3, outcome: 'active', history: h([[0, '2026-12-09'], [1, '2026-12-11'], [2, '2026-12-14'], [3, '2026-12-17']]) },
      { id: 'APP-3', studentId: 'GU23TEC304', oppId: 'OPP-102', date: '2026-12-12', stage: 1, outcome: 'active', history: h([[0, '2026-12-12'], [1, '2026-12-16']]) },
      { id: 'APP-4', studentId: 'GU23TEC302', oppId: 'OPP-101', date: '2026-12-11', stage: 0, outcome: 'active', history: h([[0, '2026-12-11']]) },
      { id: 'APP-5', studentId: 'GU23MBA201', oppId: 'OPP-103', date: '2026-12-13', stage: 1, outcome: 'active', history: h([[0, '2026-12-13'], [1, '2026-12-16']]) },
      { id: 'APP-6', studentId: 'GU23TEC305', oppId: 'OPP-101', date: '2026-12-14', stage: 1, outcome: 'rejected', history: h([[0, '2026-12-14'], [1, '2026-12-16']]) }
    ];
    const drives = [
      { id: 'DRV-1', oppId: 'OPP-101', date: '2027-01-12', mode: 'Onsite', venue: 'Auditorium, Block A, Galgotias University', link: '',
        schedule: [['09:00', 'Registration and ID check'], ['09:30', 'Pre-placement talk'], ['10:30', 'Online assessment'], ['13:30', 'Technical interviews'], ['16:00', 'HR interviews']],
        instructions: 'Carry two printed resumes and your university ID card. Formal dress code. Report 30 minutes before your slot.' },
      { id: 'DRV-2', oppId: 'OPP-102', date: '2027-01-19', mode: 'Online', venue: '', link: 'https://meet.example.com/tcs-digital-drive',
        schedule: [['10:00', 'Joining and briefing'], ['10:30', 'Aptitude and coding assessment'], ['14:00', 'Technical interview'], ['15:30', 'Managerial and HR round']],
        instructions: 'Join from a quiet place with a stable connection. Keep your camera on and have a government photo ID ready. Link above is a placeholder.' },
      { id: 'DRV-3', oppId: 'OPP-103', date: '2027-01-27', mode: 'Onsite', venue: 'Seminar Hall 2, School of Business', link: '',
        schedule: [['09:30', 'Registration'], ['10:00', 'Case study round'], ['12:30', 'Group discussion'], ['14:30', 'Business head interviews']],
        instructions: 'Business formals. Bring a laptop for the case study round. Shortlisted candidates will be announced at 12:00.' }
    ];
    const announcements = [
      { id: 'AN-1', at: '2026-12-17', title: 'Resume upload is mandatory before applying', text: 'Please upload a PDF resume on your profile. Applications cannot be submitted without it.' },
      { id: 'AN-2', at: '2026-12-15', title: 'Accenture campus drive on 12 Jan 2027', text: 'Applications close on 30 Dec 2026. Check your eligibility on the opportunity page.' },
      { id: 'AN-3', at: '2026-12-12', title: 'Placement orientation recording available', text: 'Students who missed the orientation can request the recording from the placement cell.' }
    ];
    const notifications = [
      { id: 'N1', userId: 'u3', at: '2026-12-17T14:21', text: 'Lead approval needed: Wipro / Technology, submitted by Coordinator B.', link: ['lead', 'LD-1004'], read: false },
      { id: 'N2', userId: 'u3', at: '2026-12-16T16:01', text: 'Conversion requested: Deloitte / MBA, by Coordinator C. The company has confirmed participation.', link: ['lead', 'LD-1002'], read: false },
      { id: 'N3', userId: 'u4', at: '2026-12-16T12:06', text: 'Lead approval needed: Deloitte / Law, submitted by Coordinator D.', link: ['lead', 'LD-1009'], read: false },
      { id: 'N4', userId: 'u2', at: '2026-12-16T15:21', text: 'Opportunity review needed: Khaitan & Co, Legal Associate, converted by Team Lead 1.', link: ['opp', 'OPP-104'], read: false },
      { id: 'N5', userId: 'u1', at: '2026-12-16T15:21', text: 'Opportunity review needed: Khaitan & Co, Legal Associate, converted by Team Lead 1.', link: ['opp', 'OPP-104'], read: false },
      { id: 'N6', userId: 'u7', at: '2026-12-15T11:41', text: 'KPMG / Law was returned for modification by Team Lead 1. Open the lead to see what to change.', link: ['lead', 'LD-1005'], read: false },
      { id: 'N7', userId: 'u5', at: '2026-12-16T15:11', text: 'Khaitan & Co / Law was converted to opportunity OPP-104 by Team Lead 1.', link: ['opp', 'OPP-104'], read: true }
    ];
    const audit = [
      { id: 'A1', at: '2026-11-01T09:00', actor: 'u1', action: 'Team created', target: 'Team 1', detail: 'Team Lead 1 assigned as lead' },
      { id: 'A2', at: '2026-11-01T09:05', actor: 'u1', action: 'Team created', target: 'Team 2', detail: 'Team Lead 2 assigned as lead' },
      { id: 'A3', at: '2026-11-01T09:20', actor: 'u1', action: 'Department configured', target: 'Law, MBA, Technology', detail: 'Three departments activated with their courses' },
      { id: 'A4', at: '2026-11-08T09:45', actor: 'u6', action: 'Lead submitted', target: 'LD-1001 Infosys / Technology', detail: 'Sent to Team Lead 1' },
      { id: 'A5', at: '2026-11-09T10:10', actor: 'u3', action: 'Lead approved', target: 'LD-1001 Infosys / Technology', detail: '' },
      { id: 'A6', at: '2026-12-06T10:00', actor: 'u3', action: 'Lead converted', target: 'LD-1003 Accenture / Technology', detail: 'Opportunity OPP-101 created' },
      { id: 'A7', at: '2026-12-08T16:30', actor: 'u2', action: 'Opportunity published', target: 'OPP-101 Accenture', detail: 'Visible to eligible students' },
      { id: 'A8', at: '2026-12-11T09:00', actor: 'u4', action: 'Lead rejected', target: 'LD-1011 Tech Mahindra / Technology', detail: 'Handled centrally by the placement office' },
      { id: 'A9', at: '2026-12-16T15:10', actor: 'u3', action: 'Lead converted', target: 'LD-1006 Khaitan & Co / Law', detail: 'Opportunity OPP-104 created and submitted for review' }
    ];
    const perms = {};
    G.PERMS.forEach(p => { perms[p[0]] = { superadmin: false, manager: false, teamlead: false, coordinator: false }; });
    const on = (k, rs) => rs.forEach(r => { perms[k][r] = true; });
    on('createLead', ['coordinator']); on('approveLead', ['superadmin', 'teamlead']); on('requestConversion', ['coordinator']);
    on('convertLead', ['superadmin', 'teamlead']); on('reviewOpportunity', ['superadmin', 'manager']);
    on('viewManagement', ['superadmin', 'manager']); on('manageUsers', ['superadmin']); on('configSystem', ['superadmin']);
    return { v: 3, clock: '2026-12-18T10:30', users, teams, departments, leads, opportunities, students, applications, drives, announcements, notifications, audit, permissions: perms, session: { slackUserId: 'u5', studentId: null } };
  };
})(window.GU);

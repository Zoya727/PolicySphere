import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  ClarificationTicket,
  ComplianceTask,
  Institution,
  PolicyCategory,
  PolicyChunk,
  PolicyDocument,
  PolicyDraft,
  QueryLog,
} from '../src/types/policy.ts';
import { computePageParagraphLineRanges } from '../src/lib/lineNumbers.ts';
import { structureTextIntoPagesAndChunks } from './parser.ts';

export interface PolicySphereDatabase {
  institutions: Institution[];
  documents: PolicyDocument[];
  chunks: PolicyChunk[];
  queryLogs: QueryLog[];
  tickets: ClarificationTicket[];
  drafts: PolicyDraft[];
  complianceTasks: ComplianceTask[];
}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(MODULE_DIR, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'policysphere.json');

function buildDocumentFromPages(params: {
  id: string;
  institutionId: string;
  title: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'xlsx';
  department: string;
  category: PolicyCategory;
  version: string;
  effectiveDate: string;
  reviewDueDate: string;
  uploadedBy: string;
  uploadedAt: string;
  rawPages: Array<{ pageNumber: number; text: string }>;
}): { document: PolicyDocument; chunks: PolicyChunk[] } {
  const parsed = structureTextIntoPagesAndChunks({
    rawPages: params.rawPages,
    institutionId: params.institutionId,
    documentId: params.id,
    documentTitle: params.title,
    documentVersion: params.version,
    department: params.department,
    category: params.category,
  });

  return {
    document: {
      id: params.id,
      institutionId: params.institutionId,
      title: params.title,
      fileName: params.fileName,
      fileType: params.fileType,
      department: params.department,
      category: params.category,
      version: params.version,
      effectiveDate: params.effectiveDate,
      reviewDueDate: params.reviewDueDate,
      status: 'Official / Published',
      uploadedBy: params.uploadedBy,
      uploadedAt: params.uploadedAt,
      pages: parsed.pages,
      sections: parsed.sections,
    },
    chunks: parsed.chunks,
  };
}

function createInitialSeedDatabase(): PolicySphereDatabase {
  const instItm: Institution = {
    id: 'inst_itm_ft',
    name: 'ITM School of Future Tech',
    shortCode: 'ITM-SFT',
    type: 'Engineering & Technology Institute',
    location: 'Mumbai, Maharashtra, India',
    jurisdiction: 'UGC & AICTE Higher Education Framework',
    setupMode: false,
    coursesOffered: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Artificial Intelligence & Data Science',
      'M.Tech Cybersecurity',
      'MBA Tech Management',
    ],
    institutionSize: 'Mid-Sized Urban Campus (18 Acres)',
    studentPopulation: 2400,
    facultyStructure: 'Dean of Academics, 4 Department Heads, 118 Full-Time Faculty',
    objectives: 'Industry-integrated engineering education with transparent academic governance and ethical research practices.',
    regulatoryRequirements: ['UGC Regulations', 'AICTE Handbook', 'DPDP Act 2023', 'UGC Anti-Ragging Mandate'],
    departments: [
      'Academic Affairs',
      'Controller of Examinations',
      'School of Computing & Engineering',
      'Senate Ethics Board',
      'Student Welfare & Grievance Cell',
      'IT & Information Security',
    ],
    createdAt: '2026-01-10T09:00:00.000Z',
  };

  const instApex: Institution = {
    id: 'inst_apex_new',
    name: 'Apex New University (Setup Mode)',
    shortCode: 'APEX-NU',
    type: 'Newly Established Private Multidisciplinary University',
    location: 'Bengaluru, Karnataka, India',
    jurisdiction: 'Karnataka State Private Universities Act & UGC Guidelines',
    setupMode: true,
    coursesOffered: [
      'B.Sc. Computer Science',
      'BBA Honours',
      'B.A. Liberal Studies',
    ],
    institutionSize: 'Startup Campus Phase 1',
    studentPopulation: 450,
    facultyStructure: 'Founding Vice-Chancellor, Registrar, 3 Interim Deans, 28 Faculty',
    objectives: 'Establish foundational institutional policies prior to inaugural semester accreditation.',
    regulatoryRequirements: ['UGC Minimum Standards', 'DPDP Act 2023', 'Anti-Ragging Act'],
    departments: [
      'Registrar Office',
      'Academic Council',
      'Admissions Office',
      'Student Affairs',
      'IT Compliance',
    ],
    createdAt: '2026-11-15T10:30:00.000Z',
  };

  const doc1 = buildDocumentFromPages({
    id: 'doc_itm_attendance',
    institutionId: 'inst_itm_ft',
    title: 'Academic Attendance & Leave Policy',
    fileName: 'ITM_Attendance_Leave_Policy_v2.1.pdf',
    fileType: 'pdf',
    department: 'Academic Affairs',
    category: 'Attendance',
    version: 'v2.1',
    effectiveDate: '2026-07-01',
    reviewDueDate: '2027-06-30',
    uploadedBy: 'Dr. Meera Nair (Dean of Academics)',
    uploadedAt: '2026-06-20T11:15:00.000Z',
    rawPages: [
      {
        pageNumber: 1,
        text: `1.1 Minimum Attendance Threshold
All full-time undergraduate and postgraduate students enrolled at ITM School of Future Tech must maintain a minimum of 75% aggregate attendance in lectures, tutorials, and practical laboratory sessions for each registered course during a semester.

1.2 Eligibility for End-Semester Examinations
Students whose course-wise attendance falls below 75% at the close of instructional classes are barred from sitting for the End-Semester Examination in that course unless an approved medical or institutional condonation is granted under Section 2.1.`,
      },
      {
        pageNumber: 2,
        text: `2.1 Medical Condonation & Exceptional Leave
A student with attendance between 65% and 74.9% may apply for medical condonation on grounds of documented hospitalization, acute illness, or bereavement in the immediate family. Applications must be submitted within 5 working days of resuming classes, accompanied by a registered medical practitioner's certificate and discharge summary. Final approval rests solely with the Dean of Academics upon recommendation by the Department Head.

2.2 Duty Leave for Academic Competitions & Sports
Students officially nominated by the School to represent ITM School of Future Tech in national hackathons, IEEE/ACM conferences, or inter-university sports tournaments may be granted Duty Leave up to a maximum of 10 instructional days per semester. Prior written endorsement from the Faculty Mentor and Department Head is mandatory at least 3 days before departure.`,
      },
      {
        pageNumber: 3,
        text: `3.1 Laboratory Attendance & Make-Up Practicals
Practical laboratory sessions carry independent attendance tracking. Students missing a laboratory experiment due to approved Duty Leave or certified medical reasons must complete a scheduled make-up laboratory session within 14 calendar days.

3.2 Attendance Shortage Appeals & Parent Notification
Automated attendance advisories are dispatched when a student's course attendance drops below 80%. Formal appeals against detention must be filed with the Academic Affairs Office within 48 hours of publishing the provisional detention list.`,
      },
    ],
  });

  const doc2 = buildDocumentFromPages({
    id: 'doc_itm_exams',
    institutionId: 'inst_itm_ft',
    title: 'End-Semester Examinations & Grading Regulations',
    fileName: 'ITM_Examination_Regulations_v3.0.pdf',
    fileType: 'pdf',
    department: 'Controller of Examinations',
    category: 'Examinations',
    version: 'v3.0',
    effectiveDate: '2026-08-01',
    reviewDueDate: '2027-01-15',
    uploadedBy: 'Prof. Arvind Kulkarni (Controller of Examinations)',
    uploadedAt: '2026-07-18T14:00:00.000Z',
    rawPages: [
      {
        pageNumber: 1,
        text: `1.1 Examination Registration & Admit Cards
Every student eligible under the Academic Attendance Policy must verify course registration and download the digital Admit Card at least 72 hours prior to the first scheduled paper. Entry into the examination hall requires both a valid Admit Card and the physical University Student ID Card.

1.2 Passing Criteria & Credit Award
To pass a theory course, a student must secure at least 40% marks in the End-Semester Examination AND a combined aggregate of 40% across Continuous Internal Evaluation (CIE, 40 marks) and the End-Semester Examination (ESE, 60 marks).`,
      },
      {
        pageNumber: 2,
        text: `2.1 Re-Evaluation & Answer Script Inspection
Students dissatisfied with their End-Semester Examination grades may apply for answer script inspection and re-evaluation through the Student Portal within 7 calendar days of official result publication. A non-refundable verification fee applies per course, which is refunded in full if the grade changes by one full letter tier or more.

2.2 Make-Up Examinations for Medical Emergencies
Students unable to appear in a scheduled End-Semester Examination due to acute hospitalization or sudden bereavement may petition the Controller of Examinations within 72 hours of the missed paper. Verified cases are permitted to take the Supplementary Make-Up Examination held 3 weeks after regular exams without incurring a backlog penalty.`,
      },
      {
        pageNumber: 3,
        text: `3.1 Unfair Means & Examination Malpractice
Possession of unauthorized electronic devices, smartwatches, written notes, or impersonation inside the examination hall constitutes Unfair Means. The Invigilator will seize the materials, issue an incident memo, and refer the student to the Examination Disciplinary Committee (EDC). Sanctions range from cancellation of the concerned paper to semester-wide debarment depending on severity.`,
      },
    ],
  });

  const doc3 = buildDocumentFromPages({
    id: 'doc_itm_integrity',
    institutionId: 'inst_itm_ft',
    title: 'Academic Integrity & Plagiarism Code',
    fileName: 'ITM_Academic_Integrity_Code_v1.4.docx',
    fileType: 'docx',
    department: 'Senate Ethics Board',
    category: 'Academic Integrity',
    version: 'v1.4',
    effectiveDate: '2026-06-15',
    reviewDueDate: '2026-12-28',
    uploadedBy: 'Dr. Kavita Deshmukh (Chair, Senate Ethics Board)',
    uploadedAt: '2026-06-05T09:40:00.000Z',
    rawPages: [
      {
        pageNumber: 1,
        text: `1.1 Definition of Academic Dishonesty
Academic dishonesty at ITM School of Future Tech encompasses plagiarism, self-plagiarism, contract cheating, data fabrication, falsification of laboratory observations, and unauthorized collaboration on individual assessments.

1.2 Similarity Thresholds (Turnitin Verification)
All theses, seminar reports, and capstone documentation must undergo institutional similarity screening prior to submission. The maximum permissible similarity index is 15% overall, with no single external source exceeding 3% after excluding bibliography and properly quoted text.`,
      },
      {
        pageNumber: 2,
        text: `2.1 Permissible Use & Disclosure of Generative AI Tools
Unless explicitly prohibited in a course syllabus, students may use Generative AI tools strictly for brainstorming, grammar refinement, or debugging assistance. Every submission that utilizes AI assistance must include an explicit "AI Usage Declaration" appendix specifying the tool name, prompts used, and sections reviewed. Submitting unedited AI-generated text or code as original work constitutes plagiarism.

2.2 Progressive Sanctions Matrix
First-time minor infractions (similarity between 16% and 30% without citation intent) result in mandatory resubmission capped at a C grade and an ethics workshop. Major or repeat infractions (similarity above 30%, purchased assignments, or fabricated experimental data) are escalated to the Senate Ethics Board and may result in zero credit for the course, academic probation, or suspension.`,
      },
    ],
  });

  const doc4 = buildDocumentFromPages({
    id: 'doc_itm_projects',
    institutionId: 'inst_itm_ft',
    title: 'Capstone & Project Submission Guidelines',
    fileName: 'ITM_Project_Submission_Guidelines_v1.2.txt',
    fileType: 'txt',
    department: 'School of Computing & Engineering',
    category: 'Project Submissions',
    version: 'v1.2',
    effectiveDate: '2026-08-10',
    reviewDueDate: '2027-08-09',
    uploadedBy: 'Prof. Rohan Verma (Head, Computing & Engineering)',
    uploadedAt: '2026-08-01T16:20:00.000Z',
    rawPages: [
      {
        pageNumber: 1,
        text: `1.1 Team Composition & Faculty Mentorship
Final-year Capstone projects must be executed in teams of 2 to 4 students from the same academic cohort. Solo projects require prior written approval from the Department Head based on extraordinary research scope. Each team is assigned one primary Faculty Mentor and must log bi-weekly progress reviews.

1.2 Late Submission Penalties
Coursework and milestone project deliverables submitted after the official LMS deadline incur a penalty of 10% of maximum marks per calendar day late, up to a maximum of 3 calendar days. Submissions received more than 72 hours past the deadline receive zero marks unless a documented technical outage or pre-approved extension is recorded.

1.3 Pre-Approved Extensions & Technical Outages
Students experiencing documented medical emergencies, bereavement, or verified LMS platform outages may request a pre-approved extension of up to 48 hours without late penalty by submitting written justification to their Faculty Mentor at least 24 hours prior to the scheduled deadline.`,
      },
      {
        pageNumber: 2,
        text: `2.1 Deliverables & Code Repository Standards
Final project submission requires: (a) a PDF technical report conforming to IEEE formatting, (b) a working source code repository with README build instructions, and (c) a 5-minute demonstration video. Missing any required artifact renders the submission incomplete.

2.2 Intellectual Property & Open-Source Licensing
Projects developed using standard University lab infrastructure belong jointly to the student authors and ITM School of Future Tech for academic showcase purposes, while industry-sponsored capstones follow the signed Non-Disclosure and IP Addendum.`,
      },
    ],
  });

  const seedTickets: ClarificationTicket[] = [
    {
      id: 'tkt_itm_01',
      institutionId: 'inst_itm_ft',
      queryLogId: 'qlog_itm_02',
      question: 'I missed 3 weeks due to dengue hospitalization and my attendance is 67%. Can I still sit for finals?',
      studentName: 'Aarav Sharma (B.Tech CSE, Sem 5)',
      department: 'Academic Affairs',
      aiDraftAnswer:
        'Based on Section 2.1 of the Academic Attendance & Leave Policy (v2.1), students with attendance between 65% and 74.9% may apply for medical condonation for documented hospitalization within 5 working days of resuming classes, subject to final approval by the Dean of Academics. Because this involves an attendance condonation exception, human confirmation is required.',
      retrievedChunks: doc1.chunks.filter((c) => c.pageNumber === 2).slice(0, 2),
      citations: [
        {
          chunkId: doc1.chunks[2]?.id || 'doc_itm_attendance_p2_0',
          documentId: 'doc_itm_attendance',
          documentTitle: 'Academic Attendance & Leave Policy',
          sectionNumber: 'Section 2.1',
          sectionTitle: 'Medical Condonation & Exceptional Leave',
          pageNumber: 2,
          quote:
            'A student with attendance between 65% and 74.9% may apply for medical condonation on grounds of documented hospitalization, acute illness, or bereavement in the immediate family.',
        },
      ],
      status: 'Pending Faculty Review',
      facultyReply: '',
      createdAt: '2026-12-07T14:20:00.000Z',
      updatedAt: '2026-12-07T14:20:00.000Z',
    },
    {
      id: 'tkt_itm_02',
      institutionId: 'inst_itm_ft',
      queryLogId: 'qlog_itm_03',
      question: 'If I use an AI assistant to refactor unit tests in my capstone project, how should I disclose it?',
      studentName: 'Priya Menon (B.Tech AI & DS, Sem 7)',
      department: 'School of Computing & Engineering',
      aiDraftAnswer:
        'Per Section 2.1 of the Academic Integrity & Plagiarism Code (v1.4), you may use Generative AI tools for debugging or refinement if not prohibited by the syllabus, provided you attach an "AI Usage Declaration" appendix specifying the tool name, prompts used, and sections reviewed.',
      retrievedChunks: doc3.chunks.filter((c) => c.pageNumber === 2).slice(0, 1),
      citations: [
        {
          chunkId: doc3.chunks[2]?.id || 'doc_itm_integrity_p2_0',
          documentId: 'doc_itm_integrity',
          documentTitle: 'Academic Integrity & Plagiarism Code',
          sectionNumber: 'Section 2.1',
          sectionTitle: 'Permissible Use & Disclosure of Generative AI Tools',
          pageNumber: 2,
          quote:
            'Every submission that utilizes AI assistance must include an explicit "AI Usage Declaration" appendix specifying the tool name, prompts used, and sections reviewed.',
        },
      ],
      status: 'Verified & Replied',
      facultyReply:
        'Confirmed. Please attach the AI Usage Declaration appendix at the end of your IEEE technical report and note the exact unit-test files refactored.',
      reviewedBy: 'Prof. Rohan Verma',
      reviewedRole: 'Department Head',
      createdAt: '2026-12-06T10:15:00.000Z',
      updatedAt: '2026-12-06T16:40:00.000Z',
    },
  ];

  const seedQueryLogs: QueryLog[] = [
    {
      id: 'qlog_itm_01',
      institutionId: 'inst_itm_ft',
      question: 'What is the minimum attendance required to take end-semester exams?',
      askedByRole: 'Student',
      askedByName: 'Aarav Sharma',
      timestamp: '2026-12-07T11:10:00.000Z',
      simplifiedExplanation:
        'You must maintain at least 75% aggregate attendance across lectures, tutorials, and lab sessions in each registered course to be eligible for End-Semester Examinations. If your attendance is between 65% and 74.9% due to documented hospitalization or family bereavement, you may apply for medical condonation.',
      citations: [
        {
          chunkId: doc1.chunks[0]?.id || 'doc_itm_attendance_p1_0',
          documentId: 'doc_itm_attendance',
          documentTitle: 'Academic Attendance & Leave Policy',
          sectionNumber: 'Section 1.1',
          sectionTitle: 'Minimum Attendance Threshold',
          pageNumber: 1,
          quote:
            'All full-time undergraduate and postgraduate students enrolled at ITM School of Future Tech must maintain a minimum of 75% aggregate attendance in lectures, tutorials, and practical laboratory sessions for each registered course during a semester.',
        },
      ],
      status: 'Verified Source',
      guardrailNote: 'Strictly grounded in uploaded ITM School of Future Tech policy documents.',
      dossierCards: {
        problemClause: {
          headline: 'Section 1.1: Minimum Attendance Threshold',
          body: 'All full-time undergraduate and postgraduate students enrolled at ITM School of Future Tech must maintain a minimum of 75% aggregate attendance in lectures, tutorials, and practical laboratory sessions for each registered course during a semester.',
          citation: {
            chunkId: doc1.chunks[0]?.id || 'doc_itm_attendance_p1_0',
            documentId: 'doc_itm_attendance',
            documentTitle: 'Academic Attendance & Leave Policy',
            sectionNumber: 'Section 1.1',
            sectionTitle: 'Minimum Attendance Threshold',
            pageNumber: 1,
            quote:
              'All full-time undergraduate and postgraduate students enrolled at ITM School of Future Tech must maintain a minimum of 75% aggregate attendance in lectures, tutorials, and practical laboratory sessions for each registered course during a semester.',
          },
        },
        relatedClause: {
          headline: 'Section 2.1: Medical Condonation & Exceptional Leave',
          body: 'A student with attendance between 65% and 74.9% may apply for medical condonation on grounds of documented hospitalization, acute illness, or bereavement in the immediate family.',
          citation: {
            chunkId: doc1.chunks[2]?.id || 'doc_itm_attendance_p2_0',
            documentId: 'doc_itm_attendance',
            documentTitle: 'Academic Attendance & Leave Policy',
            sectionNumber: 'Section 2.1',
            sectionTitle: 'Medical Condonation & Exceptional Leave',
            pageNumber: 2,
            quote:
              'A student with attendance between 65% and 74.9% may apply for medical condonation on grounds of documented hospitalization, acute illness, or bereavement in the immediate family.',
          },
        },
        solutionCard: {
          headline: 'Apply via Medical Condonation (65%–74.9%)',
          body: 'If attendance drops below 75% but stays at or above 65% due to documented hospitalization or bereavement, submit verified hospital discharge records within 5 working days of resuming classes for Dean approval.',
          citation: {
            chunkId: doc1.chunks[2]?.id || 'doc_itm_attendance_p2_0',
            documentId: 'doc_itm_attendance',
            documentTitle: 'Academic Attendance & Leave Policy',
            sectionNumber: 'Section 2.1',
            sectionTitle: 'Medical Condonation & Exceptional Leave',
            pageNumber: 2,
            quote:
              'A student with attendance between 65% and 74.9% may apply for medical condonation on grounds of documented hospitalization, acute illness, or bereavement in the immediate family.',
          },
        },
        legalityVerification: {
          headline: 'Gemini Audit · Conditional / Requires Approval',
          verdict: 'Conditional / Requires Approval',
          body: 'Permitted legally under Section 2.1 only when attendance is at least 65%, medical records are submitted within 5 working days, and the Dean of Academics grants written condonation.',
          conditions: 'Strictly barred below 65%; requires Dean approval.',
        },
        actionSuggestion: {
          headline: 'Maintain ≥75% or Prepare Condonation Proof',
          recommendedAction:
            'Track course-wise attendance closely to remain above 75%. If illness puts you in the 65%–74.9% range, collect hospital records immediately for Dean condonation.',
          urgency: 'Approval Required',
          nextSteps: [
            'Check current percentage per subject before the semester close.',
            'Prepare hospitalization discharge records within 5 working days if between 65% and 74.9%.',
          ],
        },
      },
      feedback: 'helpful',
    },
    {
      id: 'qlog_itm_02',
      institutionId: 'inst_itm_ft',
      question: 'I missed 3 weeks due to dengue hospitalization and my attendance is 67%. Can I still sit for finals?',
      askedByRole: 'Student',
      askedByName: 'Aarav Sharma',
      timestamp: '2026-12-07T14:18:00.000Z',
      simplifiedExplanation:
        'Students with attendance between 65% and 74.9% may apply for medical condonation within 5 working days of resuming classes by submitting a registered medical certificate and discharge summary. Final condonation approval rests with the Dean of Academics.',
      citations: seedTickets[0].citations,
      status: 'Needs Human Confirmation',
      guardrailNote: 'Exception & condonation request flagged for authorised faculty/dean confirmation.',
      dossierCards: {
        problemClause: {
          headline: 'Section 1.2: Eligibility for End-Semester Examinations',
          body: 'Students whose course-wise attendance falls below 75% at the close of instructional classes are barred from sitting for the End-Semester Examination in that course unless an approved medical or institutional condonation is granted under Section 2.1.',
          citation: {
            chunkId: doc1.chunks[1]?.id || 'doc_itm_attendance_p1_1',
            documentId: 'doc_itm_attendance',
            documentTitle: 'Academic Attendance & Leave Policy',
            sectionNumber: 'Section 1.2',
            sectionTitle: 'Eligibility for End-Semester Examinations',
            pageNumber: 1,
            quote:
              'Students whose course-wise attendance falls below 75% at the close of instructional classes are barred from sitting for the End-Semester Examination in that course unless an approved medical or institutional condonation is granted under Section 2.1.',
          },
        },
        relatedClause: {
          headline: 'Section 2.2: Make-Up Examinations for Medical Emergencies',
          body: 'Students unable to appear in a scheduled End-Semester Examination due to acute hospitalization or sudden bereavement may petition the Controller of Examinations within 72 hours of the missed paper.',
          citation: {
            chunkId: doc2.chunks[2]?.id || 'doc_itm_exams_p2_1',
            documentId: 'doc_itm_exams',
            documentTitle: 'End-Semester Examinations & Grading Regulations',
            sectionNumber: 'Section 2.2',
            sectionTitle: 'Make-Up Examinations for Medical Emergencies',
            pageNumber: 2,
            quote:
              'Students unable to appear in a scheduled End-Semester Examination due to acute hospitalization or sudden bereavement may petition the Controller of Examinations within 72 hours of the missed paper.',
          },
        },
        solutionCard: {
          headline: 'Invoke Section 2.1 Condonation + Sec. 2.2 Make-Up',
          body: 'Because 67% sits inside the 65%–74.9% condonation band, submit hospitalization discharge records under Section 2.1 within 5 working days; if hospitalization overlaps exams, petition the Controller of Examinations within 72 hours under Section 2.2.',
          citation: seedTickets[0].citations[0],
        },
        legalityVerification: {
          headline: 'Gemini Audit · Conditional / Requires Approval',
          verdict: 'Conditional / Requires Approval',
          body: 'The pathway is legal and explicitly provided for 67% medical hospitalization, subject to Dean of Academics condonation approval under Section 2.1.',
          conditions: 'File within 5 working days of resuming classes.',
        },
        actionSuggestion: {
          headline: 'Submit Medical Condonation Within 5 Working Days',
          recommendedAction:
            'Apply to the Dean of Academics under Section 2.1 with your registered medical certificate and dengue discharge summary within 5 working days of returning to campus.',
          urgency: 'Immediate Action',
          nextSteps: [
            'Gather discharge summary & signed medical certificate from the hospital.',
            'Submit condonation petition within 5 working days of resuming classes.',
            'If hospitalization overlaps exam dates, notify the Controller of Examinations within 72 hours.',
          ],
        },
      },
      feedback: null,
      escalatedTicketId: 'tkt_itm_01',
    },
    {
      id: 'qlog_itm_03',
      institutionId: 'inst_itm_ft',
      question: 'If I use an AI assistant to refactor unit tests in my capstone project, how should I disclose it?',
      askedByRole: 'Student',
      askedByName: 'Priya Menon',
      timestamp: '2026-12-06T10:12:00.000Z',
      simplifiedExplanation:
        'Generative AI tools are allowed for brainstorming, grammar, or debugging unless prohibited by your course syllabus, provided you attach an explicit "AI Usage Declaration" appendix listing the tool name, prompts, and sections reviewed.',
      citations: seedTickets[1].citations,
      status: 'Verified Source',
      guardrailNote: 'Verified against Senate Ethics Board Academic Integrity Code v1.4.',
      dossierCards: {
        problemClause: {
          headline: 'Section 2.1: Permissible Use & Disclosure of Generative AI Tools',
          body: 'Every submission that utilizes AI assistance must include an explicit "AI Usage Declaration" appendix specifying the tool name, prompts used, and sections reviewed. Submitting unedited AI-generated text or code as original work constitutes plagiarism.',
          citation: seedTickets[1].citations[0],
        },
        relatedClause: {
          headline: 'Section 1.2: Similarity Thresholds (Turnitin Verification)',
          body: 'All theses, seminar reports, and capstone documentation must undergo institutional similarity screening prior to submission. The maximum permissible similarity index is 15% overall, with no single external source exceeding 3% after excluding bibliography and properly quoted text.',
          citation: {
            chunkId: doc3.chunks[1]?.id || 'doc_itm_integrity_p1_1',
            documentId: 'doc_itm_integrity',
            documentTitle: 'Academic Integrity & Plagiarism Code',
            sectionNumber: 'Section 1.2',
            sectionTitle: 'Similarity Thresholds (Turnitin Verification)',
            pageNumber: 1,
            quote:
              'The maximum permissible similarity index is 15% overall, with no single external source exceeding 3% after excluding bibliography and properly quoted text.',
          },
        },
        solutionCard: {
          headline: 'Attach Mandatory AI Usage Declaration Appendix',
          body: 'Review and test the refactored unit tests personally, attach the explicit AI Usage Declaration appendix listing the tool name, prompts, and sections reviewed, and pass Turnitin (<15%).',
          citation: seedTickets[1].citations[0],
        },
        legalityVerification: {
          headline: 'Gemini Audit · Legal & Permitted',
          verdict: 'Legal & Permitted',
          body: 'Verified legal and permitted under Section 2.1 for debugging and code refinement, provided syllabus does not prohibit AI and full AI Usage Declaration is attached.',
          conditions: 'Do not submit unedited AI code without disclosure.',
        },
        actionSuggestion: {
          headline: 'Attach AI Usage Declaration & Screen on Turnitin',
          recommendedAction:
            'Verify your course syllabus allows AI debugging, review all refactored tests yourself, and append the mandatory "AI Usage Declaration" listing tool name, prompts, and sections reviewed.',
          urgency: 'Standard Procedure',
          nextSteps: [
            'Check course syllabus for any explicit AI prohibition.',
            'Append "AI Usage Declaration" naming the tool, prompts, and unit-test files reviewed.',
            'Run Turnitin check to confirm ≤15% overall similarity before LMS submission.',
          ],
        },
      },
      feedback: 'helpful',
      escalatedTicketId: 'tkt_itm_02',
    },
  ];

  const seedDrafts: PolicyDraft[] = [
    {
      id: 'draft_apex_admissions',
      institutionId: 'inst_apex_new',
      title: 'Undergraduate & Postgraduate Admissions Policy',
      category: 'Admissions',
      department: 'Admissions Office',
      status: 'Under Review',
      currentVersion: 'v0.1 Draft',
      sections: [
        {
          heading: '1. Purpose & Scope',
          body: 'This policy governs merit-based admissions, eligibility verification, reservation compliance, and fee refund timelines for all inaugural academic programmes at Apex New University.',
        },
        {
          heading: '2. Eligibility & Entrance Assessment',
          body: 'Applicants to undergraduate programmes must have passed 10+2 or equivalent examination from a recognized board with the minimum aggregate percentage specified per programme. Selection combines national entrance scores and structured faculty interviews.',
        },
        {
          heading: '3. Document Verification & Refund Schedule',
          body: 'Provisional offers remain subject to original academic transcript verification within 15 days of orientation. Fee withdrawals follow UGC refund notification tiers.',
        },
      ],
      regulatoryNotes: [
        'Reference Note (Not Legal Advice): Align refund timelines with the latest UGC Fee Refund Policy notification.',
        'Ensure state-mandated seat reservation ratios under the Karnataka Private Universities Act are verified by legal counsel.',
      ],
      assumptions: [
        'Assumes a single annual Fall admission cycle for the inaugural 450-student cohort.',
        'Assumes online application intake via the Registrar Admissions Portal.',
      ],
      missingInfoWarnings: [
        'Minimum qualifying 10+2 percentage per programme (B.Sc., BBA, B.A.) is not yet specified.',
        'Scholarship waiver caps and lateral-entry rules require Academic Council sign-off.',
      ],
      completenessChecklist: [
        { id: 'chk_1', item: 'Programme-wise academic eligibility criteria defined', completed: false, note: 'Specify cutoffs for B.Sc. and BBA' },
        { id: 'chk_2', item: 'Document verification window specified', completed: true, note: '15 days post-orientation included' },
        { id: 'chk_3', item: 'Fee refund & withdrawal tiers referenced', completed: true, note: 'UGC schedule referenced' },
        { id: 'chk_4', item: 'Authorised Registrar & Legal Counsel review completed', completed: false, note: 'Pending human approval' },
      ],
      versionHistory: [
        {
          version: 'v0.1 Draft',
          updatedAt: '2026-11-28T10:00:00.000Z',
          updatedBy: 'Founding Registrar (AI Policy Generator)',
          summary: 'Initial structured draft generated from institutional setup profile.',
          sections: [
            {
              heading: '1. Purpose & Scope',
              body: 'This policy governs merit-based admissions, eligibility verification, reservation compliance, and fee refund timelines for all inaugural academic programmes at Apex New University.',
            },
            {
              heading: '2. Eligibility & Entrance Assessment',
              body: 'Applicants to undergraduate programmes must have passed 10+2 or equivalent examination from a recognized board with the minimum aggregate percentage specified per programme. Selection combines national entrance scores and structured faculty interviews.',
            },
            {
              heading: '3. Document Verification & Refund Schedule',
              body: 'Provisional offers remain subject to original academic transcript verification within 15 days of orientation. Fee withdrawals follow UGC refund notification tiers.',
            },
          ],
        },
      ],
      reviewNotes: 'Submitted for Academic Council & Legal verification before publishing.',
      createdBy: 'Founding Registrar',
      createdAt: '2026-11-28T10:00:00.000Z',
      updatedAt: '2026-11-28T10:00:00.000Z',
    },
  ];

  const seedTasks: ComplianceTask[] = [
    {
      id: 'task_itm_01',
      institutionId: 'inst_itm_ft',
      title: 'Annual Review: Academic Integrity & Plagiarism Code (v1.4)',
      category: 'Academic Integrity',
      assignedDepartment: 'Senate Ethics Board',
      dueDate: '2026-12-28',
      priority: 'High',
      status: 'In Progress',
      sourceType: 'Verified Policy Evidence',
      evidenceNote: 'Document reviewDueDate is 2026-12-28 (20 days remaining).',
      reminderTriggered: true,
      createdAt: '2026-12-01T09:00:00.000Z',
    },
    {
      id: 'task_itm_02',
      institutionId: 'inst_itm_ft',
      title: 'Draft & Publish Institutional Data Privacy & DPDP Compliance Policy',
      category: 'Data Privacy',
      assignedDepartment: 'IT & Information Security',
      dueDate: '2027-01-15',
      priority: 'High',
      status: 'Open',
      sourceType: 'AI-Generated Recommendation',
      evidenceNote: 'No published Data Privacy policy exists in the ITM School of Future Tech library.',
      reminderTriggered: false,
      createdAt: '2026-12-03T11:30:00.000Z',
    },
    {
      id: 'task_apex_01',
      institutionId: 'inst_apex_new',
      title: 'Draft Mandatory Anti-Ragging & Student Conduct Policy Prior to Inaugural Intake',
      category: 'Anti-Ragging',
      assignedDepartment: 'Student Affairs',
      dueDate: '2026-12-22',
      priority: 'High',
      status: 'Open',
      sourceType: 'AI-Generated Recommendation',
      evidenceNote: 'Required under UGC Anti-Ragging Mandate; 0 published documents currently exist for Apex New University.',
      reminderTriggered: true,
      createdAt: '2026-11-20T09:00:00.000Z',
    },
    {
      id: 'task_apex_02',
      institutionId: 'inst_apex_new',
      title: 'Complete Academic Council Approval for Admissions Policy v0.1 Draft',
      category: 'Admissions',
      assignedDepartment: 'Admissions Office',
      dueDate: '2026-12-18',
      priority: 'High',
      status: 'In Progress',
      sourceType: 'Verified Policy Evidence',
      evidenceNote: 'Draft "Undergraduate & Postgraduate Admissions Policy" is awaiting human approval.',
      reminderTriggered: false,
      createdAt: '2026-11-28T10:15:00.000Z',
    },
  ];

  return {
    institutions: [instItm, instApex],
    documents: [doc1.document, doc2.document, doc3.document, doc4.document],
    chunks: [...doc1.chunks, ...doc2.chunks, ...doc3.chunks, ...doc4.chunks],
    queryLogs: seedQueryLogs,
    tickets: seedTickets,
    drafts: seedDrafts,
    complianceTasks: seedTasks,
  };
}

let cachedDb: PolicySphereDatabase | null = null;

export function getDb(): PolicySphereDatabase {
  if (cachedDb) return cachedDb;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as PolicySphereDatabase;
      if (parsed && Array.isArray(parsed.institutions)) {
        // Ensure seeded doc_itm_projects includes Section 1.3 extension rules without overwriting user uploads
        const projDoc = parsed.documents?.find((d) => d.id === 'doc_itm_projects');
        const hasExtSec = projDoc?.sections?.some((s) => s.sectionNumber.includes('1.3'));
        if (projDoc && !hasExtSec) {
          const freshSeed = createInitialSeedDatabase();
          const freshProjDoc = freshSeed.documents.find((d) => d.id === 'doc_itm_projects');
          const freshProjChunks = freshSeed.chunks.filter((c) => c.documentId === 'doc_itm_projects');
          if (freshProjDoc && freshProjChunks.length > 0) {
            parsed.documents = parsed.documents.map((d) =>
              d.id === 'doc_itm_projects' ? freshProjDoc : d
            );
            parsed.chunks = [
              ...parsed.chunks.filter((c) => c.documentId !== 'doc_itm_projects'),
              ...freshProjChunks,
            ];
            saveDb(parsed);
          }
        }
        // Backfill lineStart / lineEnd on any legacy saved documents & chunks
        let touchedLineNumbers = false;
        const lineRangeLookup = new Map<string, { lineStart: number; lineEnd: number }>();
        for (const doc of parsed.documents || []) {
          for (const page of doc.pages || []) {
            const ranges = computePageParagraphLineRanges(page.paragraphs || []);
            const byIdx = new Map(ranges.map((r) => [r.paragraphIndex, r]));
            for (const para of page.paragraphs || []) {
              const range = byIdx.get(para.paragraphIndex);
              if (range) {
                lineRangeLookup.set(`${doc.id}_p${page.pageNumber}_${para.paragraphIndex}`, {
                  lineStart: range.lineStart,
                  lineEnd: range.lineEnd,
                });
                if (typeof para.lineStart !== 'number' || typeof para.lineEnd !== 'number') {
                  para.lineStart = range.lineStart;
                  para.lineEnd = range.lineEnd;
                  touchedLineNumbers = true;
                }
              }
            }
          }
        }
        for (const chunk of parsed.chunks || []) {
          const foundRange = lineRangeLookup.get(chunk.id) ||
            lineRangeLookup.get(`${chunk.documentId}_p${chunk.pageNumber}_${chunk.paragraphIndex}`);
          if (
            foundRange &&
            (typeof chunk.lineStart !== 'number' || typeof chunk.lineEnd !== 'number')
          ) {
            chunk.lineStart = foundRange.lineStart;
            chunk.lineEnd = foundRange.lineEnd;
            touchedLineNumbers = true;
          }
        }
        if (touchedLineNumbers) {
          saveDb(parsed);
        }
        cachedDb = parsed;
        return cachedDb;
      }
    }
  } catch {
    // Fall back to fresh seed if read/mkdir fails
  }
  cachedDb = createInitialSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: PolicySphereDatabase): void {
  cachedDb = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    // Continue running from in-memory cachedDb if filesystem is read-only
  }
}

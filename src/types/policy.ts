export type UserRole =
  | 'Student'
  | 'Faculty'
  | 'Department Head'
  | 'Administrator'
  | 'Management';

export type PolicyCategory =
  | 'Admissions'
  | 'Attendance'
  | 'Examinations'
  | 'Academic Integrity'
  | 'Student Conduct'
  | 'Project Submissions'
  | 'Grievance Redressal'
  | 'Anti-Ragging'
  | 'Faculty Management'
  | 'Research'
  | 'Data Privacy'
  | 'Cybersecurity';

export const POLICY_CATEGORIES: PolicyCategory[] = [
  'Admissions',
  'Attendance',
  'Examinations',
  'Academic Integrity',
  'Student Conduct',
  'Project Submissions',
  'Grievance Redressal',
  'Anti-Ragging',
  'Faculty Management',
  'Research',
  'Data Privacy',
  'Cybersecurity',
];

export const USER_ROLES: UserRole[] = [
  'Student',
  'Faculty',
  'Department Head',
  'Administrator',
  'Management',
];

export type ViewId = 'showcase' | 'ask' | 'viewer' | 'governance' | 'triage';

export type GovernanceTab = 'generator' | 'compliance' | 'uploads';

export interface Institution {
  id: string;
  name: string;
  shortCode: string;
  type: string;
  location: string;
  jurisdiction: string;
  setupMode: boolean;
  coursesOffered: string[];
  institutionSize: string;
  studentPopulation: number;
  facultyStructure: string;
  objectives: string;
  regulatoryRequirements: string[];
  departments: string[];
  createdAt: string;
}

export interface PolicyParagraph {
  paragraphIndex: number;
  sectionNumber: string;
  sectionTitle: string;
  text: string;
  lineStart?: number;
  lineEnd?: number;
}

export interface PolicyPage {
  pageNumber: number;
  paragraphs: PolicyParagraph[];
}

export interface PolicySection {
  sectionNumber: string;
  sectionTitle: string;
  pageNumber: number;
}

export interface PolicyDocument {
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
  status: 'Official / Published' | 'Under Review' | 'Archived';
  uploadedBy: string;
  uploadedAt: string;
  pages: PolicyPage[];
  sections: PolicySection[];
}

export interface PolicyChunk {
  id: string;
  institutionId: string;
  documentId: string;
  documentTitle: string;
  documentVersion: string;
  department: string;
  category: PolicyCategory;
  pageNumber: number;
  sectionNumber: string;
  sectionTitle: string;
  paragraphIndex: number;
  lineStart?: number;
  lineEnd?: number;
  content: string;
}

export interface Citation {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  sectionNumber: string;
  sectionTitle: string;
  pageNumber: number;
  quote: string;
  paragraphIndex?: number;
  lineStart?: number;
  lineEnd?: number;
}

export type AnswerStatus = 'Verified Source' | 'Needs Human Confirmation' | 'Not Found';

export type LegalityVerdict =
  | 'Legal & Permitted'
  | 'Conditional / Requires Approval'
  | 'Illegal / Policy Violation'
  | 'No Exemption Available';

export type ActionUrgency =
  | 'Immediate Action'
  | 'Standard Procedure'
  | 'Approval Required'
  | 'Escalation Required';

export interface AiActionSuggestion {
  headline: string;
  recommendedAction: string;
  urgency: ActionUrgency;
  nextSteps: string[];
}

export interface ClauseDossierCard {
  headline: string;
  body: string;
  citation?: Citation;
  verdict?: LegalityVerdict;
  conditions?: string;
}

export interface ClauseDossierBreakdown {
  problemClause: ClauseDossierCard;
  relatedClause: ClauseDossierCard;
  solutionCard: ClauseDossierCard;
  legalityVerification: ClauseDossierCard;
  actionSuggestion?: AiActionSuggestion;
}

export interface ExcelSheetSummary {
  sheetName: string;
  rowCount: number;
  columnCount: number;
  headers: string[];
  previewRows: string[][];
}

export type ExcelFindingStatus =
  | 'Compliant'
  | 'Flagged / Non-Compliant'
  | 'Needs Review'
  | 'Informational';

export interface ExcelRowFinding {
  sheetName: string;
  rowRef: string;
  itemLabel: string;
  status: ExcelFindingStatus;
  finding: string;
  policyReference: string;
}

export interface ExcelAnalysisReport {
  fileName: string;
  totalSheets: number;
  totalRows: number;
  sheets: ExcelSheetSummary[];
  findings: ExcelRowFinding[];
  indexedDocumentId?: string;
}

export interface QueryLog {
  id: string;
  institutionId: string;
  question: string;
  askedByRole: UserRole;
  askedByName: string;
  timestamp: string;
  simplifiedExplanation: string;
  citations: Citation[];
  status: AnswerStatus;
  guardrailNote: string;
  dossierCards?: ClauseDossierBreakdown;
  excelAnalysis?: ExcelAnalysisReport;
  feedback: 'helpful' | 'not_helpful' | null;
  escalatedTicketId?: string;
  autoFlagged?: boolean;
}

export interface ClarificationTicket {
  id: string;
  institutionId: string;
  queryLogId: string;
  question: string;
  studentName: string;
  department: string;
  aiDraftAnswer: string;
  retrievedChunks: PolicyChunk[];
  citations: Citation[];
  status: 'Pending Faculty Review' | 'Escalated to Admin' | 'Verified & Replied';
  facultyReply: string;
  reviewedBy?: string;
  reviewedRole?: UserRole;
  autoEscalated?: boolean;
  triageReason?: string;
  suggestedAction?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DraftSection {
  heading: string;
  body: string;
}

export interface DraftChecklistItem {
  id: string;
  item: string;
  completed: boolean;
  note: string;
}

export interface DraftVersionEntry {
  version: string;
  updatedAt: string;
  updatedBy: string;
  summary: string;
  sections: DraftSection[];
}

export interface PolicyDraft {
  id: string;
  institutionId: string;
  title: string;
  category: PolicyCategory;
  department: string;
  status: 'Draft' | 'Under Review' | 'Changes Requested' | 'Approved / Official' | 'Rejected';
  currentVersion: string;
  sections: DraftSection[];
  regulatoryNotes: string[];
  assumptions: string[];
  missingInfoWarnings: string[];
  completenessChecklist: DraftChecklistItem[];
  versionHistory: DraftVersionEntry[];
  reviewNotes: string;
  reviewedBy?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  publishedDocumentId?: string;
  sourcePrompt?: string;
  inferredProfile?: GeneratorIntake;
}

export interface ComplianceTask {
  id: string;
  institutionId: string;
  title: string;
  category: PolicyCategory;
  assignedDepartment: string;
  dueDate: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Open' | 'In Progress' | 'Completed';
  sourceType: 'Verified Policy Evidence' | 'AI-Generated Recommendation';
  evidenceNote: string;
  reminderTriggered: boolean;
  createdAt: string;
}

export interface CategoryCoverageItem {
  category: PolicyCategory;
  state: 'Covered' | 'Review Due' | 'Draft Only' | 'Missing';
  documentTitle?: string;
  version?: string;
  reviewDueDate?: string;
  daysRemaining?: number;
}

export interface ComplianceConflict {
  id: string;
  severity: 'High' | 'Medium';
  title: string;
  description: string;
  categories: PolicyCategory[];
}

export interface ComplianceAnalysis {
  institutionId: string;
  generatedAt: string;
  readinessScore: number;
  verifiedEvidence: {
    publishedCount: number;
    draftCount: number;
    coveredCategories: PolicyCategory[];
    missingMandatoryCategories: PolicyCategory[];
    upcomingReviews: Array<{
      documentId: string;
      title: string;
      version: string;
      reviewDueDate: string;
      daysRemaining: number;
    }>;
    versionInconsistencies: string[];
    coverageBreakdown?: CategoryCoverageItem[];
    conflicts?: ComplianceConflict[];
  };
  aiRecommendations: Array<{
    title: string;
    category: PolicyCategory;
    assignedDepartment: string;
    priority: 'High' | 'Medium' | 'Low';
    rationale: string;
    recommendedDueDate: string;
  }>;
}

export interface GeneratorIntake {
  institutionType: string;
  location: string;
  jurisdiction: string;
  coursesOffered: string;
  institutionSize: string;
  studentPopulation: string;
  facultyStructure: string;
  objectives: string;
  regulatoryRequirements: string;
}

export interface GeneratorClarifyingQuestion {
  id: string;
  question: string;
  reason: string;
  answer: string;
}

export interface PromptVersionEntry {
  version: string;
  label: string;
  stage: string;
  summary: string;
  improvements: string[];
  promptText: string;
}

export interface VerificationScenarioResult {
  id: string;
  scenarioNumber: number;
  topic: string;
  question: string;
  expectedBehavior:
    | 'Verified Grounded Answer'
    | 'Human Confirmation Required'
    | 'Strict Abstention & Escalation';
  simplifiedExplanation: string;
  status: AnswerStatus;
  legalityVerdict: LegalityVerdict;
  citedSection: string;
  originalExcerpt: string;
  citation?: Citation;
  autoEscalatedTicketId?: string;
  verificationStatus: 'Verified Match' | 'Verified Abstention' | 'Needs Review';
}

export interface SubmissionVerificationResponse {
  institutionId: string;
  institutionName: string;
  executedAt: string;
  passedCount: number;
  totalCount: number;
  scenarios: VerificationScenarioResult[];
  promptVersions: PromptVersionEntry[];
}

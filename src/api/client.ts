import type {
  ClarificationTicket,
  ComplianceAnalysis,
  ComplianceTask,
  DraftChecklistItem,
  DraftSection,
  GeneratorClarifyingQuestion,
  GeneratorIntake,
  Institution,
  PolicyCategory,
  PolicyChunk,
  PolicyDocument,
  PolicyDraft,
  QueryLog,
  SubmissionVerificationResponse,
  UserRole,
} from '../types/policy';

export interface InstitutionWithStats extends Institution {
  stats: {
    documents: number;
    chunks: number;
    pendingTickets: number;
    drafts: number;
    openTasks: number;
  };
}

async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const maxAttempts = 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fetch(input, {
        credentials: 'same-origin',
        ...init,
      });
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : '';
  if (!msg || msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('networkerror')) {
    throw new Error(
      'Connection to the PolicySphere server was interrupted. Please check that the preview is active and click retry.'
    );
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network request failed.');
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchInstitutions(): Promise<InstitutionWithStats[]> {
  const res = await apiFetch('/api/institutions');
  const data = await handleJson<{ institutions: InstitutionWithStats[] }>(res);
  return data.institutions;
}

export async function createInstitution(payload: Partial<Institution>): Promise<Institution> {
  const res = await apiFetch('/api/institutions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ institution: Institution }>(res);
  return data.institution;
}

export async function updateInstitution(
  institutionId: string,
  payload: Partial<Institution>
): Promise<Institution> {
  const res = await apiFetch(`/api/institutions/${encodeURIComponent(institutionId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ institution: Institution }>(res);
  return data.institution;
}

export async function fetchDocuments(institutionId: string): Promise<PolicyDocument[]> {
  const res = await apiFetch(`/api/documents?institutionId=${encodeURIComponent(institutionId)}`);
  const data = await handleJson<{ documents: PolicyDocument[] }>(res);
  return data.documents;
}

export async function uploadPolicyDocument(formData: FormData): Promise<{
  document: PolicyDocument;
  chunksIndexed: number;
  autoTagged?: {
    title: string;
    category: PolicyCategory;
    department: string;
    version: string;
    effectiveDate: string;
    reviewDueDate: string;
    confidenceNote: string;
  };
  complianceOverview?: {
    readinessScore: number;
    verifiedEvidence: ComplianceAnalysis['verifiedEvidence'];
    tasks: ComplianceTask[];
    autoCompletedCount: number;
    autoCreatedCount: number;
  };
}> {
  const res = await apiFetch('/api/documents/upload', {
    method: 'POST',
    body: formData,
  });
  return handleJson(res);
}

export async function updateDocumentMetadata(
  institutionId: string,
  documentId: string,
  payload: {
    title?: string;
    category?: PolicyCategory;
    department?: string;
    version?: string;
  }
): Promise<PolicyDocument> {
  const res = await apiFetch(`/api/documents/${encodeURIComponent(documentId)}/metadata`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ institutionId, ...payload }),
  });
  const data = await handleJson<{ document: PolicyDocument }>(res);
  return data.document;
}

export async function updateDocumentStatus(
  institutionId: string,
  documentId: string,
  status: PolicyDocument['status']
): Promise<PolicyDocument> {
  const res = await apiFetch(`/api/documents/${encodeURIComponent(documentId)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ institutionId, status }),
  });
  const data = await handleJson<{ document: PolicyDocument }>(res);
  return data.document;
}

export async function deletePolicyDocument(institutionId: string, documentId: string): Promise<void> {
  const res = await apiFetch(
    `/api/documents/${encodeURIComponent(documentId)}?institutionId=${encodeURIComponent(institutionId)}`,
    { method: 'DELETE' }
  );
  await handleJson<{ deleted: boolean }>(res);
}

export async function askPolicyQuestion(payload: {
  institutionId: string;
  question: string;
  categoryFilter?: string;
  role: UserRole;
  userName: string;
}): Promise<{
  queryLog: QueryLog;
  retrievedChunks: PolicyChunk[];
  autoTicket?: ClarificationTicket;
}> {
  const res = await apiFetch('/api/search/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function analyzeExcelInAsk(formData: FormData): Promise<{
  queryLog: QueryLog;
  retrievedChunks: PolicyChunk[];
  autoTicket?: ClarificationTicket;
  indexedDocument?: PolicyDocument;
}> {
  const res = await apiFetch('/api/search/analyze-excel', {
    method: 'POST',
    body: formData,
  });
  return handleJson(res);
}

export async function transcribeVoiceAudio(audioBlob: Blob): Promise<string> {
  const formData = new FormData();
  const ext = audioBlob.type.includes('mp4')
    ? 'mp4'
    : audioBlob.type.includes('ogg')
      ? 'ogg'
      : 'webm';
  formData.append('audio', audioBlob, `voice_prompt.${ext}`);
  const res = await apiFetch('/api/voice/transcribe', {
    method: 'POST',
    body: formData,
  });
  const data = await handleJson<{ transcript: string }>(res);
  return data.transcript;
}

export async function fetchQueryLogs(institutionId: string): Promise<QueryLog[]> {
  const res = await apiFetch(`/api/queries?institutionId=${encodeURIComponent(institutionId)}`);
  const data = await handleJson<{ queryLogs: QueryLog[] }>(res);
  return data.queryLogs;
}

export async function submitQueryFeedback(
  institutionId: string,
  queryId: string,
  feedback: 'helpful' | 'not_helpful'
): Promise<QueryLog> {
  const res = await apiFetch(`/api/queries/${encodeURIComponent(queryId)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ institutionId, feedback }),
  });
  const data = await handleJson<{ queryLog: QueryLog }>(res);
  return data.queryLog;
}

export async function fetchTickets(institutionId: string): Promise<ClarificationTicket[]> {
  const res = await apiFetch(`/api/tickets?institutionId=${encodeURIComponent(institutionId)}`);
  const data = await handleJson<{ tickets: ClarificationTicket[] }>(res);
  return data.tickets;
}

export async function escalateToFaculty(payload: {
  institutionId: string;
  queryLogId: string;
  studentName?: string;
  department?: string;
}): Promise<{ ticket: ClarificationTicket; queryLog: QueryLog }> {
  const res = await apiFetch('/api/tickets/escalate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ ticket: ClarificationTicket; queryLog: QueryLog }>(res);
}

export async function updateTicket(
  ticketId: string,
  payload: {
    institutionId: string;
    status: ClarificationTicket['status'];
    facultyReply?: string;
    reviewedBy?: string;
    reviewedRole?: UserRole;
  }
): Promise<ClarificationTicket> {
  const res = await apiFetch(`/api/tickets/${encodeURIComponent(ticketId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ ticket: ClarificationTicket }>(res);
  return data.ticket;
}

export async function fetchDrafts(institutionId: string): Promise<PolicyDraft[]> {
  const res = await apiFetch(`/api/drafts?institutionId=${encodeURIComponent(institutionId)}`);
  const data = await handleJson<{ drafts: PolicyDraft[] }>(res);
  return data.drafts;
}

export async function analyzeGeneratorInputs(payload: {
  institutionId: string;
  intake: GeneratorIntake;
  category: PolicyCategory;
}): Promise<{
  missingDetailsSummary: string;
  clarifyingQuestions: GeneratorClarifyingQuestion[];
}> {
  const res = await apiFetch('/api/generator/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function generatePolicyDraft(payload: {
  institutionId: string;
  intake: GeneratorIntake;
  category: PolicyCategory;
  department: string;
  clarifications: GeneratorClarifyingQuestion[];
  createdBy: string;
}): Promise<PolicyDraft> {
  const res = await apiFetch('/api/generator/draft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ draft: PolicyDraft }>(res);
  return data.draft;
}

export async function generateOneClickPolicy(payload: {
  institutionId: string;
  prompt: string;
  category?: PolicyCategory | 'Auto';
  department?: string;
  createdBy: string;
}): Promise<{ draft: PolicyDraft; inferredProfile: GeneratorIntake }> {
  const res = await apiFetch('/api/generator/one-click', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updatePolicyDraft(
  draftId: string,
  payload: {
    institutionId: string;
    title?: string;
    department?: string;
    sections?: DraftSection[];
    completenessChecklist?: DraftChecklistItem[];
    updatedBy?: string;
    summary?: string;
  }
): Promise<PolicyDraft> {
  const res = await apiFetch(`/api/drafts/${encodeURIComponent(draftId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ draft: PolicyDraft }>(res);
  return data.draft;
}

export async function runDraftWorkflow(
  draftId: string,
  payload: {
    institutionId: string;
    action: 'submit' | 'approve' | 'reject' | 'request_changes';
    reviewNotes?: string;
    actorName?: string;
    actorRole?: UserRole;
  }
): Promise<{ draft: PolicyDraft; publishedDocument?: PolicyDocument }> {
  const res = await apiFetch(`/api/drafts/${encodeURIComponent(draftId)}/workflow`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchComplianceOverview(institutionId: string): Promise<{
  readinessScore: number;
  verifiedEvidence: ComplianceAnalysis['verifiedEvidence'];
  tasks: ComplianceTask[];
}> {
  const res = await apiFetch(
    `/api/compliance/overview?institutionId=${encodeURIComponent(institutionId)}`
  );
  return handleJson(res);
}

export async function runComplianceAnalysis(institutionId: string): Promise<ComplianceAnalysis> {
  const res = await apiFetch('/api/compliance/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ institutionId }),
  });
  const data = await handleJson<{ analysis: ComplianceAnalysis }>(res);
  return data.analysis;
}

export async function createComplianceTask(payload: {
  institutionId: string;
  title: string;
  category: PolicyCategory;
  assignedDepartment: string;
  dueDate: string;
  priority: 'High' | 'Medium' | 'Low';
  sourceType: 'Verified Policy Evidence' | 'AI-Generated Recommendation';
  evidenceNote: string;
}): Promise<ComplianceTask> {
  const res = await apiFetch('/api/compliance/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ task: ComplianceTask }>(res);
  return data.task;
}

export async function updateComplianceTask(
  taskId: string,
  payload: {
    institutionId: string;
    status?: ComplianceTask['status'];
    reminderTriggered?: boolean;
  }
): Promise<ComplianceTask> {
  const res = await apiFetch(`/api/compliance/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ task: ComplianceTask }>(res);
  return data.task;
}

export async function runVerificationScenarios(
  institutionId: string
): Promise<SubmissionVerificationResponse> {
  const res = await apiFetch('/api/governance/verify-scenarios', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ institutionId }),
  });
  return handleJson<SubmissionVerificationResponse>(res);
}

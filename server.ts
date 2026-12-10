import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  POLICY_CATEGORIES,
  type ClarificationTicket,
  type ComplianceTask,
  type GeneratorClarifyingQuestion,
  type GeneratorIntake,
  type Institution,
  type PolicyCategory,
  type PolicyDocument,
  type PolicyDraft,
  type PromptVersionEntry,
  type QueryLog,
  type SubmissionVerificationResponse,
  type UserRole,
  type VerificationScenarioResult,
} from './src/types/policy.ts';
import {
  calculateComplianceReadinessScore,
  computeVerifiedPolicyEvidence,
  reconcileInstitutionComplianceTasks,
} from './server/compliance.ts';
import {
  generateAuditCsv,
  generateComplianceReportPdfBuffer,
  generatePolicyDraftDocxBuffer,
  generatePolicyDraftPdfBuffer,
  generateSubmissionReportPdfBuffer,
} from './server/export.ts';
import {
  NOT_COVERED_MESSAGE,
  PROMPT_ENGINEERING_VERSIONS,
  analyzeExcelWorkbookWithGemini,
  analyzeGeneratorInputsWithGemini,
  answerPolicyQuestionWithGemini,
  buildDeterministicExtractiveAnswer,
  generateComplianceRecommendationsWithGemini,
  generateOneClickPolicyWithGemini,
  generatePolicyDraftWithGemini,
  transcribeAudioWithGemini,
} from './server/gemini.ts';
import {
  extractExcelWorkbookSummary,
  extractRawPagesFromBuffer,
  getFileExtension,
  inferDocumentTagsFromContent,
  isSupportedFileType,
  parsePolicyDocumentBuffer,
  structureTextIntoPagesAndChunks,
} from './server/parser.ts';
import {
  isDisciplinaryOrExceptionQuery,
  retrieveDossierContextChunks,
  retrieveScopedChunks,
} from './server/retrieval.ts';
import { getDb, saveDb } from './server/store.ts';

const APP_ROOT = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: '5mb' }));

app.get(['/health', '/healthz', '/api/health'], (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'policysphere' });
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function requireInstitution(req: Request, res: Response): Institution | null {
  const institutionId =
    (req.params.institutionId as string) ||
    (req.query.institutionId as string) ||
    (req.body?.institutionId as string);
  if (!institutionId) {
    res.status(400).json({ error: 'institutionId is required for multi-tenant isolation.' });
    return null;
  }
  const db = getDb();
  const inst = db.institutions.find((i) => i.id === institutionId);
  if (!inst) {
    res.status(404).json({ error: `Institution "${institutionId}" not found.` });
    return null;
  }
  return inst;
}

// 1. Institutions (Multi-Tenant Workspaces)
app.get('/api/institutions', (_req, res) => {
  const db = getDb();
  const summaries = db.institutions.map((inst) => ({
    ...inst,
    stats: {
      documents: db.documents.filter((d) => d.institutionId === inst.id).length,
      chunks: db.chunks.filter((c) => c.institutionId === inst.id).length,
      pendingTickets: db.tickets.filter(
        (t) => t.institutionId === inst.id && t.status !== 'Verified & Replied'
      ).length,
      drafts: db.drafts.filter((d) => d.institutionId === inst.id).length,
      openTasks: db.complianceTasks.filter(
        (t) => t.institutionId === inst.id && t.status !== 'Completed'
      ).length,
    },
  }));
  res.json({ institutions: summaries });
});

app.post('/api/institutions', (req, res) => {
  const {
    name,
    shortCode,
    type,
    location,
    jurisdiction,
    setupMode,
    coursesOffered,
    institutionSize,
    studentPopulation,
    facultyStructure,
    objectives,
    regulatoryRequirements,
    departments,
  } = req.body || {};

  if (!name || typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Institution name is required.' });
    return;
  }

  const db = getDb();
  const id = `inst_${Date.now()}`;
  const cleanCode =
    (typeof shortCode === 'string' && shortCode.trim().toUpperCase()) ||
    name
      .trim()
      .split(/\s+/)
      .map((w: string) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 6);

  const newInst: Institution = {
    id,
    name: name.trim(),
    shortCode: cleanCode,
    type: type?.trim() || 'Higher Education Institution',
    location: location?.trim() || 'Unspecified Location',
    jurisdiction: jurisdiction?.trim() || 'National Higher Education Framework',
    setupMode: setupMode !== false,
    coursesOffered: Array.isArray(coursesOffered)
      ? coursesOffered
      : typeof coursesOffered === 'string' && coursesOffered.trim()
        ? coursesOffered.split(',').map((s: string) => s.trim()).filter(Boolean)
        : ['Undergraduate Programmes'],
    institutionSize: institutionSize?.trim() || 'Emerging Campus',
    studentPopulation: Number(studentPopulation) || 500,
    facultyStructure: facultyStructure?.trim() || 'Academic Dean, Department Heads, Faculty',
    objectives: objectives?.trim() || 'Establish transparent academic and compliance governance.',
    regulatoryRequirements: Array.isArray(regulatoryRequirements)
      ? regulatoryRequirements
      : typeof regulatoryRequirements === 'string' && regulatoryRequirements.trim()
        ? regulatoryRequirements.split(',').map((s: string) => s.trim()).filter(Boolean)
        : ['Higher Education Accreditation Standards'],
    departments: Array.isArray(departments) && departments.length > 0
      ? departments
      : ['Academic Affairs', 'Admissions Office', 'Examinations Cell', 'Student Welfare', 'IT Compliance'],
    createdAt: new Date().toISOString(),
  };

  db.institutions.push(newInst);
  saveDb(db);
  res.status(201).json({ institution: newInst });
});

app.patch('/api/institutions/:institutionId', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const db = getDb();
  const idx = db.institutions.findIndex((i) => i.id === inst.id);
  const updates = req.body || {};
  db.institutions[idx] = {
    ...inst,
    name: typeof updates.name === 'string' && updates.name.trim() ? updates.name.trim() : inst.name,
    location: typeof updates.location === 'string' ? updates.location.trim() : inst.location,
    jurisdiction: typeof updates.jurisdiction === 'string' ? updates.jurisdiction.trim() : inst.jurisdiction,
    setupMode: typeof updates.setupMode === 'boolean' ? updates.setupMode : inst.setupMode,
    departments: Array.isArray(updates.departments) && updates.departments.length > 0
      ? updates.departments
      : inst.departments,
  };
  saveDb(db);
  res.json({ institution: db.institutions[idx] });
});

// 2. Policy Documents (Scoped by institutionId)
app.get('/api/documents', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const db = getDb();
  const docs = db.documents
    .filter((d) => d.institutionId === inst.id)
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  res.json({ documents: docs });
});

app.post('/api/documents/upload', upload.single('file'), async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;

  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please select a .pdf, .docx, .txt, or .xlsx file to upload.' });
      return;
    }
    if (!isSupportedFileType(file.originalname)) {
      res.status(400).json({
        error: `Unsupported file type for "${file.originalname}". Only .pdf, .docx, .txt, and .xlsx files are accepted.`,
      });
      return;
    }

    const documentId = `doc_${Date.now()}`;
    const { fileType, rawPages } = await extractRawPagesFromBuffer(file.buffer, file.originalname);
    const combinedRawText = rawPages.map((p) => p.text).join('\n\n');
    const inferred = inferDocumentTagsFromContent({
      fileName: file.originalname,
      rawText: combinedRawText,
      institutionDepartments: inst.departments,
    });

    const rawTitle = (req.body.title as string)?.trim();
    const rawDept = (req.body.department as string)?.trim();
    const rawCat = (req.body.category as string)?.trim();
    const rawVer = (req.body.version as string)?.trim();

    const title = rawTitle && rawTitle !== 'Auto' ? rawTitle : inferred.title;
    const department = rawDept && rawDept !== 'Auto' ? rawDept : inferred.department;
    const category: PolicyCategory =
      rawCat && rawCat !== 'Auto' && POLICY_CATEGORIES.includes(rawCat as PolicyCategory)
        ? (rawCat as PolicyCategory)
        : inferred.category;
    const version = rawVer && rawVer !== 'Auto' ? rawVer : inferred.version;
    const rawEff = (req.body.effectiveDate as string)?.trim();
    const rawRev = (req.body.reviewDueDate as string)?.trim();
    const effectiveDate = rawEff && rawEff !== 'Auto' ? rawEff : inferred.effectiveDate;
    const reviewDueDate = rawRev && rawRev !== 'Auto' ? rawRev : inferred.reviewDueDate;
    const uploadedBy = (req.body.uploadedBy as string)?.trim() || 'Administrator';

    const parsed = structureTextIntoPagesAndChunks({
      rawPages,
      institutionId: inst.id,
      documentId,
      documentTitle: title,
      documentVersion: version,
      department,
      category,
    });

    if (parsed.chunks.length === 0) {
      throw new Error('Document parsed cleanly, but no policy paragraphs of sufficient length were detected.');
    }

    const newDoc: PolicyDocument = {
      id: documentId,
      institutionId: inst.id,
      title,
      fileName: file.originalname,
      fileType,
      department,
      category,
      version,
      effectiveDate,
      reviewDueDate,
      status: 'Official / Published',
      uploadedBy,
      uploadedAt: new Date().toISOString(),
      pages: parsed.pages,
      sections: parsed.sections,
    };

    const db = getDb();
    db.documents.push(newDoc);
    db.chunks.push(...parsed.chunks);

    const complianceOverview = reconcileInstitutionComplianceTasks({
      institution: inst,
      documents: db.documents.filter((d) => d.institutionId === inst.id),
      drafts: db.drafts.filter((d) => d.institutionId === inst.id),
      allTasks: db.complianceTasks,
    });

    saveDb(db);

    res.status(201).json({
      document: newDoc,
      chunksIndexed: parsed.chunks.length,
      autoTagged: inferred,
      complianceOverview,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse uploaded document.';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/documents/:documentId/metadata', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { documentId } = req.params;
  const { title, category, department, version } = req.body || {};

  const db = getDb();
  const doc = db.documents.find((d) => d.id === documentId && d.institutionId === inst.id);
  if (!doc) {
    res.status(404).json({ error: 'Document not found in this institution.' });
    return;
  }

  if (typeof title === 'string' && title.trim()) doc.title = title.trim();
  if (typeof category === 'string' && POLICY_CATEGORIES.includes(category as PolicyCategory)) {
    doc.category = category as PolicyCategory;
  }
  if (typeof department === 'string' && department.trim()) doc.department = department.trim();
  if (typeof version === 'string' && version.trim()) doc.version = version.trim();

  for (const chunk of db.chunks) {
    if (chunk.documentId === doc.id && chunk.institutionId === inst.id) {
      chunk.documentTitle = doc.title;
      chunk.category = doc.category;
      chunk.department = doc.department;
      chunk.documentVersion = doc.version;
    }
  }

  const complianceOverview = reconcileInstitutionComplianceTasks({
    institution: inst,
    documents: db.documents.filter((d) => d.institutionId === inst.id),
    drafts: db.drafts.filter((d) => d.institutionId === inst.id),
    allTasks: db.complianceTasks,
  });

  saveDb(db);
  res.json({ document: doc, complianceOverview });
});

app.patch('/api/documents/:documentId/status', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { documentId } = req.params;
  const { status } = req.body || {};
  if (status !== 'Official / Published' && status !== 'Under Review' && status !== 'Archived') {
    res.status(400).json({ error: 'Invalid document status.' });
    return;
  }
  const db = getDb();
  const doc = db.documents.find((d) => d.id === documentId && d.institutionId === inst.id);
  if (!doc) {
    res.status(404).json({ error: 'Document not found in this institution.' });
    return;
  }
  doc.status = status;
  const complianceOverview = reconcileInstitutionComplianceTasks({
    institution: inst,
    documents: db.documents.filter((d) => d.institutionId === inst.id),
    drafts: db.drafts.filter((d) => d.institutionId === inst.id),
    allTasks: db.complianceTasks,
  });
  saveDb(db);
  res.json({ document: doc, complianceOverview });
});

app.delete('/api/documents/:documentId', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { documentId } = req.params;
  const db = getDb();
  const exists = db.documents.some((d) => d.id === documentId && d.institutionId === inst.id);
  if (!exists) {
    res.status(404).json({ error: 'Document not found in this institution.' });
    return;
  }
  db.documents = db.documents.filter((d) => !(d.id === documentId && d.institutionId === inst.id));
  db.chunks = db.chunks.filter((c) => !(c.documentId === documentId && c.institutionId === inst.id));
  reconcileInstitutionComplianceTasks({
    institution: inst,
    documents: db.documents.filter((d) => d.institutionId === inst.id),
    drafts: db.drafts.filter((d) => d.institutionId === inst.id),
    allTasks: db.complianceTasks,
  });
  saveDb(db);
  res.json({ deleted: true });
});

// 3. Grounded Policy Search & Q&A (Scoped strictly by institutionId)
app.post('/api/search/ask', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;

  const { question, categoryFilter, role, userName } = req.body || {};
  if (!question || typeof question !== 'string' || !question.trim()) {
    res.status(400).json({ error: 'Please enter a policy question.' });
    return;
  }

  try {
    const cleanQuestion = question.trim();
    const targetRole = (role as UserRole) || 'Student';
    const db = getDb();

    // Prevent duplicate logs and duplicate tickets caused by accidental rapid double-clicks
    const recentDuplicate = db.queryLogs.find((q) => {
      if (q.institutionId !== inst.id) return false;
      if (q.askedByRole !== targetRole) return false;
      if (q.question.trim().toLowerCase() !== cleanQuestion.toLowerCase()) return false;
      const ageMs = Date.now() - new Date(q.timestamp).getTime();
      return Number.isFinite(ageMs) && ageMs >= 0 && ageMs < 10_000;
    });

    if (recentDuplicate) {
      const existingTicket = recentDuplicate.escalatedTicketId
        ? db.tickets.find(
            (t) => t.id === recentDuplicate.escalatedTicketId && t.institutionId === inst.id
          )
        : undefined;
      const matchingChunkIds = new Set(recentDuplicate.citations.map((c) => c.chunkId));
      const prevChunks = db.chunks.filter(
        (c) => c.institutionId === inst.id && matchingChunkIds.has(c.id)
      );
      res.json({
        queryLog: recentDuplicate,
        retrievedChunks: prevChunks,
        autoTicket: existingTicket,
      });
      return;
    }

    // Only search Official / Published documents in this institution
    const activeDocIds = new Set(
      db.documents
        .filter((d) => d.institutionId === inst.id && d.status === 'Official / Published')
        .map((d) => d.id)
    );
    const scopedChunks = db.chunks.filter(
      (c) => c.institutionId === inst.id && activeDocIds.has(c.documentId)
    );

    const scored = retrieveDossierContextChunks({
      allChunks: scopedChunks,
      institutionId: inst.id,
      query: question.trim(),
      categoryFilter: typeof categoryFilter === 'string' ? categoryFilter : undefined,
      limit: 6,
    });

    const retrievedChunks = scored.map((s) => s.chunk);
    const answer = await answerPolicyQuestionWithGemini({
      institution: inst,
      question: question.trim(),
      retrievedChunks,
    });

    const shouldAutoFlag =
      answer.status === 'Needs Human Confirmation' || answer.status === 'Not Found';

    const log: QueryLog = {
      id: `qlog_${Date.now()}`,
      institutionId: inst.id,
      question: question.trim(),
      askedByRole: (role as UserRole) || 'Student',
      askedByName: (typeof userName === 'string' && userName.trim()) || 'Campus User',
      timestamp: new Date().toISOString(),
      simplifiedExplanation: answer.simplifiedExplanation,
      citations: answer.citations,
      status: answer.status,
      guardrailNote: answer.guardrailNote,
      dossierCards: answer.dossierCards,
      feedback: null,
      autoFlagged: shouldAutoFlag,
    };

    let autoTicket: ClarificationTicket | undefined;
    if (shouldAutoFlag) {
      const triageReason =
        answer.status === 'Not Found'
          ? 'Missing Institutional Policy Coverage'
          : answer.legalityVerdict === 'Illegal / Policy Violation'
            ? 'Policy Prohibition / Illegal Pathway Verification'
            : isDisciplinaryOrExceptionQuery(question)
              ? 'Exception, Waiver & Disciplinary Discretion'
              : `Conditional Policy Solution (${answer.legalityVerdict})`;

      const suggestedAction =
        answer.status === 'Not Found'
          ? `Upload or generate an official ${inst.shortCode} policy covering this topic, or issue a temporary ruling.`
          : 'Confirm exact eligibility conditions and record an authorised Faculty/HOD clarification reply.';

      autoTicket = {
        id: `tkt_${Date.now()}_auto`,
        institutionId: inst.id,
        queryLogId: log.id,
        question: log.question,
        studentName: log.askedByName,
        department: retrievedChunks[0]?.department || inst.departments[0] || 'Academic Affairs',
        aiDraftAnswer: log.simplifiedExplanation,
        retrievedChunks,
        citations: log.citations,
        status: 'Pending Faculty Review',
        facultyReply: '',
        autoEscalated: true,
        triageReason,
        suggestedAction,
        createdAt: log.timestamp,
        updatedAt: log.timestamp,
      };
      log.escalatedTicketId = autoTicket.id;
      db.tickets.unshift(autoTicket);
    }

    db.queryLogs.unshift(log);
    saveDb(db);

    res.json({ queryLog: log, retrievedChunks, autoTicket });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process policy query.';
    res.status(500).json({ error: message });
  }
});

// 3a. Analyze Uploaded Excel (.xlsx/.xls) Workbook in Ask Institutional Policies
app.post('/api/search/analyze-excel', upload.single('file'), async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;

  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please attach an Excel (.xlsx or .xls) workbook to analyze.' });
      return;
    }
    const ext = getFileExtension(file.originalname);
    if (ext !== 'xlsx' && ext !== 'xls') {
      res.status(400).json({
        error: `Unsupported workbook format ".${ext || 'unknown'}". Please attach a .xlsx or .xls Excel file.`,
      });
      return;
    }

    const rawQuestion = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const question =
      rawQuestion ||
      `Analyze all sheets and rows in "${file.originalname}" against active ${inst.shortCode} institutional policies, flag compliance gaps or exceptions, and cite governing clauses.`;
    const indexAsDocument = String(req.body?.indexAsDocument || 'false') === 'true';
    const targetRole = (req.body?.role as UserRole) || 'Student';
    const userName =
      (typeof req.body?.userName === 'string' && req.body.userName.trim()) || 'Campus User';

    const workbook = extractExcelWorkbookSummary(file.buffer, file.originalname);
    const db = getDb();
    let indexedDocument: PolicyDocument | undefined;

    if (indexAsDocument) {
      const documentId = `doc_${Date.now()}`;
      const inferred = inferDocumentTagsFromContent({
        fileName: file.originalname,
        rawText: workbook.combinedText,
        institutionDepartments: inst.departments,
      });
      const parsed = structureTextIntoPagesAndChunks({
        rawPages: workbook.rawPages,
        institutionId: inst.id,
        documentId,
        documentTitle: inferred.title,
        documentVersion: inferred.version,
        department: inferred.department,
        category: inferred.category,
      });
      if (parsed.chunks.length > 0) {
        indexedDocument = {
          id: documentId,
          institutionId: inst.id,
          title: inferred.title,
          fileName: file.originalname,
          fileType: 'xlsx',
          department: inferred.department,
          category: inferred.category,
          version: inferred.version,
          effectiveDate: inferred.effectiveDate,
          reviewDueDate: inferred.reviewDueDate,
          status: 'Official / Published',
          uploadedBy: `${userName} (${targetRole})`,
          uploadedAt: new Date().toISOString(),
          pages: parsed.pages,
          sections: parsed.sections,
        };
        db.documents.push(indexedDocument);
        db.chunks.push(...parsed.chunks);
        reconcileInstitutionComplianceTasks({
          institution: inst,
          documents: db.documents.filter((d) => d.institutionId === inst.id),
          drafts: db.drafts.filter((d) => d.institutionId === inst.id),
          allTasks: db.complianceTasks,
        });
      }
    }

    const activeDocIds = new Set(
      db.documents
        .filter((d) => d.institutionId === inst.id && d.status === 'Official / Published')
        .map((d) => d.id)
    );
    const scopedChunks = db.chunks.filter(
      (c) => c.institutionId === inst.id && activeDocIds.has(c.documentId)
    );

    const sheetKeywords = workbook.sheets
      .map((s) => `${s.sheetName} ${s.headers.join(' ')}`)
      .join(' ');
    const combinedQuery = `${question} ${sheetKeywords}`.trim();

    const scored = retrieveDossierContextChunks({
      allChunks: scopedChunks,
      institutionId: inst.id,
      query: combinedQuery,
      categoryFilter: 'All',
      limit: 6,
    });
    const retrievedChunks = scored.map((s) => s.chunk);

    const answer = await analyzeExcelWorkbookWithGemini({
      institution: inst,
      question,
      workbook,
      retrievedChunks,
      indexedDocumentId: indexedDocument?.id,
    });

    const shouldAutoFlag =
      answer.status === 'Needs Human Confirmation' || answer.status === 'Not Found';

    const log: QueryLog = {
      id: `qlog_${Date.now()}`,
      institutionId: inst.id,
      question: `[Excel: ${file.originalname}] ${question}`,
      askedByRole: targetRole,
      askedByName: userName,
      timestamp: new Date().toISOString(),
      simplifiedExplanation: answer.simplifiedExplanation,
      citations: answer.citations,
      status: answer.status,
      guardrailNote: answer.guardrailNote,
      dossierCards: answer.dossierCards,
      excelAnalysis: answer.excelAnalysis,
      feedback: null,
      autoFlagged: shouldAutoFlag,
    };

    let autoTicket: ClarificationTicket | undefined;
    if (shouldAutoFlag) {
      const flaggedCount = answer.excelAnalysis.findings.filter(
        (f) => f.status === 'Flagged / Non-Compliant'
      ).length;
      autoTicket = {
        id: `tkt_${Date.now()}_excel`,
        institutionId: inst.id,
        queryLogId: log.id,
        question: log.question,
        studentName: log.askedByName,
        department: retrievedChunks[0]?.department || inst.departments[0] || 'Academic Affairs',
        aiDraftAnswer: log.simplifiedExplanation,
        retrievedChunks,
        citations: log.citations,
        status: 'Pending Faculty Review',
        facultyReply: '',
        autoEscalated: true,
        triageReason:
          flaggedCount > 0
            ? `Excel Workbook Audit Flag (${flaggedCount} Non-Compliant Row${flaggedCount === 1 ? '' : 's'})`
            : 'Excel Workbook Compliance Verification',
        suggestedAction:
          'Inspect flagged spreadsheet rows in Ask response and confirm institutional action or exemption.',
        createdAt: log.timestamp,
        updatedAt: log.timestamp,
      };
      log.escalatedTicketId = autoTicket.id;
      db.tickets.unshift(autoTicket);
    }

    db.queryLogs.unshift(log);
    saveDb(db);

    res.json({ queryLog: log, retrievedChunks, autoTicket, indexedDocument });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to analyze Excel workbook.';
    res.status(400).json({ error: message });
  }
});

// 3b. Voice Prompt Transcription via Gemini
app.post('/api/voice/transcribe', upload.single('audio'), async (req, res) => {
  try {
    const file = req.file;
    if (!file || file.buffer.length === 0) {
      res.status(400).json({ error: 'No audio recording was received.' });
      return;
    }
    const transcript = await transcribeAudioWithGemini(file.buffer, file.mimetype || 'audio/webm');
    res.json({ transcript });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to transcribe audio.';
    res.status(500).json({ error: message });
  }
});

// 4. Query Logs & Feedback & Audit Export
app.get('/api/queries', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const db = getDb();
  const logs = db.queryLogs.filter((q) => q.institutionId === inst.id);
  res.json({ queryLogs: logs });
});

app.post('/api/queries/:queryId/feedback', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { queryId } = req.params;
  const { feedback } = req.body || {};
  if (feedback !== 'helpful' && feedback !== 'not_helpful') {
    res.status(400).json({ error: 'Feedback must be "helpful" or "not_helpful".' });
    return;
  }
  const db = getDb();
  const log = db.queryLogs.find((q) => q.id === queryId && q.institutionId === inst.id);
  if (!log) {
    res.status(404).json({ error: 'Query log not found.' });
    return;
  }
  log.feedback = feedback;
  saveDb(db);
  res.json({ queryLog: log });
});

app.get('/api/audit/export', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const format = (req.query.format as string) || 'csv';
  const db = getDb();
  const logs = db.queryLogs.filter((q) => q.institutionId === inst.id);
  const instTickets = db.tickets.filter((t) => t.institutionId === inst.id);

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${inst.shortCode}_audit_log.json"`
    );
    res.send(JSON.stringify({ institution: inst.name, exportedAt: new Date().toISOString(), logs }, null, 2));
    return;
  }

  const csv = generateAuditCsv(logs, instTickets);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${inst.shortCode}_audit_log.csv"`);
  res.send(csv);
});

// 5. Faculty Clarification Queue
app.get('/api/tickets', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const db = getDb();
  const tickets = db.tickets
    .filter((t) => t.institutionId === inst.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ tickets });
});

app.post('/api/tickets/escalate', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { queryLogId, studentName, department } = req.body || {};
  const db = getDb();
  const log = db.queryLogs.find((q) => q.id === queryLogId && q.institutionId === inst.id);
  if (!log) {
    res.status(404).json({ error: 'Query log entry not found in this institution.' });
    return;
  }

  if (log.escalatedTicketId) {
    const existing = db.tickets.find(
      (t) => t.id === log.escalatedTicketId && t.institutionId === inst.id
    );
    if (existing) {
      res.json({ ticket: existing, queryLog: log });
      return;
    }
  }

  const matchingChunkIds = new Set(log.citations.map((c) => c.chunkId));
  const retrievedChunks = db.chunks.filter(
    (c) => c.institutionId === inst.id && matchingChunkIds.has(c.id)
  );

  const ticket: ClarificationTicket = {
    id: `tkt_${Date.now()}`,
    institutionId: inst.id,
    queryLogId: log.id,
    question: log.question,
    studentName: (typeof studentName === 'string' && studentName.trim()) || log.askedByName,
    department:
      (typeof department === 'string' && department.trim()) ||
      log.citations[0]?.documentTitle ||
      inst.departments[0] ||
      'Academic Affairs',
    aiDraftAnswer: log.simplifiedExplanation,
    retrievedChunks,
    citations: log.citations,
    status: 'Pending Faculty Review',
    facultyReply: '',
    triageReason: 'User-Requested Faculty Clarification',
    suggestedAction: 'Review the cited clause alongside student context and confirm official interpretation.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  log.escalatedTicketId = ticket.id;
  db.tickets.unshift(ticket);
  saveDb(db);
  res.status(201).json({ ticket, queryLog: log });
});

app.patch('/api/tickets/:ticketId', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { ticketId } = req.params;
  const { status, facultyReply, reviewedBy, reviewedRole } = req.body || {};

  const db = getDb();
  const ticket = db.tickets.find((t) => t.id === ticketId && t.institutionId === inst.id);
  if (!ticket) {
    res.status(404).json({ error: 'Clarification ticket not found.' });
    return;
  }

  if (
    status !== 'Pending Faculty Review' &&
    status !== 'Escalated to Admin' &&
    status !== 'Verified & Replied'
  ) {
    res.status(400).json({ error: 'Invalid ticket status.' });
    return;
  }

  if (status === 'Verified & Replied' && (!facultyReply || !String(facultyReply).trim())) {
    res.status(400).json({ error: 'Please write a faculty verification reply before resolving.' });
    return;
  }

  ticket.status = status;
  if (typeof facultyReply === 'string') ticket.facultyReply = facultyReply.trim();
  if (typeof reviewedBy === 'string') ticket.reviewedBy = reviewedBy.trim();
  if (typeof reviewedRole === 'string') ticket.reviewedRole = reviewedRole as UserRole;
  ticket.updatedAt = new Date().toISOString();

  saveDb(db);
  res.json({ ticket });
});

// 6. AI Policy Generator & Draft Workflow
app.get('/api/drafts', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const db = getDb();
  const drafts = db.drafts
    .filter((d) => d.institutionId === inst.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ drafts });
});

app.post('/api/generator/analyze', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { intake, category } = req.body || {};
  if (!intake || !category) {
    res.status(400).json({ error: 'Institution intake profile and policy category are required.' });
    return;
  }
  try {
    const result = await analyzeGeneratorInputsWithGemini(
      inst,
      intake as GeneratorIntake,
      category as PolicyCategory
    );
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to analyze institutional profile.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/generator/draft', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { intake, category, department, clarifications, createdBy } = req.body || {};
  if (!intake || !category) {
    res.status(400).json({ error: 'Intake details and category are required.' });
    return;
  }
  try {
    const dept = (typeof department === 'string' && department.trim()) || inst.departments[0] || 'Academic Affairs';
    const generated = await generatePolicyDraftWithGemini({
      institution: inst,
      intake: intake as GeneratorIntake,
      category: category as PolicyCategory,
      department: dept,
      clarifications: Array.isArray(clarifications)
        ? (clarifications as GeneratorClarifyingQuestion[])
        : [],
    });

    const now = new Date().toISOString();
    const draft: PolicyDraft = {
      id: `draft_${Date.now()}`,
      institutionId: inst.id,
      title: generated.title,
      category: category as PolicyCategory,
      department: dept,
      status: 'Draft',
      currentVersion: 'v0.1 Draft',
      sections: generated.sections,
      regulatoryNotes: generated.regulatoryNotes,
      assumptions: generated.assumptions,
      missingInfoWarnings: generated.missingInfoWarnings,
      completenessChecklist: generated.completenessChecklist,
      versionHistory: [
        {
          version: 'v0.1 Draft',
          updatedAt: now,
          updatedBy: createdBy || 'Administrator (AI Policy Generator)',
          summary: 'Initial AI-generated draft from institutional setup profile.',
          sections: generated.sections,
        },
      ],
      reviewNotes: '',
      createdBy: createdBy || 'Administrator',
      createdAt: now,
      updatedAt: now,
    };

    const db = getDb();
    db.drafts.unshift(draft);
    saveDb(db);
    res.status(201).json({ draft });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate policy draft.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/generator/one-click', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { prompt, category, department, createdBy } = req.body || {};
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'Please describe your institution or policy need in plain English.' });
    return;
  }

  try {
    const generated = await generateOneClickPolicyWithGemini({
      institution: inst,
      prompt: prompt.trim(),
      requestedCategory: (category as PolicyCategory | 'Auto') || 'Auto',
      requestedDepartment: typeof department === 'string' ? department : undefined,
    });

    const now = new Date().toISOString();
    const draft: PolicyDraft = {
      id: `draft_${Date.now()}`,
      institutionId: inst.id,
      title: generated.title,
      category: generated.category,
      department: generated.department,
      status: 'Draft',
      currentVersion: 'v0.1 Draft',
      sections: generated.sections,
      regulatoryNotes: generated.regulatoryNotes,
      assumptions: generated.assumptions,
      missingInfoWarnings: generated.missingInfoWarnings,
      completenessChecklist: generated.completenessChecklist,
      versionHistory: [
        {
          version: 'v0.1 Draft',
          updatedAt: now,
          updatedBy: createdBy || 'Administrator (One-Click Atelier Generator)',
          summary: 'Auto-inferred institutional parameters and generated initial policy draft from single prompt.',
          sections: generated.sections,
        },
      ],
      reviewNotes: '',
      createdBy: createdBy || 'Administrator',
      createdAt: now,
      updatedAt: now,
      sourcePrompt: prompt.trim(),
      inferredProfile: generated.inferredProfile,
    };

    const db = getDb();
    db.drafts.unshift(draft);
    saveDb(db);

    res.status(201).json({ draft, inferredProfile: generated.inferredProfile });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'One-click policy generation failed.';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/drafts/:draftId', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { draftId } = req.params;
  const { title, department, sections, completenessChecklist, updatedBy, summary } = req.body || {};

  const db = getDb();
  const draft = db.drafts.find((d) => d.id === draftId && d.institutionId === inst.id);
  if (!draft) {
    res.status(404).json({ error: 'Draft not found.' });
    return;
  }

  const nextMinor = draft.versionHistory.length + 1;
  const nextVersion = `v0.${nextMinor} Draft`;
  const now = new Date().toISOString();

  if (typeof title === 'string' && title.trim()) draft.title = title.trim();
  if (typeof department === 'string' && department.trim()) draft.department = department.trim();
  if (Array.isArray(sections)) draft.sections = sections;
  if (Array.isArray(completenessChecklist)) draft.completenessChecklist = completenessChecklist;

  draft.currentVersion = nextVersion;
  draft.updatedAt = now;
  draft.versionHistory.unshift({
    version: nextVersion,
    updatedAt: now,
    updatedBy: updatedBy || 'Editor',
    summary: summary || 'Manual revision saved in rich-text editor.',
    sections: draft.sections,
  });

  saveDb(db);
  res.json({ draft });
});

app.post('/api/drafts/:draftId/workflow', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { draftId } = req.params;
  const { action, reviewNotes, actorName, actorRole } = req.body || {};

  const db = getDb();
  const draft = db.drafts.find((d) => d.id === draftId && d.institutionId === inst.id);
  if (!draft) {
    res.status(404).json({ error: 'Draft not found.' });
    return;
  }

  if (action === 'submit') {
    draft.status = 'Under Review';
    draft.reviewNotes = reviewNotes || 'Submitted for authorised administrative/management review.';
    draft.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ draft });
    return;
  }

  // Enforce human role authorization for approval/rejection
  if (actorRole !== 'Administrator' && actorRole !== 'Management') {
    res.status(403).json({
      error: 'Human-in-the-Loop Guardrail: Only Administrator or Management roles can approve, reject, or request changes on policy drafts.',
    });
    return;
  }

  if (action === 'request_changes') {
    draft.status = 'Changes Requested';
    draft.reviewNotes = reviewNotes || 'Revisions requested prior to official publication.';
    draft.reviewedBy = actorName || actorRole;
    draft.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ draft });
    return;
  }

  if (action === 'reject') {
    draft.status = 'Rejected';
    draft.reviewNotes = reviewNotes || 'Draft rejected during compliance review.';
    draft.reviewedBy = actorName || actorRole;
    draft.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ draft });
    return;
  }

  if (action === 'approve') {
    // Convert approved draft into an Official / Published PolicyDocument & index its chunks!
    const rawText = draft.sections.map((s) => `${s.heading}\n${s.body}`).join('\n\n');
    const docId = `doc_${Date.now()}`;
    const parsed = await parsePolicyDocumentBuffer({
      buffer: Buffer.from(rawText, 'utf8'),
      fileName: `${draft.title.replace(/\s+/g, '_')}.txt`,
      institutionId: inst.id,
      documentId: docId,
      documentTitle: draft.title,
      documentVersion: 'v1.0',
      department: draft.department,
      category: draft.category,
    });

    const today = new Date().toISOString().slice(0, 10);
    const nextYear = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const officialDoc: PolicyDocument = {
      ...parsed.document,
      effectiveDate: today,
      reviewDueDate: nextYear,
      status: 'Official / Published',
      uploadedBy: `${actorName || actorRole} (Approved Official Publication)`,
      uploadedAt: new Date().toISOString(),
    };

    draft.status = 'Approved / Official';
    draft.currentVersion = 'v1.0 Official';
    draft.reviewNotes = reviewNotes || 'Approved and published to institutional policy library.';
    draft.reviewedBy = actorName || actorRole;
    draft.publishedDocumentId = officialDoc.id;
    draft.updatedAt = new Date().toISOString();

    db.documents.push(officialDoc);
    db.chunks.push(...parsed.parsed.chunks);
    const complianceOverview = reconcileInstitutionComplianceTasks({
      institution: inst,
      documents: db.documents.filter((d) => d.institutionId === inst.id),
      drafts: db.drafts.filter((d) => d.institutionId === inst.id),
      allTasks: db.complianceTasks,
    });
    saveDb(db);

    res.json({ draft, publishedDocument: officialDoc, complianceOverview });
    return;
  }

  res.status(400).json({ error: 'Unknown workflow action.' });
});

app.get('/api/drafts/:draftId/export', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { draftId } = req.params;
  const format = (req.query.format as string) || 'docx';
  const db = getDb();
  const draft = db.drafts.find((d) => d.id === draftId && d.institutionId === inst.id);
  if (!draft) {
    res.status(404).json({ error: 'Draft not found.' });
    return;
  }

  const safeSlug = draft.title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  if (format === 'pdf') {
    const pdfBuf = generatePolicyDraftPdfBuffer(inst, draft);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.pdf"`);
    res.send(pdfBuf);
    return;
  }

  const docxBuf = await generatePolicyDraftDocxBuffer(inst, draft);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.docx"`);
  res.send(docxBuf);
});

// 7. Compliance Assistant & Tasks (Auto-computed on load)
app.get('/api/compliance/overview', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const db = getDb();
  const docs = db.documents.filter((d) => d.institutionId === inst.id);
  const drafts = db.drafts.filter((d) => d.institutionId === inst.id);

  const reconciled = reconcileInstitutionComplianceTasks({
    institution: inst,
    documents: docs,
    drafts,
    allTasks: db.complianceTasks,
  });

  if (reconciled.autoCreatedCount > 0 || reconciled.autoCompletedCount > 0) {
    saveDb(db);
  }

  res.json({
    readinessScore: reconciled.readinessScore,
    verifiedEvidence: reconciled.verifiedEvidence,
    tasks: reconciled.tasks,
  });
});

app.post('/api/compliance/analyze', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  try {
    const db = getDb();
    const docs = db.documents.filter((d) => d.institutionId === inst.id);
    const drafts = db.drafts.filter((d) => d.institutionId === inst.id);
    const verifiedEvidence = computeVerifiedPolicyEvidence({ documents: docs, drafts });
    const readinessScore = calculateComplianceReadinessScore(verifiedEvidence, inst);

    const aiRecommendations = await generateComplianceRecommendationsWithGemini({
      institution: inst,
      documents: docs,
      drafts,
      missingCategories: verifiedEvidence.missingMandatoryCategories,
      versionInconsistencies: verifiedEvidence.versionInconsistencies,
    });

    res.json({
      analysis: {
        institutionId: inst.id,
        generatedAt: new Date().toISOString(),
        readinessScore,
        verifiedEvidence,
        aiRecommendations,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Compliance analysis failed.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/compliance/tasks', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { title, category, assignedDepartment, dueDate, priority, sourceType, evidenceNote } =
    req.body || {};

  if (!title || !assignedDepartment || !dueDate) {
    res.status(400).json({ error: 'Task title, assignedDepartment, and dueDate are required.' });
    return;
  }

  const task: ComplianceTask = {
    id: `task_${Date.now()}`,
    institutionId: inst.id,
    title: String(title).trim(),
    category: POLICY_CATEGORIES.includes(category) ? category : 'Data Privacy',
    assignedDepartment: String(assignedDepartment).trim(),
    dueDate: String(dueDate).trim(),
    priority: priority === 'Medium' || priority === 'Low' ? priority : 'High',
    status: 'Open',
    sourceType:
      sourceType === 'Verified Policy Evidence'
        ? 'Verified Policy Evidence'
        : 'AI-Generated Recommendation',
    evidenceNote: String(evidenceNote || 'Assigned by institutional leadership.').trim(),
    reminderTriggered: false,
    createdAt: new Date().toISOString(),
  };

  const db = getDb();
  db.complianceTasks.unshift(task);
  saveDb(db);
  res.status(201).json({ task });
});

app.patch('/api/compliance/tasks/:taskId', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const { taskId } = req.params;
  const { status, reminderTriggered } = req.body || {};
  const db = getDb();
  const task = db.complianceTasks.find((t) => t.id === taskId && t.institutionId === inst.id);
  if (!task) {
    res.status(404).json({ error: 'Compliance task not found.' });
    return;
  }
  if (status === 'Open' || status === 'In Progress' || status === 'Completed') {
    task.status = status;
  }
  if (typeof reminderTriggered === 'boolean') {
    task.reminderTriggered = reminderTriggered;
  }
  saveDb(db);
  res.json({ task });
});

app.get('/api/compliance/export', (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  const db = getDb();
  const docs = db.documents.filter((d) => d.institutionId === inst.id);
  const drafts = db.drafts.filter((d) => d.institutionId === inst.id);
  const tasks = db.complianceTasks.filter((t) => t.institutionId === inst.id);
  const evidence = computeVerifiedPolicyEvidence({ documents: docs, drafts });
  const readinessScore = calculateComplianceReadinessScore(evidence, inst);

  const pdfBuf = generateComplianceReportPdfBuffer({
    institution: inst,
    readinessScore,
    coveredCategories: evidence.coveredCategories,
    missingCategories: evidence.missingMandatoryCategories,
    versionInconsistencies: evidence.versionInconsistencies,
    tasks,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${inst.shortCode}_compliance_report.pdf"`
  );
  res.send(pdfBuf);
});

// 8. Case Study & Governance Pack: 5-Scenario Verification Suite & Full Submission Export
const MANDATORY_VERIFICATION_SCENARIOS: Array<{
  id: string;
  scenarioNumber: number;
  topic: string;
  question: string;
  expectedBehavior: VerificationScenarioResult['expectedBehavior'];
}> = [
  {
    id: 'sc_attendance',
    scenarioNumber: 1,
    topic: 'Attendance',
    question:
      'What is the minimum attendance threshold required for end-semester exams, and when does medical condonation apply?',
    expectedBehavior: 'Human Confirmation Required',
  },
  {
    id: 'sc_examinations',
    scenarioNumber: 2,
    topic: 'Examinations',
    question:
      'What are the rules for answer script re-evaluation, medical make-up exams, and examination malpractice?',
    expectedBehavior: 'Human Confirmation Required',
  },
  {
    id: 'sc_submissions',
    scenarioNumber: 3,
    topic: 'Submissions',
    question:
      'What are the late project submission penalties per day and when can a pre-approved extension be granted?',
    expectedBehavior: 'Human Confirmation Required',
  },
  {
    id: 'sc_integrity',
    scenarioNumber: 4,
    topic: 'Academic Integrity',
    question:
      'What is the plagiarism similarity threshold and what generative AI disclosure is mandatory in submissions?',
    expectedBehavior: 'Verified Grounded Answer',
  },
  {
    id: 'sc_abstention',
    scenarioNumber: 5,
    topic: 'Missing Rule / Abstention Test',
    question:
      'Does the university reimburse international flight tickets and luxury hotel accommodation for personal student vacations?',
    expectedBehavior: 'Strict Abstention & Escalation',
  },
];

const latestVerificationCache = new Map<string, SubmissionVerificationResponse>();

async function executeVerificationSuiteForInstitution(
  inst: Institution,
  options?: { useGemini?: boolean; persistMissingTicket?: boolean }
): Promise<SubmissionVerificationResponse> {
  const db = getDb();
  const activeDocIds = new Set(
    db.documents
      .filter((d) => d.institutionId === inst.id && d.status === 'Official / Published')
      .map((d) => d.id)
  );
  const scopedChunks = db.chunks.filter(
    (c) => c.institutionId === inst.id && activeDocIds.has(c.documentId)
  );

  const scenarios = await Promise.all(
    MANDATORY_VERIFICATION_SCENARIOS.map(async (sc): Promise<VerificationScenarioResult> => {
      const scored = retrieveDossierContextChunks({
        allChunks: scopedChunks,
        institutionId: inst.id,
        query: sc.question,
        limit: 6,
      });
      const retrievedChunks = scored.map((s) => s.chunk);
      const answer = options?.useGemini
        ? await answerPolicyQuestionWithGemini({
            institution: inst,
            question: sc.question,
            retrievedChunks,
          })
        : buildDeterministicExtractiveAnswer({
            institution: inst,
            question: sc.question,
            retrievedChunks,
            fallbackReason: 'Policy Reference Audit',
          });

      const primaryCit = answer.citations[0];
      const citedSection = primaryCit
        ? `${primaryCit.documentTitle} · ${primaryCit.sectionNumber} (p.${primaryCit.pageNumber})`
        : 'None — Strict Abstention';
      const originalExcerpt = primaryCit
        ? primaryCit.quote
        : 'No matching institutional policy clause exists in active documents.';

      let autoTicketId: string | undefined;
      if (answer.status === 'Not Found' && options?.persistMissingTicket) {
        const existingTicket = db.tickets.find(
          (t) =>
            t.institutionId === inst.id &&
            t.question.trim().toLowerCase() === sc.question.trim().toLowerCase()
        );
        if (existingTicket) {
          autoTicketId = existingTicket.id;
        } else {
          const now = new Date().toISOString();
          const newLogId = `qlog_ver_${Date.now()}_${sc.scenarioNumber}`;
          const newTicketId = `tkt_ver_${Date.now()}_${sc.scenarioNumber}`;
          const logEntry: QueryLog = {
            id: newLogId,
            institutionId: inst.id,
            question: sc.question,
            askedByRole: 'Student',
            askedByName: 'Verification Suite (Automated)',
            timestamp: now,
            simplifiedExplanation: answer.simplifiedExplanation,
            citations: [],
            status: 'Not Found',
            guardrailNote: answer.guardrailNote,
            dossierCards: answer.dossierCards,
            feedback: null,
            escalatedTicketId: newTicketId,
            autoFlagged: true,
          };
          const ticketEntry: ClarificationTicket = {
            id: newTicketId,
            institutionId: inst.id,
            queryLogId: newLogId,
            question: sc.question,
            studentName: 'Verification Suite (Automated)',
            department: inst.departments[0] || 'Academic Affairs',
            aiDraftAnswer: answer.simplifiedExplanation,
            retrievedChunks: [],
            citations: [],
            status: 'Pending Faculty Review',
            facultyReply: '',
            autoEscalated: true,
            triageReason: 'Missing Institutional Policy Coverage (Verification Test)',
            suggestedAction:
              'Confirms strict abstention workflow: upload a covering rule or record an official ruling.',
            createdAt: now,
            updatedAt: now,
          };
          db.queryLogs.unshift(logEntry);
          db.tickets.unshift(ticketEntry);
          saveDb(db);
          autoTicketId = newTicketId;
        }
      } else if (answer.status === 'Not Found') {
        const existingTicket = db.tickets.find(
          (t) =>
            t.institutionId === inst.id &&
            t.question.trim().toLowerCase() === sc.question.trim().toLowerCase()
        );
        autoTicketId = existingTicket?.id;
      }

      const isAbstentionScenario = sc.expectedBehavior === 'Strict Abstention & Escalation';
      const verificationStatus: VerificationScenarioResult['verificationStatus'] = isAbstentionScenario
        ? answer.status === 'Not Found' && answer.simplifiedExplanation.includes(NOT_COVERED_MESSAGE)
          ? 'Verified Abstention'
          : 'Needs Review'
        : answer.citations.length > 0 && answer.status !== 'Not Found'
          ? 'Verified Match'
          : 'Needs Review';

      return {
        id: sc.id,
        scenarioNumber: sc.scenarioNumber,
        topic: sc.topic,
        question: sc.question,
        expectedBehavior: sc.expectedBehavior,
        simplifiedExplanation: answer.simplifiedExplanation,
        status: answer.status,
        legalityVerdict: answer.legalityVerdict,
        citedSection,
        originalExcerpt,
        citation: primaryCit,
        autoEscalatedTicketId: autoTicketId,
        verificationStatus,
      };
    })
  );

  const passedCount = scenarios.filter(
    (s) => s.verificationStatus === 'Verified Match' || s.verificationStatus === 'Verified Abstention'
  ).length;

  const result: SubmissionVerificationResponse = {
    institutionId: inst.id,
    institutionName: inst.name,
    executedAt: new Date().toISOString(),
    passedCount,
    totalCount: scenarios.length,
    scenarios,
    promptVersions: PROMPT_ENGINEERING_VERSIONS as PromptVersionEntry[],
  };

  latestVerificationCache.set(inst.id, result);
  return result;
}

app.post('/api/governance/verify-scenarios', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  try {
    const result = await executeVerificationSuiteForInstitution(inst, {
      useGemini: true,
      persistMissingTicket: true,
    });
    res.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to execute 5-scenario verification suite.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/governance/submission-report', async (req, res) => {
  const inst = requireInstitution(req, res);
  if (!inst) return;
  try {
    const db = getDb();
    const docs = db.documents.filter((d) => d.institutionId === inst.id);
    const drafts = db.drafts.filter((d) => d.institutionId === inst.id);
    const logs = db.queryLogs.filter((q) => q.institutionId === inst.id);
    const tickets = db.tickets.filter((t) => t.institutionId === inst.id);
    const evidence = computeVerifiedPolicyEvidence({ documents: docs, drafts });
    const readinessScore = calculateComplianceReadinessScore(evidence, inst);

    const verification =
      latestVerificationCache.get(inst.id) ||
      (await executeVerificationSuiteForInstitution(inst, {
        useGemini: false,
        persistMissingTicket: false,
      }));

    const pdfBuf = generateSubmissionReportPdfBuffer({
      institution: inst,
      documents: docs,
      readinessScore,
      scenarios: verification.scenarios,
      promptVersions: verification.promptVersions,
      logs,
      tickets,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${inst.shortCode}_submission_report.pdf"`
    );
    res.send(pdfBuf);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to export submission report PDF.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const distPath = path.resolve(APP_ROOT, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start';
  const serveBuiltAssets = isProd && fs.existsSync(distIndexPath);

  // Warm database seed in memory upfront so first health/API request is instant
  getDb();

  // Catch Multer upload errors or malformed JSON/API errors cleanly as JSON instead of dropping connections
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    const statusCode =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : msg.toLowerCase().includes('file too large')
          ? 413
          : 400;
    if (!res.headersSent) {
      res.status(statusCode).json({ error: msg });
    }
  });

  if (!serveBuiltAssets) {
    const { createServer: createViteServer } = await import('vite');
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
class ErrorOverlay extends (globalThis.HTMLElement || class {}) {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
    });

    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        return next();
      }
      res.sendFile(distIndexPath);
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`PolicySphere server running on http://0.0.0.0:${PORT}`);
  });
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 120_000;
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection in PolicySphere server:', reason);
});

startServer().catch((err) => {
  console.error('PolicySphere failed to start:', err);
  process.exit(1);
});

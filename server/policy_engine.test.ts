import test from 'node:test';
import assert from 'node:assert/strict';
import { inferDocumentTagsFromContent, parsePolicyDocumentBuffer } from './parser.ts';
import {
  isDisciplinaryOrExceptionQuery,
  retrieveScopedChunks,
  verifyQuoteExistsInChunk,
} from './retrieval.ts';
import {
  buildAutomaticComplianceTasks,
  calculateComplianceReadinessScore,
  computeVerifiedPolicyEvidence,
  reconcileInstitutionComplianceTasks,
} from './compliance.ts';
import { getDb } from './store.ts';

test('parser extracts sections, page numbers, and chunks from txt with page markers', async () => {
  const sampleTxt = `1.1 Hostel Curfew Policy
Students residing in campus hostels must check in by 10:30 PM on weekdays unless an electronic late-pass is approved by the Warden.

--- Page 2 ---

2.1 Visitor Regulations
External visitors are permitted strictly in designated common lounges between 9:00 AM and 6:00 PM upon presenting valid government identification.`;

  const res = await parsePolicyDocumentBuffer({
    buffer: Buffer.from(sampleTxt, 'utf8'),
    fileName: 'hostel_policy.txt',
    institutionId: 'inst_test',
    documentId: 'doc_hostel',
    documentTitle: 'Hostel & Residential Policy',
    documentVersion: 'v1.0',
    department: 'Student Affairs',
    category: 'Student Conduct',
  });

  assert.equal(res.fileType, 'txt');
  assert.equal(res.parsed.pages.length, 2);
  assert.equal(res.parsed.sections.length, 2);
  assert.equal(res.parsed.chunks[0].pageNumber, 1);
  assert.equal(res.parsed.chunks[1].pageNumber, 2);
  assert.equal(res.parsed.chunks[1].institutionId, 'inst_test');
});

test('parser rejects unsupported file types and empty buffers', async () => {
  await assert.rejects(
    () =>
      parsePolicyDocumentBuffer({
        buffer: Buffer.from('hello', 'utf8'),
        fileName: 'malware.exe',
        institutionId: 'inst_test',
        documentId: 'doc_bad',
        documentTitle: 'Bad',
        documentVersion: 'v1.0',
        department: 'IT',
        category: 'Cybersecurity',
      }),
    /Unsupported file format/
  );

  await assert.rejects(
    () =>
      parsePolicyDocumentBuffer({
        buffer: Buffer.alloc(0),
        fileName: 'empty.txt',
        institutionId: 'inst_test',
        documentId: 'doc_empty',
        documentTitle: 'Empty',
        documentVersion: 'v1.0',
        department: 'IT',
        category: 'Cybersecurity',
      }),
    /empty/i
  );
});

test('multi-tenant retrieval strictly isolates chunks by institutionId', () => {
  const db = getDb();
  const itmResults = retrieveScopedChunks({
    allChunks: db.chunks,
    institutionId: 'inst_itm_ft',
    query: 'What is the minimum attendance threshold for semester exams?',
  });
  assert.ok(itmResults.length > 0);
  assert.ok(itmResults.every((r) => r.chunk.institutionId === 'inst_itm_ft'));
  assert.ok(itmResults[0].chunk.content.includes('75%'));

  // Querying Apex New University (0 published documents) must return 0 chunks
  const apexResults = retrieveScopedChunks({
    allChunks: db.chunks,
    institutionId: 'inst_apex_new',
    query: 'What is the minimum attendance threshold for semester exams?',
  });
  assert.equal(apexResults.length, 0);
});

test('disciplinary and exception guardrail flags sensitive queries and verifies quotes', () => {
  assert.equal(
    isDisciplinaryOrExceptionQuery('Can I get a medical condonation waiver for 67% attendance?'),
    true
  );
  assert.equal(
    isDisciplinaryOrExceptionQuery('What is the Turnitin similarity percentage limit?'),
    false
  );
  assert.equal(
    verifyQuoteExistsInChunk(
      'minimum of 75% aggregate attendance',
      'All full-time undergraduate students must maintain a minimum of 75% aggregate attendance in lectures.'
    ),
    true
  );
});

test('compliance evidence separates missing categories, deadlines, coverage breakdown, and readiness score accurately', () => {
  const db = getDb();
  const itm = db.institutions.find((i) => i.id === 'inst_itm_ft')!;
  const itmDocs = db.documents.filter((d) => d.institutionId === 'inst_itm_ft');
  const itmDrafts = db.drafts.filter((d) => d.institutionId === 'inst_itm_ft');

  const evidence = computeVerifiedPolicyEvidence({
    documents: itmDocs,
    drafts: itmDrafts,
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });

  assert.equal(evidence.publishedCount, 4);
  assert.ok(evidence.missingMandatoryCategories.includes('Anti-Ragging'));
  assert.ok(evidence.upcomingReviews.some((r) => r.documentId === 'doc_itm_integrity'));
  assert.equal(evidence.coverageBreakdown?.length, 10);

  const score = calculateComplianceReadinessScore(evidence, itm);
  assert.ok(score > 0 && score <= 100);
});

test('auto-tagging infers category, department, version, effectiveDate, and reviewDueDate from text', () => {
  const inferredCyber = inferDocumentTagsFromContent({
    fileName: 'campus_wifi_v2.4.txt',
    rawText: `Campus Cybersecurity & Ransomware Incident Policy
Effective Date: July 15, 2026
Next Review Due: 2027-06-30
1.1 Multi-Factor Authentication & Firewall Controls
All faculty and students accessing campus SSO and firewall VPN endpoints must enable multi-factor authentication and report any ransomware or phishing incident within 2 hours.`,
    institutionDepartments: ['Academic Affairs', 'IT & Compliance', 'Student Welfare'],
  });

  assert.equal(inferredCyber.category, 'Cybersecurity');
  assert.equal(inferredCyber.department, 'IT & Compliance');
  assert.equal(inferredCyber.version, 'v2.4');
  assert.equal(inferredCyber.effectiveDate, '2026-07-15');
  assert.equal(inferredCyber.reviewDueDate, '2027-06-30');
  assert.ok(inferredCyber.title.includes('Cybersecurity'));

  const inferredRagging = inferDocumentTagsFromContent({
    fileName: 'anti_ragging_charter.txt',
    rawText: `UGC Zero-Tolerance Anti-Ragging Policy
Section 1: Ragging Prevention & Hostel Freshers Protection
Any form of ragging or bullying on campus or hostels triggers immediate suspension and Anti-Ragging Squad inquiry.`,
    institutionDepartments: ['Academic Affairs', 'Student Welfare', 'IT'],
  });

  assert.equal(inferredRagging.category, 'Anti-Ragging');
  assert.equal(inferredRagging.department, 'Student Welfare');
  assert.equal(inferredRagging.version, 'v1.0');
});

test('buildAutomaticComplianceTasks and reconcileInstitutionComplianceTasks handle drift conflicts and auto-resolve published gaps', () => {
  const db = getDb();
  const itm = db.institutions.find((i) => i.id === 'inst_itm_ft')!;
  const itmDocs = db.documents.filter((d) => d.institutionId === 'inst_itm_ft');
  const itmDrafts = db.drafts.filter((d) => d.institutionId === 'inst_itm_ft');

  const evidence = computeVerifiedPolicyEvidence({
    documents: itmDocs,
    drafts: itmDrafts,
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });

  const existingTitles = new Set<string>([
    `establish & publish mandatory ${evidence.missingMandatoryCategories[0].toLowerCase()} policy`,
  ]);

  const generated = buildAutomaticComplianceTasks({
    institution: itm,
    evidence,
    existingTitles,
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });

  assert.ok(generated.length >= 2);
  assert.ok(generated.every((t) => t.sourceType === 'Verified Policy Evidence'));

  // Simulate adding an Anti-Ragging document -> open task for Anti-Ragging auto-resolves
  const taskList = [
    {
      id: 't_miss_rag',
      institutionId: itm.id,
      title: 'Establish & publish mandatory Anti-Ragging Policy',
      category: 'Anti-Ragging' as const,
      assignedDepartment: 'Student Welfare',
      dueDate: '2027-01-10',
      priority: 'High' as const,
      status: 'Open' as const,
      sourceType: 'Verified Policy Evidence' as const,
      evidenceNote: 'Missing',
      reminderTriggered: false,
      createdAt: '2026-12-08T00:00:00Z',
    },
  ];
  const docsWithRagging = [
    ...itmDocs,
    {
      ...itmDocs[0],
      id: 'doc_rag_test',
      category: 'Anti-Ragging' as const,
      title: 'Anti-Ragging Charter',
      reviewDueDate: '2027-12-01',
    },
  ];

  const reconciled = reconcileInstitutionComplianceTasks({
    institution: itm,
    documents: docsWithRagging,
    drafts: itmDrafts,
    allTasks: taskList,
  });

  assert.equal(reconciled.autoCompletedCount, 1);
  assert.equal(taskList[0].status, 'Completed');
});

import { retrieveDossierContextChunks } from './retrieval.ts';
import { buildDossierCards, normalizeLegalityVerdict } from './dossier.ts';

test('retrieveDossierContextChunks brings primary chunks plus cross-policy relief clauses strictly inside institution', () => {
  const db = getDb();
  const itmChunks = db.chunks.filter((c) => c.institutionId === 'inst_itm_ft');
  const results = retrieveDossierContextChunks({
    allChunks: itmChunks,
    institutionId: 'inst_itm_ft',
    query: 'What happens if my attendance is 68% due to hospitalization?',
    categoryFilter: 'Attendance',
    limit: 3,
  });

  assert.ok(results.length >= 2);
  assert.ok(results.every((r) => r.chunk.institutionId === 'inst_itm_ft'));
  assert.ok(results.some((r) => r.chunk.sectionNumber.includes('2.1') || r.chunk.content.toLowerCase().includes('condonation')));
});

test('buildDossierCards validates quotes and returns distinct 4-part dossier breakdown with legality verdict', () => {
  const db = getDb();
  const itm = db.institutions.find((i) => i.id === 'inst_itm_ft')!;
  const attChunks = db.chunks.filter((c) => c.documentId === 'doc_itm_attendance');

  const dossier = buildDossierCards({
    institution: itm,
    retrievedChunks: attChunks,
    verifiedCitations: [
      {
        chunkId: attChunks[1].id,
        documentId: attChunks[1].documentId,
        documentTitle: attChunks[1].documentTitle,
        sectionNumber: attChunks[1].sectionNumber,
        sectionTitle: attChunks[1].sectionTitle,
        pageNumber: attChunks[1].pageNumber,
        quote: attChunks[1].content,
      },
    ],
    rawDossier: {
      problemClause: { chunkId: attChunks[1].id, quote: attChunks[1].content, summary: '75% bar rule' },
      relatedClause: { chunkId: attChunks[2].id, quote: attChunks[2].content, summary: 'Medical condonation' },
      solutionPathway: {
        title: 'Petition for Medical Condonation within 5 working days',
        mechanismSummary: 'Apply under Section 2.1 with hospital discharge summary for Dean approval.',
        supportingChunkId: attChunks[2].id,
      },
      legalityVerification: {
        verdict: 'Conditional / Requires Approval',
        rationale: 'Permitted legally under Section 2.1 when medical certificates are submitted within 5 days and approved by the Dean of Academics.',
        conditions: 'Must sit between 65% and 74.9% attendance with verified medical proof.',
      },
    },
    simplifiedExplanation: 'Requires 75%, condonation allowed between 65-74.9%.',
    status: 'Needs Human Confirmation',
    disciplinaryOrException: true,
  });

  assert.ok(dossier.problemClause.headline.includes('1.2'));
  assert.ok(dossier.relatedClause.headline.includes('2.1'));
  assert.notEqual(dossier.problemClause.citation?.chunkId, dossier.relatedClause.citation?.chunkId);
  assert.equal(dossier.solutionCard.headline, 'Petition for Medical Condonation within 5 working days');
  assert.equal(dossier.legalityVerification.verdict, 'Conditional / Requires Approval');
  assert.equal(normalizeLegalityVerdict('Illegal under policy', 'Verified Source', false), 'Illegal / Policy Violation');
  assert.ok(dossier.actionSuggestion);
  assert.equal(dossier.actionSuggestion?.urgency, 'Approval Required');
  assert.ok((dossier.actionSuggestion?.nextSteps.length || 0) >= 2);
});

import { buildNotFoundDossier } from './dossier.ts';
import {
  hasStrongDomainOverlap,
  retrieveDossierContextChunks as retrieveContext,
} from './retrieval.ts';
import {
  NOT_COVERED_MESSAGE,
  buildDeterministicExtractiveAnswer,
} from './gemini.ts';
import { generateAuditCsv } from './export.ts';

test('buildNotFoundDossier sets Escalation Required action suggestion notification', () => {
  const db = getDb();
  const itm = db.institutions.find((i) => i.id === 'inst_itm_ft')!;
  const notFound = buildNotFoundDossier(itm, 'Not found in uploaded institutional documents.');
  assert.equal(notFound.legalityVerification.verdict, 'No Exemption Available');
  assert.equal(notFound.actionSuggestion?.urgency, 'Escalation Required');
  assert.ok(notFound.actionSuggestion?.headline.includes('ITM'));
  assert.ok((notFound.actionSuggestion?.nextSteps.length || 0) >= 2);
});

test('hasStrongDomainOverlap rejects unsupported out-of-domain questions and deterministic fallback abstains cleanly', () => {
  const db = getDb();
  const itm = db.institutions.find((i) => i.id === 'inst_itm_ft')!;
  const itmChunks = db.chunks.filter((c) => c.institutionId === 'inst_itm_ft');

  const outOfDomainQuestion =
    'Does the university reimburse international flight tickets and luxury hotel accommodation for personal student vacations?';
  assert.equal(hasStrongDomainOverlap(outOfDomainQuestion, itmChunks), false);

  const abstention = buildDeterministicExtractiveAnswer({
    institution: itm,
    question: outOfDomainQuestion,
    retrievedChunks: itmChunks.slice(0, 2),
  });
  assert.equal(abstention.status, 'Not Found');
  assert.equal(abstention.citations.length, 0);
  assert.ok(abstention.simplifiedExplanation.includes(NOT_COVERED_MESSAGE));

  const attChunks = retrieveContext({
    allChunks: itmChunks,
    institutionId: 'inst_itm_ft',
    query: 'What is the minimum attendance threshold and medical condonation rule?',
    limit: 4,
  }).map((s) => s.chunk);
  const grounded = buildDeterministicExtractiveAnswer({
    institution: itm,
    question: 'What is the minimum attendance threshold and medical condonation rule?',
    retrievedChunks: attChunks,
  });
  assert.ok(grounded.citations.length >= 1);
  assert.ok(grounded.simplifiedExplanation.includes('75%'));
});

test('generateAuditCsv outputs Google Sheets columns and deduplicates double-click queries', () => {
  const db = getDb();
  const baseLog = db.queryLogs.find((q) => q.institutionId === 'inst_itm_ft')!;
  const duplicateLog = {
    ...baseLog,
    id: `${baseLog.id}_dup`,
  };
  const csv = generateAuditCsv([baseLog, duplicateLog], db.tickets);
  const lines = csv.trim().split('\n');
  assert.ok(lines[0].includes('Timestamp,Student / Role,Question,AI Response,Cited Policy & Section,Grounding Status,Human Confirmation Status'));
  assert.equal(lines.length, 2);
});

import * as XLSX from 'xlsx';
import { extractExcelWorkbookSummary } from './parser.ts';
import { buildDeterministicExcelAnalysis } from './gemini.ts';
import { computePageParagraphLineRanges, formatLineRange } from '../src/lib/lineNumbers.ts';

test('indexed policy chunks have exact deterministic lineStart and lineEnd matching Policy Reader lines and pet-bird query abstains', () => {
  const db = getDb();
  const itm = db.institutions.find((i) => i.id === 'inst_itm_ft')!;
  const attDoc = db.documents.find((d) => d.id === 'doc_itm_attendance')!;
  const page1 = attDoc.pages[0];
  const computedRanges = computePageParagraphLineRanges(page1.paragraphs);

  const page1Chunks = db.chunks.filter(
    (c) => c.documentId === attDoc.id && c.pageNumber === 1
  );
  assert.ok(page1Chunks.length >= 2);
  for (const chunk of page1Chunks) {
    const matchRange = computedRanges.find((r) => r.paragraphIndex === chunk.paragraphIndex);
    assert.ok(matchRange);
    assert.equal(chunk.lineStart, matchRange.lineStart);
    assert.equal(chunk.lineEnd, matchRange.lineEnd);
    assert.ok(formatLineRange(chunk.lineStart, chunk.lineEnd).startsWith('Line'));
  }

  const itmChunks = db.chunks.filter((c) => c.institutionId === 'inst_itm_ft');
  const petQuestion = 'What is the university policy for keeping a pet bird inside campus hostels?';
  assert.equal(hasStrongDomainOverlap(petQuestion, itmChunks), false);
  const abstention = buildDeterministicExtractiveAnswer({
    institution: itm,
    question: petQuestion,
    retrievedChunks: itmChunks.slice(0, 2),
  });
  assert.equal(abstention.status, 'Not Found');
  assert.equal(abstention.citations.length, 0);
});

test('excel parser and grounded analyzer extract multi-sheet .xlsx workbooks and flag threshold compliance', async () => {
  const wb = XLSX.utils.book_new();
  const attendanceSheet = XLSX.utils.aoa_to_sheet([
    ['Student Name', 'Attendance %', 'Medical Proof'],
    ['Aarav Sharma', '68%', 'Hospital Discharge Summary'],
    ['Riya Patel', '84%', 'None Needed'],
    ['Kabir Verma', '54%', 'Unverified Note'],
  ]);
  const summarySheet = XLSX.utils.aoa_to_sheet([
    ['Department', 'Average Attendance'],
    ['Computer Science', '79%'],
  ]);
  XLSX.utils.book_append_sheet(wb, attendanceSheet, 'Attendance');
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  const summary = extractExcelWorkbookSummary(xlsxBuffer, 'semester_attendance.xlsx');
  assert.equal(summary.totalSheets, 2);
  assert.equal(summary.totalRows, 4);
  assert.equal(summary.sheets[0].sheetName, 'Attendance');
  assert.deepEqual(summary.sheets[0].headers, ['Student Name', 'Attendance %', 'Medical Proof']);

  const parsedDoc = await parsePolicyDocumentBuffer({
    buffer: xlsxBuffer,
    fileName: 'semester_attendance.xlsx',
    institutionId: 'inst_itm_ft',
    documentId: 'doc_xlsx_test',
    documentTitle: 'Semester Attendance Audit',
    documentVersion: 'v1.0',
    department: 'Academic Affairs',
    category: 'Attendance',
  });
  assert.equal(parsedDoc.fileType, 'xlsx');
  assert.equal(parsedDoc.parsed.pages.length, 2);
  assert.ok(parsedDoc.parsed.chunks.length >= 2);

  const db = getDb();
  const itm = db.institutions.find((i) => i.id === 'inst_itm_ft')!;
  const attChunks = db.chunks.filter(
    (c) => c.institutionId === 'inst_itm_ft' && c.category === 'Attendance'
  );

  const analysis = buildDeterministicExcelAnalysis({
    institution: itm,
    question: 'Check student attendance eligibility against policy thresholds',
    workbook: summary,
    retrievedChunks: attChunks,
  });

  assert.equal(analysis.excelAnalysis.totalSheets, 2);
  assert.ok(analysis.citations.length >= 1);
  assert.ok(analysis.excelAnalysis.findings.some((f) => f.status === 'Flagged / Non-Compliant'));
  assert.ok(analysis.excelAnalysis.findings.some((f) => f.status === 'Needs Review'));
  assert.ok(analysis.excelAnalysis.findings.some((f) => f.status === 'Compliant'));
});




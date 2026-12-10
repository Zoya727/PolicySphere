import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import type {
  ClarificationTicket,
  ComplianceTask,
  Institution,
  PolicyDocument,
  PolicyDraft,
  PromptVersionEntry,
  QueryLog,
  VerificationScenarioResult,
} from '../src/types/policy.ts';

export async function generatePolicyDraftDocxBuffer(
  institution: Institution,
  draft: PolicyDraft
): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({
      text: `${institution.name} (${institution.shortCode})`,
      heading: HeadingLevel.HEADING_3,
    }),
    new Paragraph({
      text: draft.title,
      heading: HeadingLevel.HEADING_1,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Category: ${draft.category}  |  Department: ${draft.department}  |  Version: ${draft.currentVersion}  |  Status: ${draft.status}`,
          italics: true,
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: 'NOTICE: AI-Generated Draft — Not Legally Verified. Requires Authorised Human Review & Approval Before Publication.',
          bold: true,
        }),
      ],
    }),
    new Paragraph({ text: '' }),
  ];

  for (const sec of draft.sections) {
    children.push(
      new Paragraph({
        text: sec.heading,
        heading: HeadingLevel.HEADING_2,
      }),
      new Paragraph({
        text: sec.body,
      }),
      new Paragraph({ text: '' })
    );
  }

  if (draft.regulatoryNotes.length > 0) {
    children.push(new Paragraph({ text: 'Regulatory & Reference Notes', heading: HeadingLevel.HEADING_2 }));
    for (const note of draft.regulatoryNotes) {
      children.push(new Paragraph({ text: `• ${note}` }));
    }
    children.push(new Paragraph({ text: '' }));
  }

  if (draft.assumptions.length > 0) {
    children.push(new Paragraph({ text: 'Explicit Assumptions', heading: HeadingLevel.HEADING_2 }));
    for (const a of draft.assumptions) {
      children.push(new Paragraph({ text: `• ${a}` }));
    }
    children.push(new Paragraph({ text: '' }));
  }

  if (draft.missingInfoWarnings.length > 0) {
    children.push(new Paragraph({ text: 'Missing-Information Warnings', heading: HeadingLevel.HEADING_2 }));
    for (const w of draft.missingInfoWarnings) {
      children.push(new Paragraph({ text: `• ${w}` }));
    }
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(doc);
}

export function generatePolicyDraftPdfBuffer(institution: Institution, draft: PolicyDraft): Buffer {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 48;
  const maxWidth = pdf.internal.pageSize.getWidth() - margin * 2;
  const pageHeight = pdf.internal.pageSize.getHeight();
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      pdf.addPage();
      y = 52;
    }
  };

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`${institution.name.toUpperCase()} (${institution.shortCode})`, margin, y);
  y += 20;

  pdf.setFontSize(18);
  pdf.setTextColor(15, 23, 42);
  const titleLines = pdf.splitTextToSize(draft.title, maxWidth) as string[];
  pdf.text(titleLines, margin, y);
  y += titleLines.length * 22 + 6;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    `Category: ${draft.category}  |  Department: ${draft.department}  |  ${draft.currentVersion}  |  Status: ${draft.status}`,
    margin,
    y
  );
  y += 20;

  // Draft warning banner
  pdf.setFillColor(254, 243, 199);
  pdf.rect(margin, y, maxWidth, 32, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(146, 64, 14);
  const warnLines = pdf.splitTextToSize(
    'AI-Generated Draft — Not Legally Verified. Requires Authorised Human Review & Approval Before Publication.',
    maxWidth - 16
  ) as string[];
  pdf.text(warnLines, margin + 8, y + 13);
  y += 46;

  for (const sec of draft.sections) {
    ensureSpace(48);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    const hLines = pdf.splitTextToSize(sec.heading, maxWidth) as string[];
    pdf.text(hLines, margin, y);
    y += hLines.length * 15 + 4;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(51, 65, 85);
    const bLines = pdf.splitTextToSize(sec.body, maxWidth) as string[];
    for (const line of bLines) {
      ensureSpace(16);
      pdf.text(line, margin, y);
      y += 14;
    }
    y += 10;
  }

  const addBulletSection = (heading: string, items: string[]) => {
    if (items.length === 0) return;
    ensureSpace(40);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text(heading, margin, y);
    y += 16;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(51, 65, 85);
    for (const item of items) {
      const lines = pdf.splitTextToSize(`• ${item}`, maxWidth) as string[];
      for (const l of lines) {
        ensureSpace(14);
        pdf.text(l, margin, y);
        y += 13;
      }
      y += 4;
    }
    y += 8;
  };

  addBulletSection('Regulatory & Reference Notes', draft.regulatoryNotes);
  addBulletSection('Explicit Assumptions', draft.assumptions);
  addBulletSection('Missing-Information Warnings', draft.missingInfoWarnings);

  const arrayBuf = pdf.output('arraybuffer');
  return Buffer.from(arrayBuf);
}

export function generateComplianceReportPdfBuffer(params: {
  institution: Institution;
  readinessScore: number;
  coveredCategories: string[];
  missingCategories: string[];
  versionInconsistencies: string[];
  tasks: ComplianceTask[];
}): Buffer {
  const { institution, readinessScore, coveredCategories, missingCategories, versionInconsistencies, tasks } = params;
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 48;
  const maxWidth = pdf.internal.pageSize.getWidth() - margin * 2;
  const pageHeight = pdf.internal.pageSize.getHeight();
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 50) {
      pdf.addPage();
      y = 52;
    }
  };

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`Compliance Status Report — ${institution.name}`, margin, y);
  y += 18;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `Generated: ${new Date().toISOString().slice(0, 10)}  |  Readiness Score: ${readinessScore}%  |  Jurisdiction: ${institution.jurisdiction}`,
    margin,
    y
  );
  y += 24;

  const addList = (title: string, items: string[]) => {
    ensureSpace(36);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text(title, margin, y);
    y += 15;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(51, 65, 85);
    if (items.length === 0) {
      pdf.text('• None recorded.', margin, y);
      y += 18;
      return;
    }
    for (const item of items) {
      const lines = pdf.splitTextToSize(`• ${item}`, maxWidth) as string[];
      for (const l of lines) {
        ensureSpace(14);
        pdf.text(l, margin, y);
        y += 13;
      }
      y += 3;
    }
    y += 8;
  };

  addList('Verified Policy Categories Covered', coveredCategories);
  addList('Missing Mandatory Policy Categories', missingCategories);
  addList('Detected Version & Library Inconsistencies', versionInconsistencies);

  ensureSpace(40);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`Assigned Compliance Tasks (${tasks.length})`, margin, y);
  y += 16;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  for (const t of tasks) {
    ensureSpace(44);
    const head = `[${t.status}] ${t.title} — ${t.assignedDepartment} (Due: ${t.dueDate}, Priority: ${t.priority})`;
    const headLines = pdf.splitTextToSize(head, maxWidth) as string[];
    pdf.setFont('helvetica', 'bold');
    pdf.text(headLines, margin, y);
    y += headLines.length * 12;
    pdf.setFont('helvetica', 'normal');
    const subLines = pdf.splitTextToSize(`Source: ${t.sourceType} — ${t.evidenceNote}`, maxWidth) as string[];
    pdf.text(subLines, margin, y);
    y += subLines.length * 12 + 8;
  }

  return Buffer.from(pdf.output('arraybuffer'));
}

export function deduplicateQueryLogs(logs: QueryLog[]): QueryLog[] {
  const sorted = [...logs].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
  const seenMinuteKeys = new Set<string>();
  const result: QueryLog[] = [];
  for (const log of sorted) {
    const ts = new Date(log.timestamp).getTime();
    const minuteBucket = Number.isFinite(ts) ? Math.floor(ts / 60000) : log.timestamp;
    const key = `${minuteBucket}::${log.askedByRole}::${log.question.trim().toLowerCase()}`;
    if (seenMinuteKeys.has(key)) continue;
    seenMinuteKeys.add(key);
    result.push(log);
  }
  return result;
}

export function resolveHumanConfirmationStatus(
  log: QueryLog,
  tickets: ClarificationTicket[] = []
): string {
  const ticket =
    (log.escalatedTicketId
      ? tickets.find((t) => t.id === log.escalatedTicketId)
      : undefined) || tickets.find((t) => t.queryLogId === log.id);

  if (ticket) {
    if (ticket.status === 'Verified & Replied') {
      return `Confirmed by ${ticket.reviewedBy || 'Faculty'}`;
    }
    if (ticket.status === 'Escalated to Admin') {
      return 'Escalated to Admin';
    }
    return 'Pending Faculty Review';
  }

  if (log.status === 'Verified Source') return 'Verified Policy';
  if (log.status === 'Not Found') return 'Pending Faculty Confirmation';
  return 'Pending Confirmation';
}

export function generateAuditCsv(
  logs: QueryLog[],
  tickets: ClarificationTicket[] = []
): string {
  const escape = (val: string) =>
    `"${(val || '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
  const headers = [
    'Timestamp',
    'Student / Role',
    'Question',
    'AI Response',
    'Cited Policy & Section',
    'Grounding Status',
    'Human Confirmation Status',
    'Ticket Reference',
  ];

  const deduped = deduplicateQueryLogs(logs);
  const rows = deduped.map((l) => {
    const cited =
      l.citations.length > 0
        ? l.citations
            .map((c) => `${c.documentTitle} (${c.sectionNumber}, p.${c.pageNumber})`)
            .join(' | ')
        : 'None — Not Covered';
    const confirmationStatus = resolveHumanConfirmationStatus(l, tickets);
    return [
      escape(l.timestamp),
      escape(`${l.askedByName} (${l.askedByRole})`),
      escape(l.question),
      escape(l.simplifiedExplanation),
      escape(cited),
      escape(l.status),
      escape(confirmationStatus),
      escape(l.escalatedTicketId || 'None'),
    ];
  });
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function generateSubmissionReportPdfBuffer(params: {
  institution: Institution;
  documents: PolicyDocument[];
  readinessScore: number;
  scenarios: VerificationScenarioResult[];
  promptVersions: PromptVersionEntry[];
  logs: QueryLog[];
  tickets: ClarificationTicket[];
}): Buffer {
  const { institution, documents, readinessScore, scenarios, promptVersions, logs, tickets } =
    params;
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  const maxWidth = pdf.internal.pageSize.getWidth() - margin * 2;
  const pageHeight = pdf.internal.pageSize.getHeight();
  let y = 50;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      pdf.addPage();
      y = 50;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(34);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 23, 42);
    pdf.text(title, margin, y);
    y += 18;
  };

  const addBodyParagraph = (text: string, fontSize = 9.5) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(fontSize);
    pdf.setTextColor(51, 65, 85);
    const lines = pdf.splitTextToSize(text, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(14);
      pdf.text(line, margin, y);
      y += 13;
    }
    y += 6;
  };

  // Cover Header
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`POLICYSPHERE SUBMISSION REPORT · ${institution.shortCode}`, margin, y);
  y += 20;

  pdf.setFontSize(18);
  pdf.setTextColor(15, 23, 42);
  const headerLines = pdf.splitTextToSize(
    `Case Study & Governance Pack — ${institution.name}`,
    maxWidth
  ) as string[];
  pdf.text(headerLines, margin, y);
  y += headerLines.length * 22 + 4;

  addBodyParagraph(
    `Generated: ${new Date().toISOString().slice(0, 10)} | Active Policy Documents: ${documents.length} | Compliance Readiness: ${readinessScore}% | Jurisdiction: ${institution.jurisdiction}`,
    9.5
  );
  y += 6;

  // 1. System Workflow
  addSectionTitle('1. End-to-End Automated System Workflow');
  const workflowStages = [
    'Stage 1 — Document Upload & Chunk Indexing: Policy PDF/DOCX/TXT files are parsed with page numbers and numbered sections into tenant-isolated institutional chunks.',
    'Stage 2 — Natural-Language Question Processing: Student or faculty prompts (typed or voice-transcribed) are normalized and filtered strictly within institutionId.',
    'Stage 3 — Grounded Policy Retrieval & Abstention Check: Domain-weighted TF-IDF retrieval + overlap verification identifies authoritative clauses or triggers strict abstention when unsupported.',
    'Stage 4 — Cited Response Generation, Audit Logging & Human Escalation: Gemini (with deterministic extractive fallback) produces plain-English answers with verbatim citations, logs every query cleanly, and routes Not Found / discretionary cases to the Faculty Queue.',
  ];
  for (const stage of workflowStages) {
    addBodyParagraph(`• ${stage}`);
  }

  // 2. Prompt Engineering Evolution
  addSectionTitle('2. Prompt Engineering Evolution (3 Iterations)');
  for (const pv of promptVersions) {
    ensureSpace(58);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${pv.version} — ${pv.label} (${pv.stage})`, margin, y);
    y += 14;
    addBodyParagraph(pv.summary, 9);
    addBodyParagraph(`Prompt Specification: ${pv.promptText}`, 8.5);
  }

  // 3. 5-Scenario Verification Suite
  addSectionTitle('3. Automated 5-Scenario Policy Verification Suite');
  for (const sc of scenarios) {
    ensureSpace(80);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(
      `Scenario ${sc.scenarioNumber} (${sc.topic}) · Status: ${sc.verificationStatus} [${sc.status}]`,
      margin,
      y
    );
    y += 14;
    addBodyParagraph(`Student Question: ${sc.question}`, 9);
    addBodyParagraph(`AI Simplified Answer: ${sc.simplifiedExplanation}`, 9);
    addBodyParagraph(
      `Cited Section: ${sc.citedSection} | Excerpt: ${sc.originalExcerpt.slice(0, 260)}`,
      8.5
    );
  }

  // 4. Responsible AI & Governance Brief
  addSectionTitle('4. Governance & Responsible AI Brief');
  addBodyParagraph(
    '• Policy Accuracy & Grounding Guardrails: Zero fabricated exemptions. Every non-abstaining answer maps to verbatim institutional policy excerpts verified against retrieved chunks.'
  );
  addBodyParagraph(
    '• Institutional Confidentiality & Tenant Isolation: All retrieval, document libraries, compliance scores, and faculty queues are strictly partitioned by institutionId.'
  );
  addBodyParagraph(
    '• Importance of Authorised Human Confirmation: Exceptions, medical condonation, AI disclosure disputes, and missing-rule gaps automatically escalate to Faculty, Department Head, or Dean approval before binding action.'
  );

  // 5. Query & Response Audit Sample
  const dedupedLogs = deduplicateQueryLogs(logs).slice(0, 12);
  addSectionTitle(`5. Query & Response Audit Ledger (Latest ${dedupedLogs.length} Deduplicated Records)`);
  for (const log of dedupedLogs) {
    ensureSpace(50);
    const cited =
      log.citations.map((c) => `${c.documentTitle} (${c.sectionNumber}, p.${c.pageNumber})`).join('; ') ||
      'None — Abstention';
    const humanStatus = resolveHumanConfirmationStatus(log, tickets);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(15, 23, 42);
    const qLines = pdf.splitTextToSize(
      `[${log.timestamp.slice(0, 16)}] ${log.askedByName} (${log.askedByRole}): ${log.question}`,
      maxWidth
    ) as string[];
    pdf.text(qLines, margin, y);
    y += qLines.length * 12 + 2;
    addBodyParagraph(
      `Status: ${log.status} | Confirmation: ${humanStatus} | Cited: ${cited} | Summary: ${log.simplifiedExplanation.slice(0, 240)}`,
      8.5
    );
  }

  return Buffer.from(pdf.output('arraybuffer'));
}

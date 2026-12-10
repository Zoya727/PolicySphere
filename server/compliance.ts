import {
  POLICY_CATEGORIES,
  type CategoryCoverageItem,
  type ComplianceAnalysis,
  type ComplianceConflict,
  type ComplianceTask,
  type Institution,
  type PolicyCategory,
  type PolicyDocument,
  type PolicyDraft,
} from '../src/types/policy.ts';

export const MANDATORY_POLICY_CATEGORIES: PolicyCategory[] = [
  'Admissions',
  'Attendance',
  'Examinations',
  'Academic Integrity',
  'Student Conduct',
  'Grievance Redressal',
  'Anti-Ragging',
  'Faculty Management',
  'Data Privacy',
  'Cybersecurity',
];

function extractDocFullText(doc: PolicyDocument): string {
  return doc.pages
    .flatMap((p) => p.paragraphs.map((pr) => pr.text))
    .join(' ');
}

/**
 * Pure deterministic verification of institutional policy evidence, category coverage,
 * review deadlines, and cross-document rule/version drift conflicts.
 */
export function computeVerifiedPolicyEvidence(params: {
  documents: PolicyDocument[];
  drafts: PolicyDraft[];
  referenceDate?: Date;
}): ComplianceAnalysis['verifiedEvidence'] {
  const { documents, drafts, referenceDate = new Date('2026-12-08T00:00:00Z') } = params;

  const publishedDocs = documents.filter((d) => d.status === 'Official / Published');
  const activeDrafts = drafts.filter(
    (d) => d.status !== 'Approved / Official' && d.status !== 'Rejected'
  );
  const coveredSet = new Set<PolicyCategory>(publishedDocs.map((d) => d.category));
  const coveredCategories = POLICY_CATEGORIES.filter((c) => coveredSet.has(c));
  const missingMandatoryCategories = MANDATORY_POLICY_CATEGORIES.filter((c) => !coveredSet.has(c));

  const upcomingReviews = publishedDocs
    .map((doc) => {
      const due = new Date(`${doc.reviewDueDate}T00:00:00Z`);
      const diffDays = Math.ceil((due.getTime() - referenceDate.getTime()) / (1000 * 60 * 60 * 24));
      return {
        documentId: doc.id,
        title: doc.title,
        version: doc.version,
        reviewDueDate: doc.reviewDueDate,
        daysRemaining: Number.isFinite(diffDays) ? diffDays : 90,
      };
    })
    .filter((r) => r.daysRemaining <= 60)
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  const docsByCategory = new Map<PolicyCategory, PolicyDocument[]>();
  for (const doc of publishedDocs) {
    const arr = docsByCategory.get(doc.category) || [];
    arr.push(doc);
    docsByCategory.set(doc.category, arr);
  }

  const draftsByCategory = new Map<PolicyCategory, PolicyDraft[]>();
  for (const draft of activeDrafts) {
    const arr = draftsByCategory.get(draft.category) || [];
    arr.push(draft);
    draftsByCategory.set(draft.category, arr);
  }

  const coverageBreakdown: CategoryCoverageItem[] = MANDATORY_POLICY_CATEGORIES.map((category) => {
    const pub = docsByCategory.get(category)?.[0];
    if (pub) {
      const rev = upcomingReviews.find((r) => r.documentId === pub.id);
      return {
        category,
        state: rev ? 'Review Due' : 'Covered',
        documentTitle: pub.title,
        version: pub.version,
        reviewDueDate: pub.reviewDueDate,
        daysRemaining: rev?.daysRemaining,
      };
    }
    const dr = draftsByCategory.get(category)?.[0];
    if (dr) {
      return {
        category,
        state: 'Draft Only',
        documentTitle: dr.title,
        version: dr.currentVersion,
      };
    }
    return {
      category,
      state: 'Missing',
    };
  });

  const conflicts: ComplianceConflict[] = [];

  // 1. Multiple active official documents in same category
  for (const [cat, docs] of docsByCategory.entries()) {
    if (docs.length > 1) {
      conflicts.push({
        id: `conflict_dup_${cat.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        severity: 'High',
        title: `Duplicate Active Policies in ${cat}`,
        description: `Multiple official documents active under "${cat}": ${docs
          .map((d) => `${d.title} (${d.version})`)
          .join(', ')}. Archive superseded versions to prevent search ambiguity.`,
        categories: [cat],
      });
    }
  }

  // 2. Pending draft shadowing an active published policy
  for (const draft of activeDrafts) {
    const existingPublished = docsByCategory.get(draft.category);
    if (existingPublished && existingPublished.length > 0) {
      conflicts.push({
        id: `conflict_shadow_${draft.id}`,
        severity: 'Medium',
        title: `Unpublished Revision in ${draft.category}`,
        description: `Pending draft "${draft.title}" (${draft.currentVersion}) co-exists with published "${existingPublished[0].title}" (${existingPublished[0].version}).`,
        categories: [draft.category],
      });
    }
  }

  // 3. Overdue or imminent scheduled reviews
  for (const rev of upcomingReviews) {
    const matchedDoc = publishedDocs.find((d) => d.id === rev.documentId);
    if (rev.daysRemaining <= 0) {
      conflicts.push({
        id: `conflict_overdue_${rev.documentId}`,
        severity: 'High',
        title: `Overdue Policy Review: ${rev.title}`,
        description: `${rev.title} (${rev.version}) passed its scheduled review date (${rev.reviewDueDate}). Re-validate or publish updated clauses.`,
        categories: matchedDoc ? [matchedDoc.category] : [],
      });
    } else if (rev.daysRemaining <= 30) {
      conflicts.push({
        id: `conflict_imminent_${rev.documentId}`,
        severity: 'Medium',
        title: `Imminent Review Deadline (${rev.daysRemaining}d left): ${rev.title}`,
        description: `${rev.title} (${rev.version}) is scheduled for periodic compliance review on ${rev.reviewDueDate}.`,
        categories: matchedDoc ? [matchedDoc.category] : [],
      });
    }
  }

  // 4. Cross-document rule & percentage drift detection
  const attendanceDocs = docsByCategory.get('Attendance') || [];
  const examDocs = docsByCategory.get('Examinations') || [];
  if (attendanceDocs.length > 0 && examDocs.length > 0) {
    const attText = attendanceDocs.map(extractDocFullText).join(' ');
    const exText = examDocs.map(extractDocFullText).join(' ');

    const attPctMatch = attText.match(/minimum\s+of\s+(\d{2})%/i) || attText.match(/(\d{2})%\s+aggregate\s+attendance/i);
    const exPctMatch = exText.match(/(\d{2})%\s+attendance/i) || exText.match(/attendance[^\d]{0,20}(\d{2})%/i);

    if (attPctMatch && exPctMatch && attPctMatch[1] !== exPctMatch[1]) {
      conflicts.push({
        id: 'conflict_pct_att_exam',
        severity: 'High',
        title: `Attendance Threshold Mismatch (${attPctMatch[1]}% vs ${exPctMatch[1]}%)`,
        description: `${attendanceDocs[0].title} specifies ${attPctMatch[1]}% attendance while ${examDocs[0].title} references ${exPctMatch[1]}%. Reconcile thresholds immediately.`,
        categories: ['Attendance', 'Examinations'],
      });
    } else if (attText.includes('75%') && !exText.includes('75%') && !exText.toLowerCase().includes('attendance policy')) {
      conflicts.push({
        id: 'conflict_xref_att_exam',
        severity: 'Medium',
        title: 'Missing Attendance Cross-Reference in Examinations',
        description: `${examDocs[0].title} does not explicitly cross-reference the 75% Attendance Policy eligibility rule in ${attendanceDocs[0].title}.`,
        categories: ['Attendance', 'Examinations'],
      });
    }
  }

  // 5. Turnitin / Integrity vs Project Submissions drift check
  const integrityDocs = docsByCategory.get('Academic Integrity') || [];
  const projectDocs = docsByCategory.get('Project Submissions') || [];
  if (integrityDocs.length > 0 && projectDocs.length > 0) {
    const intText = integrityDocs.map(extractDocFullText).join(' ');
    const projText = projectDocs.map(extractDocFullText).join(' ');
    const intSim = intText.match(/(\d{1,2})%\s*(?:similarity|turnitin|plagiarism)/i);
    const projSim = projText.match(/(\d{1,2})%\s*(?:similarity|turnitin|plagiarism)/i);
    if (intSim && projSim && intSim[1] !== projSim[1]) {
      conflicts.push({
        id: 'conflict_sim_int_proj',
        severity: 'High',
        title: `Similarity Limit Conflict (${intSim[1]}% vs ${projSim[1]}%)`,
        description: `${integrityDocs[0].title} allows ${intSim[1]}% similarity while ${projectDocs[0].title} states ${projSim[1]}%. Align project grading rubrics.`,
        categories: ['Academic Integrity', 'Project Submissions'],
      });
    }
  }

  return {
    publishedCount: publishedDocs.length,
    draftCount: activeDrafts.length,
    coveredCategories,
    missingMandatoryCategories,
    upcomingReviews,
    versionInconsistencies: conflicts.map((c) => c.description),
    coverageBreakdown,
    conflicts,
  };
}

export function calculateComplianceReadinessScore(
  evidence: ComplianceAnalysis['verifiedEvidence'],
  institution: Institution
): number {
  const mandatoryTotal = MANDATORY_POLICY_CATEGORIES.length;
  const coveredMandatory = MANDATORY_POLICY_CATEGORIES.filter((c) =>
    evidence.coveredCategories.includes(c)
  ).length;
  const baseRatio = coveredMandatory / mandatoryTotal;
  const draftBonus = Math.min(0.1, evidence.draftCount * 0.04);
  const overduePenalty = evidence.upcomingReviews.filter((r) => r.daysRemaining < 0).length * 0.05;
  const inconsistencyPenalty = Math.min(0.12, evidence.versionInconsistencies.length * 0.04);
  const setupPenalty = institution.setupMode && evidence.publishedCount === 0 ? 0.05 : 0;

  const raw = Math.round(
    Math.max(0, Math.min(1, baseRatio + draftBonus - overduePenalty - inconsistencyPenalty - setupPenalty)) * 100
  );
  return raw;
}

function pickDepartmentForCategory(category: PolicyCategory, departments: string[]): string {
  const hints: Record<PolicyCategory, string[]> = {
    Admissions: ['admission', 'registrar', 'academic'],
    Attendance: ['academic', 'student', 'dean'],
    Examinations: ['exam', 'controller', 'academic'],
    'Academic Integrity': ['academic', 'research'],
    'Student Conduct': ['welfare', 'student', 'disciplinary'],
    'Project Submissions': ['academic', 'engineering'],
    'Grievance Redressal': ['welfare', 'grievance'],
    'Anti-Ragging': ['welfare', 'student'],
    'Faculty Management': ['faculty', 'hr', 'academic'],
    Research: ['research', 'academic'],
    'Data Privacy': ['it', 'compliance', 'legal'],
    Cybersecurity: ['it', 'cyber', 'compliance'],
  };
  for (const h of hints[category] || []) {
    const match = departments.find((d) => d.toLowerCase().includes(h));
    if (match) return match;
  }
  return departments[0] || 'Academic Affairs';
}

export function buildAutomaticComplianceTasks(params: {
  institution: Institution;
  evidence: ComplianceAnalysis['verifiedEvidence'];
  existingTitles: Set<string>;
  referenceDate?: Date;
}): ComplianceTask[] {
  const { institution, evidence, existingTitles, referenceDate = new Date('2026-12-08T00:00:00Z') } = params;
  const tasks: ComplianceTask[] = [];

  const nowIso = referenceDate.toISOString();
  const addDaysIso = (days: number) =>
    new Date(referenceDate.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // 1. Missing mandatory policies (top 3 gaps)
  for (const [idx, cat] of evidence.missingMandatoryCategories.slice(0, 3).entries()) {
    const title = `Establish & publish mandatory ${cat} Policy`;
    if (existingTitles.has(title.toLowerCase())) continue;
    tasks.push({
      id: `task_auto_${institution.shortCode.toLowerCase()}_miss_${cat.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      institutionId: institution.id,
      title,
      category: cat,
      assignedDepartment: pickDepartmentForCategory(cat, institution.departments),
      dueDate: addDaysIso(21 + idx * 14),
      priority: 'High',
      status: 'Open',
      sourceType: 'Verified Policy Evidence',
      evidenceNote: `Auto-computed gap: No Official / Published document found in "${cat}" for ${institution.name}.`,
      reminderTriggered: false,
      createdAt: nowIso,
    });
  }

  // 2. Upcoming / overdue review deadlines
  for (const rev of evidence.upcomingReviews.slice(0, 2)) {
    const title = `Complete scheduled policy review: ${rev.title} (${rev.version})`;
    if (existingTitles.has(title.toLowerCase())) continue;
    tasks.push({
      id: `task_auto_${institution.shortCode.toLowerCase()}_rev_${rev.documentId}`,
      institutionId: institution.id,
      title,
      category: 'Academic Integrity',
      assignedDepartment: institution.departments[0] || 'Academic Affairs',
      dueDate: rev.reviewDueDate,
      priority: rev.daysRemaining <= 15 ? 'High' : 'Medium',
      status: 'Open',
      sourceType: 'Verified Policy Evidence',
      evidenceNote: `Auto-detected review deadline on ${rev.reviewDueDate} (${rev.daysRemaining} day(s) remaining).`,
      reminderTriggered: rev.daysRemaining <= 15,
      createdAt: nowIso,
    });
  }

  // 3. High-severity drift / cross-policy conflicts
  for (const conflict of (evidence.conflicts || []).filter((c) => c.severity === 'High').slice(0, 2)) {
    const title = `Resolve policy drift: ${conflict.title}`;
    if (existingTitles.has(title.toLowerCase())) continue;
    const primaryCat = conflict.categories[0] || 'Academic Integrity';
    tasks.push({
      id: `task_auto_${institution.shortCode.toLowerCase()}_${conflict.id}`,
      institutionId: institution.id,
      title,
      category: primaryCat,
      assignedDepartment: pickDepartmentForCategory(primaryCat, institution.departments),
      dueDate: addDaysIso(14),
      priority: 'High',
      status: 'Open',
      sourceType: 'Verified Policy Evidence',
      evidenceNote: conflict.description,
      reminderTriggered: true,
      createdAt: nowIso,
    });
  }

  return tasks;
}

/**
 * Automatically reconciles compliance tasks when documents or drafts change:
 * - Marks "Establish & publish mandatory <Category>" tasks Completed once covered by an Official policy
 * - Adds newly detected missing-category, review-deadline, and High-conflict tasks
 */
export function reconcileInstitutionComplianceTasks(params: {
  institution: Institution;
  documents: PolicyDocument[];
  drafts: PolicyDraft[];
  allTasks: ComplianceTask[];
  referenceDate?: Date;
}): {
  readinessScore: number;
  verifiedEvidence: ComplianceAnalysis['verifiedEvidence'];
  tasks: ComplianceTask[];
  autoCompletedCount: number;
  autoCreatedCount: number;
} {
  const { institution, documents, drafts, allTasks, referenceDate = new Date('2026-12-08T00:00:00Z') } = params;
  const verifiedEvidence = computeVerifiedPolicyEvidence({ documents, drafts, referenceDate });
  const readinessScore = calculateComplianceReadinessScore(verifiedEvidence, institution);

  const coveredSet = new Set(verifiedEvidence.coveredCategories);
  let autoCompletedCount = 0;

  for (const task of allTasks) {
    if (task.institutionId !== institution.id) continue;
    if (
      task.status !== 'Completed' &&
      task.title.startsWith('Establish & publish mandatory ') &&
      coveredSet.has(task.category)
    ) {
      task.status = 'Completed';
      task.evidenceNote = `Auto-resolved: Verified "${task.category}" policy published in ${institution.shortCode}.`;
      autoCompletedCount += 1;
    }
  }

  const instTasks = allTasks.filter((t) => t.institutionId === institution.id);
  const existingTitles = new Set(instTasks.map((t) => t.title.toLowerCase()));
  const created = buildAutomaticComplianceTasks({
    institution,
    evidence: verifiedEvidence,
    existingTitles,
    referenceDate,
  });

  if (created.length > 0) {
    allTasks.push(...created);
  }

  const updatedInstTasks = allTasks
    .filter((t) => t.institutionId === institution.id)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    readinessScore,
    verifiedEvidence,
    tasks: updatedInstTasks,
    autoCompletedCount,
    autoCreatedCount: created.length,
  };
}

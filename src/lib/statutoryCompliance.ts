import type {
  ComplianceAnalysis,
  Institution,
  PolicyCategory,
  PolicyDocument,
  PolicyDraft,
} from '../types/policy';

export type StatutoryStatus = 'Verified Policy' | 'Needs Review' | 'Missing';

export interface StatutoryMatchedClause {
  documentId: string;
  documentTitle: string;
  version: string;
  sectionNumber: string;
  sectionTitle: string;
  pageNumber: number;
  quote: string;
}

export interface StatutoryActDefinition {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  summary: string;
  responsibleCommittee: string;
  mappedCategories: PolicyCategory[];
  generatorCategory: PolicyCategory;
  keywords: string[];
  obligations: string[];
  fallbackAiSuggestions: Array<{
    title: string;
    rationale: string;
    priority: 'High' | 'Medium' | 'Low';
  }>;
}

export interface StatutoryActEvaluation extends StatutoryActDefinition {
  status: StatutoryStatus;
  statusReason: string;
  linkedDocuments: PolicyDocument[];
  linkedDrafts: PolicyDraft[];
  matchedClauses: StatutoryMatchedClause[];
  aiSuggestions: Array<{
    title: string;
    category: PolicyCategory;
    assignedDepartment: string;
    priority: 'High' | 'Medium' | 'Low';
    rationale: string;
    recommendedDueDate: string;
    fromLiveScan: boolean;
  }>;
}

export const UNIVERSITY_STATUTORY_ACTS: StatutoryActDefinition[] = [
  {
    id: 'act_dpdp_2023',
    code: '01 · STATUTORY ACT',
    title: 'DPDP Act, 2023 & DPDP Rules',
    shortTitle: 'DPDP Act, 2023',
    summary:
      'Student, parent, and staff digital personal data protection, privacy notices, purpose limitation, security safeguards, breach workflows, and under-18 verifiable consent.',
    responsibleCommittee: 'Data Protection Officer & IT Compliance Cell',
    mappedCategories: ['Data Privacy'],
    generatorCategory: 'Data Privacy',
    keywords: [
      'dpdp',
      'personal data',
      'privacy notice',
      'data protection',
      'breach',
      'under-18',
      'verifiable consent',
      'purpose limitation',
      'data fiduciary',
    ],
    obligations: [
      'Publish itemized privacy notices prior to collecting student, parent, and staff digital personal data.',
      'Enforce verifiable parental consent and non-tracking safeguards for students under 18 years of age.',
      'Maintain purpose limitation, retention schedules, encryption safeguards, and breach notification SOPs.',
      'Provide accessible grievance redressal and Data Principal rights (correction, erasure, consent withdrawal).',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Publish DPDP Act 2023 Institutional Privacy Notice & Consent SOP',
        rationale:
          'Ensure LMS, ERP, and admissions portals include itemized notices and verifiable guardian consent workflows for minors.',
        priority: 'High',
      },
      {
        title: 'Establish Personal Data Breach Response & Retention Matrix',
        rationale:
          'Define 72-hour breach escalation protocols to the Data Protection Board and affected students/faculty.',
        priority: 'High',
      },
    ],
  },
  {
    id: 'act_rti_2005',
    code: '02 · STATUTORY ACT',
    title: 'RTI Act, 2005',
    shortTitle: 'RTI Act, 2005',
    summary:
      'Proactive public disclosures, designated Public Information Officer (PIO) / First Appellate Authority roles, and statutory response timelines where applicable.',
    responsibleCommittee: 'Public Information Officer (PIO) & Registrar Office',
    mappedCategories: ['Admissions', 'Grievance Redressal'],
    generatorCategory: 'Grievance Redressal',
    keywords: [
      'rti',
      'right to information',
      'public information officer',
      'pio',
      'first appellate',
      'suo motu',
      'proactive disclosure',
      'section 4',
    ],
    obligations: [
      'Publish Section 4(1)(b) proactive public disclosures covering fees, faculty roster, governance, and ordinances.',
      'Designate an official Public Information Officer (PIO) and First Appellate Authority with published contact details.',
      'Track 30-day statutory response SLAs (48 hours where life or liberty is concerned) and maintain an RTI register.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Publish Mandatory Section 4(1)(b) Proactive Disclosure Charter & PIO Roster',
        rationale:
          'Document designated PIO, Assistant PIO, and First Appellate Authority contacts alongside annual transparency disclosures.',
        priority: 'Medium',
      },
    ],
  },
  {
    id: 'act_ugc_nep_2020',
    code: '03 · REGULATORY FRAMEWORK',
    title: 'UGC Regulations & NEP 2020',
    shortTitle: 'UGC & NEP 2020',
    summary:
      'Degree recognition, academic regulations, credit/curriculum structures, student grievance redressal (SGRC/Ombudsperson), and institutional governance.',
    responsibleCommittee: 'Academic Council & Student Grievance Redressal Committee (SGRC)',
    mappedCategories: ['Academic Integrity', 'Attendance', 'Examinations', 'Grievance Redressal'],
    generatorCategory: 'Grievance Redressal',
    keywords: [
      'ugc',
      'nep',
      'sgrc',
      'ombudsperson',
      'attendance',
      '75%',
      'examination',
      'credit',
      'academic integrity',
      'plagiarism',
      'grievance',
    ],
    obligations: [
      'Align degree nomenclature, Academic Bank of Credits (ABC), and multi-entry/exit structures with UGC & NEP 2020.',
      'Enforce transparent attendance, examination evaluation, and academic integrity / plagiarism thresholds.',
      'Constitute a Student Grievance Redressal Committee (SGRC) and appoint an independent Ombudsperson.',
      'Maintain statutory fee refund and public self-disclosure compliance on the institutional portal.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Constitute SGRC Charter & Ombudsperson Grievance Timeline',
        rationale:
          'Close the Grievance Redressal policy gap under UGC (Redressal of Grievances of Students) Regulations.',
        priority: 'High',
      },
      {
        title: 'Cross-Reference 75% Attendance Rule Across Exam Regulations',
        rationale:
          'Synchronize attendance condonation rules and examination review schedules before upcoming review dates.',
        priority: 'Medium',
      },
    ],
  },
  {
    id: 'act_aicte_norms',
    code: '04 · TECHNICAL REGULATOR',
    title: 'AICTE Norms',
    shortTitle: 'AICTE Norms',
    summary:
      'Technical/engineering program approvals, intake compliance, faculty/infrastructure standards, curriculum norms, and mandatory disclosures.',
    responsibleCommittee: 'Dean of Engineering & Statutory Approvals Cell',
    mappedCategories: ['Admissions', 'Faculty Management', 'Project Submissions'],
    generatorCategory: 'Faculty Management',
    keywords: [
      'aicte',
      'b.tech',
      'm.tech',
      'intake',
      'faculty',
      'capstone',
      'laboratory',
      'mandatory disclosure',
      'approval process',
    ],
    obligations: [
      'Maintain sanctioned intake limits, faculty-student ratios, and cadre qualification compliance per Approval Process Handbook.',
      'Verify laboratory infrastructure, barrier-free campus amenities, and capstone/internship credit norms.',
      'Publish annual AICTE Mandatory Disclosure dossier covering admissions, placements, and fee structure.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Publish AICTE Faculty Cadre & Admissions Mandatory Disclosure Policy',
        rationale:
          'Establish formal Admissions and Faculty Management policies aligned with AICTE Approval Process Handbook ratios.',
        priority: 'High',
      },
    ],
  },
  {
    id: 'act_naac_nba',
    code: '05 · ACCREDITATION',
    title: 'NAAC & NBA Accreditation Frameworks',
    shortTitle: 'NAAC & NBA',
    summary:
      'Institutional quality assurance (IQAC/NAAC) and program-level Outcome-Based Education (NBA) evidence, attainment metrics, and continuous improvement records.',
    responsibleCommittee: 'Internal Quality Assurance Cell (IQAC)',
    mappedCategories: ['Examinations', 'Research', 'Project Submissions'],
    generatorCategory: 'Research',
    keywords: [
      'naac',
      'nba',
      'iqac',
      'attainment',
      'outcome',
      'continuous internal evaluation',
      'cie',
      'capstone',
      'research',
      'quality',
    ],
    obligations: [
      'Operate a functional Internal Quality Assurance Cell (IQAC) conducting annual academic and administrative audits.',
      'Track Course Outcome (CO) and Program Outcome (PO) attainment across CIE, ESE, and capstone evaluations.',
      'Maintain documented Research & Innovation ethics, publication incentives, and patent support policies.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Formalize IQAC Research & Outcome-Based Attainment Policy',
        rationale:
          'Codify CO-PO attainment calculation and annual research audit records required for NAAC Criterion 2/3 and NBA SAR.',
        priority: 'Medium',
      },
    ],
  },
  {
    id: 'act_posh_2013',
    code: '06 · STATUTORY ACT',
    title: 'POSH Act, 2013',
    shortTitle: 'POSH Act, 2013',
    summary:
      'Internal Committee (IC) constitution, mandatory disclosures, awareness/training, and statutory inquiry timelines.',
    responsibleCommittee: 'Internal Committee (IC) & Human Resources',
    mappedCategories: ['Student Conduct', 'Faculty Management', 'Grievance Redressal'],
    generatorCategory: 'Student Conduct',
    keywords: [
      'posh',
      'sexual harassment',
      'internal committee',
      'presiding officer',
      '90 days',
      'annual report',
      'workplace',
    ],
    obligations: [
      'Constitute an Internal Committee (IC) chaired by a senior woman faculty member with an external NGO/legal member.',
      'Display IC composition, penal consequences, and confidential reporting channels prominently across campus and LMS.',
      'Complete inquiries within the statutory 90-day timeline and file annual District Officer compliance returns.',
      'Conduct mandatory sensitization workshops for students, faculty, and administrative staff every academic year.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Adopt Zero-Tolerance POSH Policy & Internal Committee SOP',
        rationale:
          'Document IC constitution, 90-day inquiry procedure, interim relief rules, and annual training calendar.',
        priority: 'High',
      },
    ],
  },
  {
    id: 'act_anti_ragging',
    code: '07 · STATUTORY REGULATION',
    title: 'UGC / AICTE Anti-Ragging Regulations',
    shortTitle: 'Anti-Ragging Norms',
    summary:
      'Anti-Ragging Committee and Squad, annual student/parent undertakings, helpline visibility, campus/hostel safeguards, and strict action timelines.',
    responsibleCommittee: 'Anti-Ragging Committee, Squad & Hostel Administration',
    mappedCategories: ['Anti-Ragging', 'Student Conduct'],
    generatorCategory: 'Anti-Ragging',
    keywords: [
      'anti-ragging',
      'ragging',
      'squad',
      'undertaking',
      'helpline',
      'hostel',
      'curbing the menace',
      '24 hours',
    ],
    obligations: [
      'Constitute the Anti-Ragging Committee, surprise-inspection Squads, and Hostel Monitoring Cells.',
      'Collect mandatory online anti-ragging undertakings from every student and parent/guardian each academic year.',
      'Display 24x7 National Anti-Ragging Helpline (1800-180-5522) and local warden contacts across hostels and classrooms.',
      'Enforce immediate FIR filing within 24 hours of prima facie verification and strict expulsion/suspension sanctions.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Publish UGC Curbing Ragging Charter & Hostel Undertaking SOP',
        rationale:
          'Establish dedicated Anti-Ragging policy with Squad duty rosters, annual online undertaking checks, and 24-hour escalation rules.',
        priority: 'High',
      },
    ],
  },
  {
    id: 'act_rpwd_2016',
    code: '08 · STATUTORY ACT',
    title: 'RPwD Act, 2016 & Equal Opportunity Norms',
    shortTitle: 'RPwD Act, 2016',
    summary:
      'Non-discrimination, physical/digital accessibility, and formal equal opportunity/grievance redressal.',
    responsibleCommittee: 'Equal Opportunity Cell (EOC) & Campus Accessibility Officer',
    mappedCategories: ['Admissions', 'Student Conduct', 'Grievance Redressal'],
    generatorCategory: 'Student Conduct',
    keywords: [
      'rpwd',
      'disability',
      'persons with disabilities',
      'accessibility',
      'equal opportunity',
      'scribe',
      'compensatory time',
      'non-discrimination',
    ],
    obligations: [
      'Ensure 5% reservation compliance in admissions and barrier-free physical campus access (ramps, tactile paths, lifts).',
      'Provide WCAG 2.1 AA digital accessibility across university website, LMS, and examination portals.',
      'Guarantee exam accommodations (scribes, assistive software, 20 min/hour compensatory time) and Equal Opportunity Cell redressal.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Create Equal Opportunity & RPwD Reasonable Accommodation Policy',
        rationale:
          'Define physical/digital accessibility standards, exam scribe procedures, and EOC grievance escalation.',
        priority: 'Medium',
      },
    ],
  },
  {
    id: 'act_it_certin_safety',
    code: '09 · CYBER & SAFETY LAWS',
    title: 'IT Act, 2000, CERT-In & Campus Safety Laws',
    shortTitle: 'IT Act & Campus Safety',
    summary:
      'Cybersecurity controls, cyber incident reporting, fire/building safety certificates, lab/hazardous/e-waste safety SOPs, and statutory employment/audit obligations.',
    responsibleCommittee: 'CISO / IT Security & Campus Safety Directorate',
    mappedCategories: ['Cybersecurity', 'Data Privacy'],
    generatorCategory: 'Cybersecurity',
    keywords: [
      'it act',
      'cert-in',
      'cybersecurity',
      'cyber incident',
      '6 hours',
      'fire safety',
      'building safety',
      'hazardous',
      'e-waste',
      'laboratory safety',
    ],
    obligations: [
      'Maintain CERT-In 2022 6-hour cyber incident reporting readiness, 180-day ICT log retention, and NTP time synchronization.',
      'Hold valid Fire NOC, Structural Building Stability Certificates, and periodic emergency evacuation drill logs.',
      'Enforce laboratory chemical/biosafety, electrical audit, and authorized e-waste disposal SOPs.',
      'Ensure statutory employment, EPF/ESIC/gratuity, and annual statutory audit compliance.',
    ],
    fallbackAiSuggestions: [
      {
        title: 'Publish Cybersecurity Incident (CERT-In 6h) & Campus Lab/Fire Safety Policy',
        rationale:
          'Codify ICT log retention, network access controls, Fire NOC renewal tracking, and lab/e-waste disposal SOPs.',
        priority: 'High',
      },
    ],
  },
];

function extractMatchingClauses(
  doc: PolicyDocument,
  keywords: string[],
  directCategoryMatch: boolean
): StatutoryMatchedClause[] {
  const matches: StatutoryMatchedClause[] = [];
  const lowerKeywords = keywords.map((k) => k.toLowerCase());

  for (const page of doc.pages) {
    for (const para of page.paragraphs) {
      const lowerText = `${para.sectionTitle} ${para.text}`.toLowerCase();
      const hit = lowerKeywords.some((kw) => lowerText.includes(kw));
      if (hit) {
        matches.push({
          documentId: doc.id,
          documentTitle: doc.title,
          version: doc.version,
          sectionNumber: para.sectionNumber,
          sectionTitle: para.sectionTitle,
          pageNumber: page.pageNumber,
          quote: para.text,
        });
      }
    }
  }

  // If the document is directly in a mapped category (e.g. Data Privacy or Anti-Ragging)
  // and no exact keyword hit occurred, surface its lead section verbatim as verified policy evidence.
  if (matches.length === 0 && directCategoryMatch && doc.pages[0]?.paragraphs[0]) {
    const first = doc.pages[0].paragraphs[0];
    matches.push({
      documentId: doc.id,
      documentTitle: doc.title,
      version: doc.version,
      sectionNumber: first.sectionNumber,
      sectionTitle: first.sectionTitle,
      pageNumber: doc.pages[0].pageNumber,
      quote: first.text,
    });
  }

  return matches;
}

export function evaluateUniversityStatutoryActs(params: {
  institution: Institution;
  documents: PolicyDocument[];
  drafts: PolicyDraft[];
  verifiedEvidence: ComplianceAnalysis['verifiedEvidence'] | null;
  aiAnalysis: ComplianceAnalysis | null;
}): StatutoryActEvaluation[] {
  const { institution, documents, drafts, verifiedEvidence, aiAnalysis } = params;

  const publishedDocs = documents.filter((d) => d.status === 'Official / Published');
  const activeDrafts = drafts.filter(
    (d) => d.status !== 'Approved / Official' && d.status !== 'Rejected'
  );
  const reviewDueSet = new Set(
    (verifiedEvidence?.upcomingReviews || []).map((r) => r.documentId)
  );
  const conflictCats = new Set(
    (verifiedEvidence?.conflicts || []).flatMap((c) => c.categories)
  );

  return UNIVERSITY_STATUTORY_ACTS.map((act) => {
    const lowerKeywords = act.keywords.map((k) => k.toLowerCase());

    const linkedDocuments = documents.filter((doc) => {
      if (act.mappedCategories.includes(doc.category)) return true;
      const fullText =
        doc.title.toLowerCase() +
        ' ' +
        doc.pages
          .flatMap((p) => p.paragraphs.map((pr) => pr.text))
          .join(' ')
          .toLowerCase();
      return lowerKeywords.some((kw) => fullText.includes(kw));
    });

    const linkedDrafts = activeDrafts.filter((draft) => {
      if (act.mappedCategories.includes(draft.category)) return true;
      const draftText =
        draft.title.toLowerCase() +
        ' ' +
        draft.sections.map((s) => `${s.heading} ${s.body}`).join(' ').toLowerCase();
      return lowerKeywords.some((kw) => draftText.includes(kw));
    });

    const publishedLinked = linkedDocuments.filter((d) => d.status === 'Official / Published');

    const matchedClauses: StatutoryMatchedClause[] = [];
    for (const doc of publishedLinked) {
      const isDirectPrimary = doc.category === act.generatorCategory || act.mappedCategories.includes(doc.category);
      const clauses = extractMatchingClauses(doc, act.keywords, isDirectPrimary);
      matchedClauses.push(...clauses);
    }

    // Check if the primary statutory category itself is published vs missing
    const primaryCatPublished = publishedDocs.some((d) => d.category === act.generatorCategory);
    const hasSpecificStatutoryKeyword = publishedLinked.some((doc) => {
      const text = `${doc.title} ${doc.pages.flatMap((p) => p.paragraphs.map((pr) => pr.text)).join(' ')}`.toLowerCase();
      // First 2 keywords are the Act's distinctive identifiers (e.g. dpdp, rti, posh, anti-ragging, rpwd, cert-in)
      return act.keywords.slice(0, 3).some((kw) => text.includes(kw.toLowerCase()));
    });

    const hasReviewFlag = publishedLinked.some(
      (d) => reviewDueSet.has(d.id) || conflictCats.has(d.category)
    );
    const hasUnderReviewDoc = linkedDocuments.some((d) => d.status === 'Under Review');

    let status: StatutoryStatus = 'Missing';
    let statusReason = `No published institutional policy or active draft addresses ${act.shortTitle} in ${institution.shortCode}.`;

    if (publishedLinked.length === 0 && linkedDrafts.length === 0 && !hasUnderReviewDoc) {
      status = 'Missing';
    } else if (
      (primaryCatPublished || hasSpecificStatutoryKeyword) &&
      matchedClauses.length > 0 &&
      !hasReviewFlag &&
      linkedDrafts.length === 0
    ) {
      status = 'Verified Policy';
      statusReason = `Verified in ${publishedLinked.length} published policy document(s) with ${matchedClauses.length} grounded clause match(es).`;
    } else {
      status = 'Needs Review';
      if (publishedLinked.length === 0 && linkedDrafts.length > 0) {
        statusReason = `${linkedDrafts.length} AI/pending draft(s) exist for ${act.shortTitle}, awaiting human approval and official publication.`;
      } else if (hasReviewFlag) {
        statusReason = `Linked policy documents exist, but scheduled review deadlines or cross-policy drift require verification.`;
      } else if (!primaryCatPublished && !hasSpecificStatutoryKeyword) {
        statusReason = `Related academic policies (${publishedLinked.map((d) => d.category).join(', ')}) exist, but dedicated ${act.shortTitle} clauses require formal policy coverage.`;
      } else {
        statusReason = `Partial statutory coverage detected across ${linkedDocuments.length} document(s); human review recommended.`;
      }
    }

    // Keep AI Suggestions strictly separate from Verified Evidence
    const matchingLiveAi = (aiAnalysis?.aiRecommendations || [])
      .filter(
        (rec) =>
          act.mappedCategories.includes(rec.category) ||
          rec.category === act.generatorCategory ||
          act.keywords.some((kw) => `${rec.title} ${rec.rationale}`.toLowerCase().includes(kw))
      )
      .map((rec) => ({
        ...rec,
        fromLiveScan: true,
      }));

    const fallbackAi = act.fallbackAiSuggestions.map((s) => ({
      title: s.title,
      category: act.generatorCategory,
      assignedDepartment: institution.departments[0] || act.responsibleCommittee,
      priority: s.priority,
      rationale: s.rationale,
      recommendedDueDate: '2027-01-31',
      fromLiveScan: false,
    }));

    return {
      ...act,
      status,
      statusReason,
      linkedDocuments,
      linkedDrafts,
      matchedClauses: matchedClauses.slice(0, 6),
      aiSuggestions: matchingLiveAi.length > 0 ? matchingLiveAi : fallbackAi,
    };
  });
}

import type {
  ActionUrgency,
  AiActionSuggestion,
  AnswerStatus,
  Citation,
  ClauseDossierBreakdown,
  Institution,
  LegalityVerdict,
  PolicyChunk,
} from '../src/types/policy.ts';
import { verifyQuoteExistsInChunk } from './retrieval.ts';

export interface RawGeminiDossierInput {
  problemClause?: {
    chunkId?: string;
    quote?: string;
    summary?: string;
  };
  relatedClause?: {
    chunkId?: string;
    quote?: string;
    summary?: string;
  };
  solutionPathway?: {
    title?: string;
    mechanismSummary?: string;
    supportingChunkId?: string;
  };
  legalityVerification?: {
    verdict?: string;
    rationale?: string;
    conditions?: string;
  };
  actionSuggestion?: {
    headline?: string;
    recommendedAction?: string;
    urgency?: string;
    nextSteps?: string[];
  };
}

const VALID_VERDICTS: LegalityVerdict[] = [
  'Legal & Permitted',
  'Conditional / Requires Approval',
  'Illegal / Policy Violation',
  'No Exemption Available',
];

const VALID_URGENCIES: ActionUrgency[] = [
  'Immediate Action',
  'Standard Procedure',
  'Approval Required',
  'Escalation Required',
];

export function normalizeLegalityVerdict(
  rawVerdict: string | undefined,
  fallbackStatus: AnswerStatus,
  disciplinaryOrException: boolean
): LegalityVerdict {
  if (rawVerdict && VALID_VERDICTS.includes(rawVerdict as LegalityVerdict)) {
    return rawVerdict as LegalityVerdict;
  }
  const lower = (rawVerdict || '').toLowerCase();
  if (lower.includes('illegal') || lower.includes('violation') || lower.includes('prohibit') || lower.includes('barred')) {
    return 'Illegal / Policy Violation';
  }
  if (lower.includes('conditional') || lower.includes('approval') || lower.includes('condonation')) {
    return 'Conditional / Requires Approval';
  }
  if (lower.includes('legal') || lower.includes('permit') || lower.includes('allowed')) {
    return disciplinaryOrException ? 'Conditional / Requires Approval' : 'Legal & Permitted';
  }
  if (fallbackStatus === 'Not Found') {
    return 'No Exemption Available';
  }
  return disciplinaryOrException || fallbackStatus === 'Needs Human Confirmation'
    ? 'Conditional / Requires Approval'
    : 'Legal & Permitted';
}

export function normalizeActionUrgency(
  rawUrgency: string | undefined,
  verdict: LegalityVerdict
): ActionUrgency {
  if (rawUrgency && VALID_URGENCIES.includes(rawUrgency as ActionUrgency)) {
    return rawUrgency as ActionUrgency;
  }
  const lower = (rawUrgency || '').toLowerCase();
  if (lower.includes('escalat')) return 'Escalation Required';
  if (lower.includes('approv') || lower.includes('condon')) return 'Approval Required';
  if (lower.includes('immediat') || lower.includes('urgent')) return 'Immediate Action';
  if (lower.includes('standard')) return 'Standard Procedure';
  if (verdict === 'No Exemption Available' || verdict === 'Illegal / Policy Violation') {
    return 'Escalation Required';
  }
  if (verdict === 'Conditional / Requires Approval') {
    return 'Approval Required';
  }
  return 'Standard Procedure';
}

export function buildActionSuggestion(params: {
  rawAction?: RawGeminiDossierInput['actionSuggestion'];
  verdict: LegalityVerdict;
  primaryCitation?: Citation;
  relatedCitation?: Citation;
  solutionTitle: string;
  solutionBody: string;
  institutionShortCode: string;
}): AiActionSuggestion {
  const {
    rawAction,
    verdict,
    primaryCitation,
    relatedCitation,
    solutionTitle,
    solutionBody,
    institutionShortCode,
  } = params;

  const urgency = normalizeActionUrgency(rawAction?.urgency, verdict);
  const cleanedSteps = (rawAction?.nextSteps || [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  const refCit = relatedCitation || primaryCitation;
  const fallbackHeadline =
    verdict === 'No Exemption Available'
      ? `Escalate to ${institutionShortCode} Faculty Queue`
      : verdict === 'Illegal / Policy Violation'
        ? 'Stop & Comply with Governing Rule'
        : verdict === 'Conditional / Requires Approval'
          ? `Request Written Approval${refCit ? ` Under ${refCit.sectionNumber}` : ''}`
          : solutionTitle;

  const fallbackAction =
    verdict === 'No Exemption Available'
      ? `Do not proceed on assumption—submit this case to the Faculty & Admin Queue for official clarification or draft a covering policy.`
      : solutionBody;

  const fallbackSteps =
    cleanedSteps.length > 0
      ? cleanedSteps
      : verdict === 'No Exemption Available'
        ? [
            'Open the Faculty Queue to request formal written interpretation.',
            `Check Governance Studio if ${institutionShortCode} needs a new policy draft.`,
          ]
        : [
            refCit
              ? `Open ${refCit.documentTitle} (${refCit.sectionNumber}, p.${refCit.pageNumber}) in the Policy Reader.`
              : 'Verify the exact section constraints before acting.',
            verdict === 'Conditional / Requires Approval'
              ? 'Attach supporting documentation and obtain authorised Dean/HOD approval first.'
              : 'Follow the cited procedure and keep written submission proof.',
          ];

  return {
    headline: rawAction?.headline?.trim() || fallbackHeadline,
    recommendedAction: rawAction?.recommendedAction?.trim() || fallbackAction,
    urgency,
    nextSteps: fallbackSteps,
  };
}

function resolveChunkCitation(
  chunkId: string | undefined,
  rawQuote: string | undefined,
  chunkMap: Map<string, PolicyChunk>,
  fallbackCitation?: Citation
): Citation | undefined {
  const chunk = chunkId ? chunkMap.get(chunkId) : undefined;
  if (!chunk) {
    return fallbackCitation;
  }
  const verifiedQuote =
    rawQuote && verifyQuoteExistsInChunk(rawQuote, chunk.content)
      ? rawQuote.trim()
      : chunk.content.trim();
  return {
    chunkId: chunk.id,
    documentId: chunk.documentId,
    documentTitle: chunk.documentTitle,
    sectionNumber: chunk.sectionNumber,
    sectionTitle: chunk.sectionTitle,
    pageNumber: chunk.pageNumber,
    paragraphIndex: chunk.paragraphIndex,
    lineStart: chunk.lineStart,
    lineEnd: chunk.lineEnd,
    quote: verifiedQuote,
  };
}

export function buildNotFoundDossier(
  institution: Institution,
  explanation: string
): ClauseDossierBreakdown {
  const solutionBody =
    explanation ||
    `Submit this scenario to the Faculty & Admin Queue or draft an official ${institution.shortCode} policy covering this gap.`;
  return {
    problemClause: {
      headline: 'No Governing Clause Found',
      body: `No published policy document inside ${institution.name} directly addresses this query.`,
    },
    relatedClause: {
      headline: 'No Cross-Policy Exception Found',
      body: 'No related waiver, condonation, or procedural clause exists across the active institutional corpus.',
    },
    solutionCard: {
      headline: 'Escalate to Faculty / Policy Studio',
      body: solutionBody,
    },
    legalityVerification: {
      headline: 'Unverified / No Institutional Rule',
      verdict: 'No Exemption Available',
      body: 'Because no published rule authorizes an action here, proceeding without written Faculty/Admin confirmation is unverified under institutional governance.',
      conditions: 'Requires formal Faculty/Admin clarification or Senate policy publication.',
    },
    actionSuggestion: {
      headline: `Escalate Query to ${institution.shortCode} Faculty Queue`,
      recommendedAction:
        'No governing clause exists yet—route this question to the Faculty & Admin Queue for official clarification before taking action.',
      urgency: 'Escalation Required',
      nextSteps: [
        'Open the Faculty Queue to monitor or follow up on the auto-flagged ticket.',
        'Upload or generate a covering institutional policy in Governance Studio if this rule is missing.',
      ],
    },
  };
}

export function buildDossierCards(params: {
  institution: Institution;
  retrievedChunks: PolicyChunk[];
  verifiedCitations: Citation[];
  rawDossier?: RawGeminiDossierInput;
  simplifiedExplanation: string;
  status: AnswerStatus;
  disciplinaryOrException: boolean;
}): ClauseDossierBreakdown {
  const {
    institution,
    retrievedChunks,
    verifiedCitations,
    rawDossier,
    simplifiedExplanation,
    status,
    disciplinaryOrException,
  } = params;

  if (status === 'Not Found' || (retrievedChunks.length === 0 && verifiedCitations.length === 0)) {
    return buildNotFoundDossier(institution, simplifiedExplanation);
  }

  const chunkMap = new Map(retrievedChunks.map((c) => [c.id, c]));

  const primaryCit = resolveChunkCitation(
    rawDossier?.problemClause?.chunkId,
    rawDossier?.problemClause?.quote,
    chunkMap,
    verifiedCitations[0]
  );

  // Pick a distinct chunk for Related Clause when possible
  let relatedCit = resolveChunkCitation(
    rawDossier?.relatedClause?.chunkId,
    rawDossier?.relatedClause?.quote,
    chunkMap,
    undefined
  );

  if (!relatedCit || (primaryCit && relatedCit.chunkId === primaryCit.chunkId)) {
    const secondCit = verifiedCitations.find((c) => c.chunkId !== primaryCit?.chunkId);
    const secondChunk = retrievedChunks.find((c) => c.id !== primaryCit?.chunkId);
    relatedCit =
      secondCit ||
      (secondChunk
        ? {
            chunkId: secondChunk.id,
            documentId: secondChunk.documentId,
            documentTitle: secondChunk.documentTitle,
            sectionNumber: secondChunk.sectionNumber,
            sectionTitle: secondChunk.sectionTitle,
            pageNumber: secondChunk.pageNumber,
            paragraphIndex: secondChunk.paragraphIndex,
            lineStart: secondChunk.lineStart,
            lineEnd: secondChunk.lineEnd,
            quote: secondChunk.content,
          }
        : undefined);
  }

  const solutionCit =
    resolveChunkCitation(
      rawDossier?.solutionPathway?.supportingChunkId,
      undefined,
      chunkMap,
      relatedCit || primaryCit
    ) || relatedCit || primaryCit;

  const verdict = normalizeLegalityVerdict(
    rawDossier?.legalityVerification?.verdict,
    status,
    disciplinaryOrException
  );

  const problemBody =
    primaryCit?.quote ||
    rawDossier?.problemClause?.summary?.trim() ||
    simplifiedExplanation;

  const relatedBody =
    relatedCit?.quote ||
    rawDossier?.relatedClause?.summary?.trim() ||
    'No separate cross-reference or exception clause applies in addition to the primary rule.';

  const solutionBody =
    rawDossier?.solutionPathway?.mechanismSummary?.trim() ||
    (relatedCit
      ? `Follow the procedure in ${relatedCit.documentTitle} (${relatedCit.sectionNumber}: ${relatedCit.sectionTitle}) alongside the primary rule.`
      : simplifiedExplanation);

  const legalityBody =
    rawDossier?.legalityVerification?.rationale?.trim() ||
    (verdict === 'Legal & Permitted'
      ? `Verified compliant against published ${institution.shortCode} regulations when followed verbatim.`
      : verdict === 'Conditional / Requires Approval'
        ? `Permitted only through the formal institutional exception/approval channel under ${relatedCit?.sectionNumber || primaryCit?.sectionNumber || 'campus rules'}. Bypassing approval is not permitted.`
        : `Strictly barred or sanctionable under institutional policy; no compliant self-exemption exists.`);

  const solutionTitle =
    rawDossier?.solutionPathway?.title?.trim() ||
    (relatedCit ? `Use ${relatedCit.sectionNumber} Remedy` : 'Compliant Resolution Path');

  const actionSuggestion = buildActionSuggestion({
    rawAction: rawDossier?.actionSuggestion,
    verdict,
    primaryCitation: primaryCit,
    relatedCitation: relatedCit,
    solutionTitle,
    solutionBody,
    institutionShortCode: institution.shortCode,
  });

  return {
    problemClause: {
      headline: primaryCit
        ? `${primaryCit.sectionNumber}: ${primaryCit.sectionTitle}`
        : 'Governing Problem Clause',
      body: problemBody,
      citation: primaryCit,
    },
    relatedClause: {
      headline: relatedCit
        ? `${relatedCit.sectionNumber}: ${relatedCit.sectionTitle}`
        : 'Related Cross-Policy Check',
      body: relatedBody,
      citation: relatedCit,
    },
    solutionCard: {
      headline: solutionTitle,
      body: solutionBody,
      citation: solutionCit,
    },
    legalityVerification: {
      headline: `Gemini Audit · ${verdict}`,
      body: legalityBody,
      verdict,
      conditions: rawDossier?.legalityVerification?.conditions?.trim() || undefined,
      citation: solutionCit || primaryCit,
    },
    actionSuggestion,
  };
}

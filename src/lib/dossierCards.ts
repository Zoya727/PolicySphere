import type {
  ActionUrgency,
  AiActionSuggestion,
  ClauseDossierBreakdown,
  Institution,
  LegalityVerdict,
  QueryLog,
} from '../types/policy';

function buildFallbackActionSuggestion(
  verdict: LegalityVerdict,
  solutionHeadline: string,
  solutionBody: string,
  shortCode: string,
  cit?: { documentTitle: string; sectionNumber: string; pageNumber: number }
): AiActionSuggestion {
  const urgency: ActionUrgency =
    verdict === 'No Exemption Available' || verdict === 'Illegal / Policy Violation'
      ? 'Escalation Required'
      : verdict === 'Conditional / Requires Approval'
        ? 'Approval Required'
        : 'Standard Procedure';

  return {
    headline:
      verdict === 'No Exemption Available'
        ? `Escalate to ${shortCode} Faculty Queue`
        : verdict === 'Conditional / Requires Approval'
          ? `Request Written Approval${cit ? ` (${cit.sectionNumber})` : ''}`
          : solutionHeadline,
    recommendedAction:
      verdict === 'No Exemption Available'
        ? 'No published institutional rule covers this request yet. Submit it to the Faculty Queue for written guidance before proceeding.'
        : solutionBody,
    urgency,
    nextSteps:
      verdict === 'No Exemption Available'
        ? [
            'Open the Faculty & Admin Queue to track the auto-flagged ticket.',
            'Wait for verified Faculty/Admin reply before acting.',
          ]
        : [
            cit
              ? `Inspect ${cit.documentTitle} · ${cit.sectionNumber} (p.${cit.pageNumber}) in Policy Reader.`
              : 'Review exact clause boundaries before submitting.',
            verdict === 'Conditional / Requires Approval'
              ? 'Submit supporting proof and secure formal approval first.'
              : 'Follow the cited procedure within the stated timeline.',
          ],
  };
}

export function resolveDossierCards(
  log: QueryLog,
  institution: Institution
): ClauseDossierBreakdown {
  if (log.dossierCards) {
    const existing = log.dossierCards;
    if (existing.actionSuggestion) {
      return existing;
    }
    const verdict = existing.legalityVerification.verdict || 'Conditional / Requires Approval';
    return {
      ...existing,
      actionSuggestion: buildFallbackActionSuggestion(
        verdict,
        existing.solutionCard.headline,
        existing.solutionCard.body,
        institution.shortCode,
        existing.solutionCard.citation || existing.problemClause.citation
      ),
    };
  }

  const primary = log.citations[0];
  const secondary = log.citations[1];

  if (log.status === 'Not Found' || !primary) {
    return {
      problemClause: {
        headline: 'No Governing Clause Found',
        body: `No published policy document inside ${institution.name} directly addresses this query.`,
      },
      relatedClause: {
        headline: 'No Cross-Policy Exception Found',
        body: 'No related waiver, condonation, or procedural clause exists across the active corpus.',
      },
      solutionCard: {
        headline: 'Escalate to Faculty / Policy Studio',
        body: log.simplifiedExplanation,
      },
      legalityVerification: {
        headline: 'Gemini Audit · No Exemption Available',
        verdict: 'No Exemption Available',
        body: 'No published rule authorizes an action here without written Faculty or Admin clarification.',
        conditions: 'Escalate to Faculty Queue or adopt a new policy.',
      },
      actionSuggestion: buildFallbackActionSuggestion(
        'No Exemption Available',
        'Escalate to Faculty / Policy Studio',
        log.simplifiedExplanation,
        institution.shortCode
      ),
    };
  }

  const verdict: LegalityVerdict =
    log.status === 'Verified Source'
      ? 'Legal & Permitted'
      : 'Conditional / Requires Approval';

  const solutionHeadline = secondary
    ? `Follow ${secondary.sectionNumber} Alongside ${primary.sectionNumber}`
    : `Follow ${primary.sectionNumber} Requirements`;

  return {
    problemClause: {
      headline: `${primary.sectionNumber}: ${primary.sectionTitle}`,
      body: primary.quote,
      citation: primary,
    },
    relatedClause: secondary
      ? {
          headline: `${secondary.sectionNumber}: ${secondary.sectionTitle}`,
          body: secondary.quote,
          citation: secondary,
        }
      : {
          headline: 'No Separate Exception Clause Cited',
          body: 'No additional cross-policy exemption or alternate clause was triggered for this rule.',
        },
    solutionCard: {
      headline: solutionHeadline,
      body: log.simplifiedExplanation,
      citation: secondary || primary,
    },
    legalityVerification: {
      headline: `Gemini Audit · ${verdict}`,
      verdict,
      body: log.guardrailNote,
      citation: secondary || primary,
    },
    actionSuggestion: buildFallbackActionSuggestion(
      verdict,
      solutionHeadline,
      log.simplifiedExplanation,
      institution.shortCode,
      secondary || primary
    ),
  };
}

export function verdictTone(
  verdict?: LegalityVerdict
): 'verified' | 'review' | 'missing' {
  if (verdict === 'Legal & Permitted') return 'verified';
  if (verdict === 'Illegal / Policy Violation' || verdict === 'No Exemption Available') {
    return 'missing';
  }
  return 'review';
}

export function verdictBadgeClasses(verdict?: LegalityVerdict): string {
  if (verdict === 'Legal & Permitted') {
    return 'border-[#F2AE1C]/45 bg-[#F2AE1C]/15 text-[#FDE68A]';
  }
  if (verdict === 'Illegal / Policy Violation' || verdict === 'No Exemption Available') {
    return 'border-[#C83A2E]/50 bg-[#C83A2E]/15 text-[#FDB4A6]';
  }
  return 'border-[#F5F2E9]/35 bg-[#F5F2E9]/10 text-[#F5F2E9]';
}

export function urgencyBadgeClasses(urgency?: ActionUrgency): string {
  if (urgency === 'Immediate Action') {
    return 'border-[#F2AE1C]/45 bg-[#F2AE1C]/15 text-[#FDE68A]';
  }
  if (urgency === 'Escalation Required') {
    return 'border-[#C83A2E]/50 bg-[#C83A2E]/15 text-[#FDB4A6]';
  }
  if (urgency === 'Approval Required') {
    return 'border-[#F5F2E9]/35 bg-[#F5F2E9]/10 text-[#F5F2E9]';
  }
  return 'border-[#F2AE1C]/45 bg-[#F2AE1C]/15 text-[#FDE68A]';
}

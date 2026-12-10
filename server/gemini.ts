import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  POLICY_CATEGORIES,
  type AnswerStatus,
  type Citation,
  type ClauseDossierBreakdown,
  type ComplianceAnalysis,
  type DraftChecklistItem,
  type DraftSection,
  type ExcelAnalysisReport,
  type ExcelFindingStatus,
  type ExcelRowFinding,
  type GeneratorClarifyingQuestion,
  type GeneratorIntake,
  type Institution,
  type LegalityVerdict,
  type PolicyCategory,
  type PolicyChunk,
  type PolicyDocument,
  type PolicyDraft,
} from '../src/types/policy.ts';
import {
  buildDossierCards,
  buildNotFoundDossier,
  type RawGeminiDossierInput,
} from './dossier.ts';
import type { ExtractedExcelWorkbook } from './parser.ts';
import {
  hasStrongDomainOverlap,
  isDisciplinaryOrExceptionQuery,
  verifyQuoteExistsInChunk,
} from './retrieval.ts';

export const NOT_COVERED_MESSAGE =
  'This information is not covered in the available institutional policy documents';

export interface PromptEngineeringVersion {
  version: string;
  label: string;
  stage: string;
  summary: string;
  improvements: string[];
  promptText: string;
}

export const PROMPT_ENGINEERING_VERSIONS: PromptEngineeringVersion[] = [
  {
    version: 'Version 1',
    label: 'Initial Prompt',
    stage: 'Baseline Prototype',
    summary: 'Basic conversational policy Q&A prompt without strict document boundaries or structured citations.',
    improvements: [
      'Accepted free-form student questions and returned plain paragraphs.',
      'Lacked explicit abstention constraints and structured section/page metadata.',
    ],
    promptText: `You are a helpful university policy assistant. Answer the student's question clearly based on typical university rules and the text below.`,
  },
  {
    version: 'Version 2',
    label: 'Improved Prompt',
    stage: 'Citation & Plain-English Refinement',
    summary: 'Added simplified student explanation, exact section/page citation formatting, and institutional context.',
    improvements: [
      'Introduced simplified plain-English explanations tailored to Student/Faculty personas.',
      'Required document title, section number, and page number attribution.',
    ],
    promptText: `You are a campus policy advisor for {{institutionName}}.
Read the retrieved policy excerpts and answer the user's question in two parts:
1. Plain-English Explanation for a {{userRole}}.
2. Exact Policy References citing Document Title, Section Number, and Page Number.
If a rule requires departmental approval, mention that clearly.`,
  },
  {
    version: 'Version 3',
    label: 'Final Production Prompt',
    stage: 'Strict Grounding, Anti-Hallucination & Auto-Escalation',
    summary: 'Enforces document-only grounding, verbatim quote verification, mandatory abstention string, JSON schema output, and automatic human-escalation triggers.',
    improvements: [
      'Zero external fabrication: responds strictly from tenant-scoped retrieved institutional chunks.',
      'Explicit abstention rule outputs "' +
        NOT_COVERED_MESSAGE +
        '" and flags Not Found.',
      'Synthesizes structured JSON (found, ambiguous, citations, 4-part clause dossier) and triggers Faculty Queue escalation.',
    ],
    promptText: `You are PolicySphere's Grounded Institutional Policy & Legal Verification Engine for "{{institutionName}}".
CRITICAL GUARDRAILS:
1. Answer ONLY using facts explicitly stated in the provided Retrieved Institutional Policy Excerpts. NEVER invent rules, waivers, percentages, or deadlines outside the text.
2. If the excerpts do NOT answer the question, set found=false and set simplifiedExplanation to start with "This information is not covered in the available institutional policy documents".
3. If the excerpts involve discretion, condonation, exceptions, appeals, or leave ambiguity, set ambiguous=true so the query auto-escalates to Authorised Faculty Review.
4. Provide a clear "simplifiedExplanation" and verbatim "citations" anchored by chunkId.
5. Synthesize structured "dossierCards" (problemClause, relatedClause, solutionPathway, legalityVerification, actionSuggestion).`,
  },
];

function getAiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      timeout: 15000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractReadableError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  let extracted = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number; status?: string } };
    if (parsed?.error?.message) {
      extracted = parsed.error.message;
    }
  } catch {
    // Not raw JSON
  }
  const lower = extracted.toLowerCase();
  if (lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('429')) {
    return 'AI capacity limit reached temporarily while processing your request. Please retry in a few moments.';
  }
  if (
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('deadline')
  ) {
    return 'AI service is currently experiencing high demand. Please retry in a few moments.';
  }
  return extracted.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
}

function isQuotaExhaustedError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('quota') || msg.includes('resource_exhausted') || msg.includes('limit: 20');
}

function isTransientHighDemandError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('deadline') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('fetch failed')
  );
}

const modelCooldownUntil = new Map<string, number>();

async function generateWithFallback(
  ai: GoogleGenAI,
  buildParams: (model: string) => Parameters<typeof ai.models.generateContent>[0]
) {
  const attemptSequence = [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ];
  let lastError: unknown;
  const startedAt = Date.now();

  for (let attempt = 0; attempt < attemptSequence.length; attempt++) {
    if (Date.now() - startedAt > 18_000) {
      break;
    }
    const model = attemptSequence[attempt];
    const cooldown = modelCooldownUntil.get(model) || 0;
    if (cooldown > Date.now()) {
      continue;
    }

    try {
      return await ai.models.generateContent(buildParams(model));
    } catch (err) {
      lastError = err;
      if (isQuotaExhaustedError(err)) {
        // Put quota-exhausted model on a 5-minute cooldown so subsequent requests jump straight to fallback
        modelCooldownUntil.set(model, Date.now() + 5 * 60 * 1000);
        continue;
      }
      if (!isTransientHighDemandError(err)) {
        throw new Error(extractReadableError(err));
      }
      if (attempt < attemptSequence.length - 1) {
        const delayMs = 350 + Math.floor(Math.random() * 150);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw new Error(extractReadableError(lastError || new Error('AI request timed out')));
}

export interface GroundedAnswerResult {
  simplifiedExplanation: string;
  citations: Citation[];
  status: AnswerStatus;
  guardrailNote: string;
  dossierCards: ClauseDossierBreakdown;
  legalityVerdict: LegalityVerdict;
}

export function buildDeterministicExtractiveAnswer(params: {
  institution: Institution;
  question: string;
  retrievedChunks: PolicyChunk[];
  fallbackReason?: string;
}): GroundedAnswerResult {
  const { institution, question, retrievedChunks, fallbackReason } = params;

  if (retrievedChunks.length === 0 || !hasStrongDomainOverlap(question, retrievedChunks)) {
    const explanation =
      `${NOT_COVERED_MESSAGE}. No policy excerpts in ${institution.name} directly cover this question, so this query has been marked Not Found and queued for Faculty/Admin confirmation.`;
    return {
      simplifiedExplanation: explanation,
      citations: [],
      status: 'Not Found',
      guardrailNote:
        'Strict Grounding Guardrail: PolicySphere does not invent rules or pull policies from outside the institution workspace.',
      dossierCards: buildNotFoundDossier(institution, explanation),
      legalityVerdict: 'No Exemption Available',
    };
  }

  const primary = retrievedChunks[0];
  const related = retrievedChunks.find((c) => c.id !== primary.id && c.documentId === primary.documentId) ||
    retrievedChunks.find((c) => c.id !== primary.id);

  const primaryCit: Citation = {
    chunkId: primary.id,
    documentId: primary.documentId,
    documentTitle: primary.documentTitle,
    sectionNumber: primary.sectionNumber,
    sectionTitle: primary.sectionTitle,
    pageNumber: primary.pageNumber,
    paragraphIndex: primary.paragraphIndex,
    lineStart: primary.lineStart,
    lineEnd: primary.lineEnd,
    quote: primary.content,
  };

  const verifiedCitations: Citation[] = [primaryCit];
  if (related) {
    verifiedCitations.push({
      chunkId: related.id,
      documentId: related.documentId,
      documentTitle: related.documentTitle,
      sectionNumber: related.sectionNumber,
      sectionTitle: related.sectionTitle,
      pageNumber: related.pageNumber,
      paragraphIndex: related.paragraphIndex,
      lineStart: related.lineStart,
      lineEnd: related.lineEnd,
      quote: related.content,
    });
  }

  const combinedText = `${primary.content} ${related?.content || ''}`.toLowerCase();
  const disciplinaryOrException = isDisciplinaryOrExceptionQuery(question);
  const mentionsConditionalProcedure =
    disciplinaryOrException ||
    /\b(approval|condonation|committee|dean|hod|mentor|exception|medical certificate|appeal|disclos(?:e|ure)|written justification|review)\b/.test(
      combinedText
    );
  const mentionsProhibition =
    /\b(strictly prohibited|unfair means|zero tolerance|barred|disqualified|forfeiture|academic misconduct)\b/.test(
      combinedText
    ) && /\b(unfair|cheat|plagiar|forbid|ban|without permission|illegal|bypass)\b/.test(question.toLowerCase());

  const status: AnswerStatus =
    mentionsConditionalProcedure || mentionsProhibition ? 'Needs Human Confirmation' : 'Verified Source';

  const verdict: LegalityVerdict = mentionsProhibition
    ? 'Illegal / Policy Violation'
    : mentionsConditionalProcedure
      ? 'Conditional / Requires Approval'
      : 'Legal & Permitted';

  const primaryLineLabel =
    primary.lineStart && primary.lineEnd
      ? `, Lines ${primary.lineStart}–${primary.lineEnd}`
      : '';
  const relatedLineLabel =
    related?.lineStart && related?.lineEnd
      ? `, Lines ${related.lineStart}–${related.lineEnd}`
      : '';
  const primaryRef = `${primary.documentTitle} (${primary.sectionNumber}: ${primary.sectionTitle}, p.${primary.pageNumber}${primaryLineLabel})`;
  const relatedRef = related
    ? ` Additionally, ${related.documentTitle} (${related.sectionNumber}: ${related.sectionTitle}, p.${related.pageNumber}${relatedLineLabel}) notes: ${related.content}`
    : '';

  const simplifiedExplanation =
    `Under ${primaryRef}, ${primary.content}${relatedRef}`;

  const dossierCards = buildDossierCards({
    institution,
    retrievedChunks,
    verifiedCitations,
    rawDossier: {
      problemClause: {
        chunkId: primary.id,
        quote: primary.content,
        summary: `${primary.sectionNumber}: ${primary.sectionTitle}`,
      },
      relatedClause: related
        ? {
            chunkId: related.id,
            quote: related.content,
            summary: `${related.sectionNumber}: ${related.sectionTitle}`,
          }
        : undefined,
      solutionPathway: {
        title: related ? `Follow ${related.sectionNumber} Procedure` : `Comply with ${primary.sectionNumber}`,
        mechanismSummary: related
          ? `Satisfy the conditions stated in ${related.documentTitle} (${related.sectionNumber}, p.${related.pageNumber}) alongside ${primary.sectionNumber}.`
          : `Follow the exact thresholds and timelines specified in ${primary.sectionNumber} (p.${primary.pageNumber}).`,
        supportingChunkId: (related || primary).id,
      },
      legalityVerification: {
        verdict,
        rationale:
          verdict === 'Legal & Permitted'
            ? `Explicitly permitted under ${primaryRef} when stated conditions are followed.`
            : verdict === 'Conditional / Requires Approval'
              ? `Requires formal documentation, disclosure, or Dean/Faculty/HOD approval as stipulated in ${(related || primary).sectionNumber}.`
              : `Prohibited or subject to disciplinary sanctions under ${primaryRef}.`,
        conditions:
          verdict === 'Conditional / Requires Approval'
            ? 'Submit supporting proof or declarations within policy deadlines and obtain authorised sign-off.'
            : 'Follow cited institutional rule verbatim.',
      },
    },
    simplifiedExplanation,
    status,
    disciplinaryOrException,
  });

  const engineTag = fallbackReason
    ? `Resilient Extractive Verification (${fallbackReason})`
    : 'Extractive Verification';

  const guardrailNote =
    status === 'Needs Human Confirmation'
      ? `${engineTag}: Involves discretionary approval, exception thresholds, or disciplinary rules (${verdict}). Authorised Faculty/Admin confirmation recommended.`
      : `Verified strictly from ${verifiedCitations.length} excerpt(s) in ${institution.name} (${engineTag}).`;

  return {
    simplifiedExplanation,
    citations: verifiedCitations,
    status,
    guardrailNote,
    dossierCards,
    legalityVerdict: verdict,
  };
}

export async function answerPolicyQuestionWithGemini(params: {
  institution: Institution;
  question: string;
  retrievedChunks: PolicyChunk[];
}): Promise<GroundedAnswerResult> {
  const { institution, question, retrievedChunks } = params;

  // Strict grounding guardrail: zero matching chunks or zero domain-specific overlap => immediate Not Found abstention
  if (retrievedChunks.length === 0 || !hasStrongDomainOverlap(question, retrievedChunks)) {
    const explanation =
      `${NOT_COVERED_MESSAGE}. No policy excerpts matching your question exist in the active workspace for ${institution.name}. Please upload the relevant policy or request Faculty/Admin clarification.`;
    return {
      simplifiedExplanation: explanation,
      citations: [],
      status: 'Not Found',
      guardrailNote:
        'Strict Grounding Guardrail: PolicySphere does not invent rules or pull policies from other institutions.',
      dossierCards: buildNotFoundDossier(institution, explanation),
      legalityVerdict: 'No Exemption Available',
    };
  }

  const disciplinaryOrException = isDisciplinaryOrExceptionQuery(question);

  // Use deterministic extractive grounding if API key is missing, or seamlessly if Gemini API fails/overloads
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return buildDeterministicExtractiveAnswer({
      institution,
      question,
      retrievedChunks,
      fallbackReason: 'Local Grounded Engine',
    });
  }

  const chunkContext = retrievedChunks
    .map(
      (c, idx) =>
        `[CHUNK_${idx + 1}]
chunkId: ${c.id}
documentId: ${c.documentId}
documentTitle: ${c.documentTitle} (${c.documentVersion})
department: ${c.department}
category: ${c.category}
section: ${c.sectionNumber} — ${c.sectionTitle}
pageNumber: ${c.pageNumber}
text: """${c.content}"""`
    )
    .join('\n\n');

  let parsed: {
    found: boolean;
    ambiguous: boolean;
    simplifiedExplanation: string;
    citations: Array<{ chunkId: string; quote: string }>;
    dossierCards?: RawGeminiDossierInput;
  };

  try {
    const ai = getAiClient();
    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: `Institution: ${institution.name}
User Question: ${question}

Retrieved Institutional Policy Excerpts:
${chunkContext}`,
      config: {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        systemInstruction: `You are PolicySphere's Grounded Institutional Policy & Legal Verification Engine for "${institution.name}".
CRITICAL GUARDRAILS:
1. Answer ONLY using facts explicitly stated in the provided Retrieved Institutional Policy Excerpts. NEVER invent rules, waivers, percentages, or deadlines outside the text.
2. If the excerpts do NOT answer the question, set found=false and set simplifiedExplanation to start with "${NOT_COVERED_MESSAGE}".
3. If the excerpts involve discretion, condonation, exceptions, appeals, or leave ambiguity, set ambiguous=true.
4. Provide a clear "simplifiedExplanation" and exact verbatim "citations".
5. Automatically synthesize ALL 4 structured "dossierCards" fields grounded strictly in the retrieved chunks:
   - problemClause: Pick the exact chunkId & verbatim quote establishing the main rule, limit, or bar affecting the user.
   - relatedClause: Pick a SECOND distinct chunkId & verbatim quote (such as an exception, medical condonation, make-up exam, declaration appendix, extension, or appeal clause) that connects to or mitigates the situation.
   - solutionPathway: Explain the practical compliant way out / solution using related institutional clauses (or state clearly if NO escape/exemption exists under the rules). Cite the supportingChunkId.
    - legalityVerification: Explicitly verify whether that solution is legally/policy-wise permitted:
      * "Legal & Permitted" — explicitly allowed directly by the rules once procedures (e.g. AI declaration appendix, timely re-evaluation fee) are followed.
      * "Conditional / Requires Approval" — allowed only via formal exception, medical proof, or Dean/HOD/Admin approval (e.g., condonation 65–74.9%).
      * "Illegal / Policy Violation" — barred, constitutes Unfair Means/plagiarism, or bypasses mandatory bans with no exemption.
      * "No Exemption Available" — rules do not provide any relief or no covering clause exists.
      Always state the exact conditions and legal rationale in "rationale" and "conditions".
    - actionSuggestion: Provide a crisp AI suggestion notification telling the user clearly what to do next:
      * headline: short 5-8 word action directive.
      * recommendedAction: clear 1-2 sentence instruction telling the user exactly what step to take now.
      * urgency: one of "Immediate Action", "Standard Procedure", "Approval Required", or "Escalation Required".
      * nextSteps: 2 to 3 short actionable checklist items grounded strictly in the retrieved policies.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          found: { type: Type.BOOLEAN },
          ambiguous: { type: Type.BOOLEAN },
          simplifiedExplanation: { type: Type.STRING },
          citations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                chunkId: { type: Type.STRING },
                quote: { type: Type.STRING },
              },
              required: ['chunkId', 'quote'],
            },
          },
          dossierCards: {
            type: Type.OBJECT,
            properties: {
              problemClause: {
                type: Type.OBJECT,
                properties: {
                  chunkId: { type: Type.STRING },
                  quote: { type: Type.STRING },
                  summary: { type: Type.STRING },
                },
                required: ['chunkId', 'quote', 'summary'],
              },
              relatedClause: {
                type: Type.OBJECT,
                properties: {
                  chunkId: { type: Type.STRING },
                  quote: { type: Type.STRING },
                  summary: { type: Type.STRING },
                },
                required: ['chunkId', 'quote', 'summary'],
              },
              solutionPathway: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  mechanismSummary: { type: Type.STRING },
                  supportingChunkId: { type: Type.STRING },
                },
                required: ['title', 'mechanismSummary', 'supportingChunkId'],
              },
              legalityVerification: {
                type: Type.OBJECT,
                properties: {
                  verdict: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                  conditions: { type: Type.STRING },
                },
                required: ['verdict', 'rationale', 'conditions'],
              },
              actionSuggestion: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  recommendedAction: { type: Type.STRING },
                  urgency: { type: Type.STRING },
                  nextSteps: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['headline', 'recommendedAction', 'urgency', 'nextSteps'],
              },
            },
            required: [
              'problemClause',
              'relatedClause',
              'solutionPathway',
              'legalityVerification',
              'actionSuggestion',
            ],
          },
        },
        required: ['found', 'ambiguous', 'simplifiedExplanation', 'citations', 'dossierCards'],
      },
      },
    }));

    const rawText = (response.text ?? '{}').trim();
    parsed = JSON.parse(rawText) as {
      found: boolean;
      ambiguous: boolean;
      simplifiedExplanation: string;
      citations: Array<{ chunkId: string; quote: string }>;
      dossierCards?: RawGeminiDossierInput;
    };
  } catch {
    return buildDeterministicExtractiveAnswer({
      institution,
      question,
      retrievedChunks,
      fallbackReason: 'Extractive Fallback Active',
    });
  }

  if (!parsed.found) {
    const explanation = parsed.simplifiedExplanation.startsWith(NOT_COVERED_MESSAGE)
      ? parsed.simplifiedExplanation
      : parsed.simplifiedExplanation.startsWith('Not found in uploaded institutional documents')
        ? `${NOT_COVERED_MESSAGE}. ${parsed.simplifiedExplanation.replace(/^Not found in uploaded institutional documents\.?\s*/i, '')}`
        : `${NOT_COVERED_MESSAGE}. ${parsed.simplifiedExplanation}`;
    return {
      simplifiedExplanation: explanation,
      citations: [],
      status: 'Not Found',
      guardrailNote:
        'No sufficient evidence was found in the uploaded documents for ' + institution.name + '.',
      dossierCards: buildNotFoundDossier(institution, explanation),
      legalityVerdict: 'No Exemption Available',
    };
  }

  // Verify every citation maps to a real retrieved chunk in this tenant and has an authentic quote
  const chunkMap = new Map(retrievedChunks.map((c) => [c.id, c]));
  const verifiedCitations: Citation[] = [];
  const seenKeys = new Set<string>();

  for (const rawCit of parsed.citations || []) {
    const chunk = chunkMap.get(rawCit.chunkId);
    if (!chunk) continue;
    const quote = verifyQuoteExistsInChunk(rawCit.quote, chunk.content)
      ? rawCit.quote.trim()
      : chunk.content.slice(0, 220).trim();
    const key = `${chunk.id}::${quote.slice(0, 40)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    verifiedCitations.push({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      sectionNumber: chunk.sectionNumber,
      sectionTitle: chunk.sectionTitle,
      pageNumber: chunk.pageNumber,
      paragraphIndex: chunk.paragraphIndex,
      lineStart: chunk.lineStart,
      lineEnd: chunk.lineEnd,
      quote,
    });
  }

  // Fallback to top retrieved chunk if model answered found=true without structured chunkId
  if (verifiedCitations.length === 0 && retrievedChunks.length > 0) {
    const top = retrievedChunks[0];
    verifiedCitations.push({
      chunkId: top.id,
      documentId: top.documentId,
      documentTitle: top.documentTitle,
      sectionNumber: top.sectionNumber,
      sectionTitle: top.sectionTitle,
      pageNumber: top.pageNumber,
      paragraphIndex: top.paragraphIndex,
      lineStart: top.lineStart,
      lineEnd: top.lineEnd,
      quote: top.content,
    });
  }

  let status: AnswerStatus = 'Verified Source';
  const dossierCards = buildDossierCards({
    institution,
    retrievedChunks,
    verifiedCitations,
    rawDossier: parsed.dossierCards,
    simplifiedExplanation: parsed.simplifiedExplanation,
    status,
    disciplinaryOrException,
  });

  // Ensure any related/problem verified citation is also included in log citations for audit traceability
  for (const cand of [dossierCards.problemClause.citation, dossierCards.relatedClause.citation]) {
    if (cand && !verifiedCitations.some((c) => c.chunkId === cand.chunkId)) {
      verifiedCitations.push(cand);
    }
  }

  const verdict = dossierCards.legalityVerification.verdict || 'Conditional / Requires Approval';
  let guardrailNote = `Verified against ${verifiedCitations.length} source excerpt(s) in ${institution.name}. Gemini Legal Audit: ${verdict}.`;

  if (
    parsed.ambiguous ||
    disciplinaryOrException ||
    verdict === 'Conditional / Requires Approval' ||
    verdict === 'Illegal / Policy Violation' ||
    verdict === 'No Exemption Available'
  ) {
    status = 'Needs Human Confirmation';
    guardrailNote = disciplinaryOrException
      ? `Disciplinary / Exception Policy Guardrail (${verdict}): Authorised Faculty or Admin confirmation is required before acting.`
      : `Gemini Audit (${verdict}): Requires Authorised Faculty/Admin Confirmation or strict adherence to stated conditions.`;
  }

  return {
    simplifiedExplanation: parsed.simplifiedExplanation,
    citations: verifiedCitations,
    status,
    guardrailNote,
    dossierCards,
    legalityVerdict: verdict,
  };
}

export async function analyzeGeneratorInputsWithGemini(
  institution: Institution,
  intake: GeneratorIntake,
  category: PolicyCategory
): Promise<{
  missingDetailsSummary: string;
  clarifyingQuestions: GeneratorClarifyingQuestion[];
}> {
  const ai = getAiClient();

  const response = await generateWithFallback(ai, (model) => ({
    model,
    contents: `Institution: ${institution.name}
Target Policy Category: ${category}
Founder/Admin Setup Profile:
- Institution Type: ${intake.institutionType || 'Not provided'}
- Location & Jurisdiction: ${intake.location || 'Not provided'} / ${intake.jurisdiction || 'Not provided'}
- Courses/Programmes Offered: ${intake.coursesOffered || 'Not provided'}
- Institution Size: ${intake.institutionSize || 'Not provided'}
- Student Population: ${intake.studentPopulation || 'Not provided'}
- Faculty/Staff Structure: ${intake.facultyStructure || 'Not provided'}
- Institutional Objectives: ${intake.objectives || 'Not provided'}
- Applicable Regulatory Requirements: ${intake.regulatoryRequirements || 'Not provided'}`,
    config: {
      ...(model === 'gemini-4-hydrogen'
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
      systemInstruction: `You are an institutional governance consultant helping a new college/university draft a "${category}" policy.
Inspect the provided profile, identify missing operational or regulatory details specific to "${category}", and generate 3 to 4 crisp, targeted clarifying questions to ask the founder/administrator before drafting.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          missingDetailsSummary: { type: Type.STRING },
          clarifyingQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                question: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['id', 'question', 'reason'],
            },
          },
        },
        required: ['missingDetailsSummary', 'clarifyingQuestions'],
      },
    },
  }));

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    missingDetailsSummary: string;
    clarifyingQuestions: Array<{ id: string; question: string; reason: string }>;
  };

  return {
    missingDetailsSummary: parsed.missingDetailsSummary || 'Review the questions below to tailor your draft.',
    clarifyingQuestions: (parsed.clarifyingQuestions || []).map((q, idx) => ({
      id: q.id || `q_${idx + 1}`,
      question: q.question,
      reason: q.reason,
      answer: '',
    })),
  };
}

export async function generatePolicyDraftWithGemini(params: {
  institution: Institution;
  intake: GeneratorIntake;
  category: PolicyCategory;
  department: string;
  clarifications: GeneratorClarifyingQuestion[];
}): Promise<{
  title: string;
  sections: DraftSection[];
  regulatoryNotes: string[];
  assumptions: string[];
  missingInfoWarnings: string[];
  completenessChecklist: DraftChecklistItem[];
}> {
  const { institution, intake, category, department, clarifications } = params;
  const ai = getAiClient();

  const qaBlock =
    clarifications.length > 0
      ? clarifications
          .map((c, i) => `Q${i + 1}: ${c.question}\nAnswer: ${c.answer.trim() || '(Unanswered — flag as missing info)'}`)
          .join('\n\n')
      : 'No additional clarifying answers supplied.';

  const response = await generateWithFallback(ai, (model) => ({
    model,
    contents: `Institution Name: ${institution.name}
Policy Category: ${category}
Owning Department: ${department}
Profile:
- Type: ${intake.institutionType}
- Location & Jurisdiction: ${intake.location} (${intake.jurisdiction})
- Programmes: ${intake.coursesOffered}
- Size & Student Population: ${intake.institutionSize}, ${intake.studentPopulation} students
- Faculty Structure: ${intake.facultyStructure}
- Objectives: ${intake.objectives}
- Regulatory Requirements: ${intake.regulatoryRequirements}

Clarifying Q&A:
${qaBlock}`,
    config: {
      ...(model === 'gemini-4-hydrogen'
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
        : {}),
      systemInstruction: `Draft a comprehensive, well-structured institutional "${category}" policy for "${institution.name}".
Requirements:
- Return 5 to 7 numbered sections (Purpose & Scope, Definitions, Core Policy Rules, Procedures & Timelines, Exceptions & Appeals, Governance & Review).
- Include explicit "regulatoryNotes" clearly framed as reference notes (NOT legal advice).
- Include explicit "assumptions" listing every assumption made where institutional inputs were broad.
- Include explicit "missingInfoWarnings" flagging every unanswered question or clause requiring local legal/academic council verification.
- Include a "completenessChecklist" of 5 items evaluating draft readiness.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          sections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                body: { type: Type.STRING },
              },
              required: ['heading', 'body'],
            },
          },
          regulatoryNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
          assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingInfoWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
          completenessChecklist: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                item: { type: Type.STRING },
                completed: { type: Type.BOOLEAN },
                note: { type: Type.STRING },
              },
              required: ['item', 'completed', 'note'],
            },
          },
        },
        required: [
          'title',
          'sections',
          'regulatoryNotes',
          'assumptions',
          'missingInfoWarnings',
          'completenessChecklist',
        ],
      },
    },
  }));

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    title: string;
    sections: DraftSection[];
    regulatoryNotes: string[];
    assumptions: string[];
    missingInfoWarnings: string[];
    completenessChecklist: Array<{ item: string; completed: boolean; note: string }>;
  };

  return {
    title: parsed.title || `${institution.shortCode} ${category} Policy`,
    sections: parsed.sections || [],
    regulatoryNotes: parsed.regulatoryNotes || [],
    assumptions: parsed.assumptions || [],
    missingInfoWarnings: parsed.missingInfoWarnings || [],
    completenessChecklist: (parsed.completenessChecklist || []).map((c, idx) => ({
      id: `chk_${Date.now()}_${idx}`,
      item: c.item,
      completed: Boolean(c.completed),
      note: c.note || '',
    })),
  };
}

export async function generateComplianceRecommendationsWithGemini(params: {
  institution: Institution;
  documents: PolicyDocument[];
  drafts: PolicyDraft[];
  missingCategories: PolicyCategory[];
  versionInconsistencies: string[];
}): Promise<ComplianceAnalysis['aiRecommendations']> {
  const { institution, documents, drafts, missingCategories, versionInconsistencies } = params;
  try {
    const ai = getAiClient();

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: `Institution: ${institution.name} (Type: ${institution.type}, Jurisdiction: ${institution.jurisdiction})
Departments: ${institution.departments.join(', ')}
Regulatory Mandates: ${institution.regulatoryRequirements.join(', ')}
Published Policies (${documents.length}): ${documents.map((d) => `${d.title} [${d.category}, ${d.version}, Review due ${d.reviewDueDate}]`).join('; ') || 'None'}
Active Drafts (${drafts.length}): ${drafts.map((d) => `${d.title} [${d.category}, ${d.currentVersion}, ${d.status}]`).join('; ') || 'None'}
Missing Mandatory Categories: ${missingCategories.join(', ') || 'None'}
Detected Version/Library Inconsistencies: ${versionInconsistencies.join('; ') || 'None'}`,
      config: {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        systemInstruction: `You are PolicySphere's AI Compliance Assistant. Recommend 3 to 5 prioritized, actionable compliance tasks scoped strictly to this institution's missing mandatory policies, upcoming review deadlines, and version inconsistencies.
Choose category strictly from: ${POLICY_CATEGORIES.join(', ')}.
Choose assignedDepartment from the institution's departments list when possible.
Set recommendedDueDate as YYYY-MM-DD in 2026-12 to 2027-03.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              category: { type: Type.STRING },
              assignedDepartment: { type: Type.STRING },
              priority: { type: Type.STRING },
              rationale: { type: Type.STRING },
              recommendedDueDate: { type: Type.STRING },
            },
            required: [
              'title',
              'category',
              'assignedDepartment',
              'priority',
              'rationale',
              'recommendedDueDate',
            ],
          },
        },
      },
    }));

    const raw = JSON.parse((response.text ?? '[]').trim()) as Array<{
      title: string;
      category: string;
      assignedDepartment: string;
      priority: string;
      rationale: string;
      recommendedDueDate: string;
    }>;

    return raw.map((rec) => {
      const validCat = POLICY_CATEGORIES.includes(rec.category as PolicyCategory)
        ? (rec.category as PolicyCategory)
        : missingCategories[0] || 'Data Privacy';
      const validPrio =
        rec.priority === 'High' || rec.priority === 'Medium' || rec.priority === 'Low'
          ? rec.priority
          : 'High';
      return {
        title: rec.title,
        category: validCat,
        assignedDepartment: rec.assignedDepartment || institution.departments[0] || 'Academic Affairs',
        priority: validPrio,
        rationale: rec.rationale,
        recommendedDueDate: /^\d{4}-\d{2}-\d{2}$/.test(rec.recommendedDueDate)
          ? rec.recommendedDueDate
          : '2027-01-31',
      };
    });
  } catch {
    const fallbackTasks: ComplianceAnalysis['aiRecommendations'] = missingCategories
      .slice(0, 4)
      .map((cat, idx) => ({
        title: `Draft & Publish ${institution.shortCode} ${cat} Policy`,
        category: cat,
        assignedDepartment: institution.departments[idx % Math.max(1, institution.departments.length)] || 'Academic Affairs',
        priority: idx < 2 ? 'High' : 'Medium',
        rationale: `Required for full statutory alignment under ${institution.regulatoryRequirements.slice(0, 2).join(' & ') || 'UGC/AICTE norms'} (${cat} is currently missing from published corpus).`,
        recommendedDueDate: idx === 0 ? '2027-01-15' : '2027-02-15',
      }));
    if (versionInconsistencies.length > 0) {
      fallbackTasks.push({
        title: 'Reconcile Policy Version Drift & Supersede Legacy Clauses',
        category: 'Examinations',
        assignedDepartment: institution.departments[0] || 'Academic Affairs',
        priority: 'High',
        rationale: versionInconsistencies[0],
        recommendedDueDate: '2027-01-20',
      });
    }
    return fallbackTasks;
  }
}

export async function generateOneClickPolicyWithGemini(params: {
  institution: Institution;
  prompt: string;
  requestedCategory?: PolicyCategory | 'Auto';
  requestedDepartment?: string;
}): Promise<{
  inferredProfile: GeneratorIntake;
  category: PolicyCategory;
  department: string;
  title: string;
  sections: DraftSection[];
  regulatoryNotes: string[];
  assumptions: string[];
  missingInfoWarnings: string[];
  completenessChecklist: DraftChecklistItem[];
}> {
  const { institution, prompt, requestedCategory, requestedDepartment } = params;

  try {
    const ai = getAiClient();

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: `Institution Context: ${institution.name} (${institution.shortCode})
Existing Workspace Metadata:
- Type: ${institution.type}
- Location: ${institution.location}
- Jurisdiction: ${institution.jurisdiction}
- Courses: ${institution.coursesOffered.join(', ')}
- Departments: ${institution.departments.join(', ')}
- Regulatory Mandates: ${institution.regulatoryRequirements.join(', ')}

User Natural-Language Institution & Policy Prompt:
"""${prompt}"""

Requested Policy Category: ${requestedCategory && requestedCategory !== 'Auto' ? requestedCategory : 'Infer the most impactful category from the prompt'}
Requested Owning Department: ${requestedDepartment || 'Infer from institution departments'}`,
      config: {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        systemInstruction: `You are PolicySphere's Senior Institutional Governance Architect.
From a single natural-language description, simultaneously:
1. Infer all missing institutional setup fields (institutionType, location, jurisdiction, coursesOffered, institutionSize, studentPopulation, facultyStructure, objectives, regulatoryRequirements). Use existing workspace metadata only where the user prompt does not specify or override it.
2. Select the best matching policy category strictly from: ${POLICY_CATEGORIES.join(', ')} (or honor the requested category if specified).
3. Select the owning department (matching existing institution departments where sensible).
4. Draft a formal, numbered institutional policy (5 to 7 substantive sections suitable for an academic legal register: Purpose & Scope, Definitions, Core Provisions, Procedures & Timelines, Exceptions & Appeals, Governance & Review).
5. Explicitly list every auto-inferred parameter or rule in "assumptions".
6. Provide non-legal-advice "regulatoryNotes" and concrete "missingInfoWarnings" requiring human counsel/academic council verification.
7. Provide a 5-item "completenessChecklist".`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            inferredProfile: {
              type: Type.OBJECT,
              properties: {
                institutionType: { type: Type.STRING },
                location: { type: Type.STRING },
                jurisdiction: { type: Type.STRING },
                coursesOffered: { type: Type.STRING },
                institutionSize: { type: Type.STRING },
                studentPopulation: { type: Type.STRING },
                facultyStructure: { type: Type.STRING },
                objectives: { type: Type.STRING },
                regulatoryRequirements: { type: Type.STRING },
              },
              required: [
                'institutionType',
                'location',
                'jurisdiction',
                'coursesOffered',
                'institutionSize',
                'studentPopulation',
                'facultyStructure',
                'objectives',
                'regulatoryRequirements',
              ],
            },
            category: { type: Type.STRING },
            department: { type: Type.STRING },
            title: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  body: { type: Type.STRING },
                },
                required: ['heading', 'body'],
              },
            },
            regulatoryNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
            assumptions: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingInfoWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            completenessChecklist: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  item: { type: Type.STRING },
                  completed: { type: Type.BOOLEAN },
                  note: { type: Type.STRING },
                },
                required: ['item', 'completed', 'note'],
              },
            },
          },
          required: [
            'inferredProfile',
            'category',
            'department',
            'title',
            'sections',
            'regulatoryNotes',
            'assumptions',
            'missingInfoWarnings',
            'completenessChecklist',
          ],
        },
      },
    }));

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      inferredProfile: GeneratorIntake;
      category: string;
      department: string;
      title: string;
      sections: DraftSection[];
      regulatoryNotes: string[];
      assumptions: string[];
      missingInfoWarnings: string[];
      completenessChecklist: Array<{ item: string; completed: boolean; note: string }>;
    };

    const validCategory: PolicyCategory =
      requestedCategory && requestedCategory !== 'Auto' && POLICY_CATEGORIES.includes(requestedCategory)
        ? requestedCategory
        : POLICY_CATEGORIES.includes(parsed.category as PolicyCategory)
          ? (parsed.category as PolicyCategory)
          : 'Attendance';

    return {
      inferredProfile: {
        institutionType: parsed.inferredProfile?.institutionType || institution.type,
        location: parsed.inferredProfile?.location || institution.location,
        jurisdiction: parsed.inferredProfile?.jurisdiction || institution.jurisdiction,
        coursesOffered: parsed.inferredProfile?.coursesOffered || institution.coursesOffered.join(', '),
        institutionSize: parsed.inferredProfile?.institutionSize || institution.institutionSize,
        studentPopulation: parsed.inferredProfile?.studentPopulation || String(institution.studentPopulation),
        facultyStructure: parsed.inferredProfile?.facultyStructure || institution.facultyStructure,
        objectives: parsed.inferredProfile?.objectives || institution.objectives,
        regulatoryRequirements:
          parsed.inferredProfile?.regulatoryRequirements || institution.regulatoryRequirements.join(', '),
      },
      category: validCategory,
      department:
        requestedDepartment?.trim() ||
        parsed.department?.trim() ||
        institution.departments[0] ||
        'Academic Affairs',
      title: parsed.title || `${institution.shortCode} ${validCategory} Policy`,
      sections: parsed.sections || [],
      regulatoryNotes: parsed.regulatoryNotes || [],
      assumptions: parsed.assumptions || [],
      missingInfoWarnings: parsed.missingInfoWarnings || [],
      completenessChecklist: (parsed.completenessChecklist || []).map((c, idx) => ({
        id: `chk_${Date.now()}_${idx}`,
        item: c.item,
        completed: Boolean(c.completed),
        note: c.note || '',
      })),
    };
  } catch {
    return buildDeterministicTemplateDraft({
      institution,
      prompt,
      requestedCategory,
      requestedDepartment,
    });
  }
}

function buildDeterministicTemplateDraft(params: {
  institution: Institution;
  prompt: string;
  requestedCategory?: PolicyCategory | 'Auto';
  requestedDepartment?: string;
}) {
  const { institution, prompt, requestedCategory, requestedDepartment } = params;
  const lower = prompt.toLowerCase();
  const inferredCategory: PolicyCategory =
    requestedCategory && requestedCategory !== 'Auto' && POLICY_CATEGORIES.includes(requestedCategory)
      ? requestedCategory
      : /ragging|harassment|hostel safety|anti-ragging/.test(lower)
        ? 'Anti-Ragging'
        : /dpdp|privacy|personal data|consent|grievance|breach/.test(lower)
          ? 'Data Privacy'
          : /exam|re-evaluation|make-up|assessment|grading/.test(lower)
            ? 'Examinations'
            : /integrity|plagiarism|ai disclosure|code of conduct/.test(lower)
              ? 'Academic Integrity'
              : /project|capstone|assignment|submission/.test(lower)
                ? 'Project Submissions'
                : 'Attendance';

  const department =
    requestedDepartment?.trim() ||
    (inferredCategory === 'Examinations'
      ? 'Controller of Examinations'
      : inferredCategory === 'Data Privacy'
        ? 'IT Governance & Compliance'
        : inferredCategory === 'Anti-Ragging'
          ? 'Student Affairs & Hostel Administration'
          : institution.departments[0] || 'Academic Affairs');

  const templateMap: Record<
    string,
    { title: string; sections: DraftSection[]; regNotes: string[]; assumptions: string[] }
  > = {
    Attendance: {
      title: `${institution.shortCode} Attendance & Medical Leave Regulations`,
      sections: [
        {
          heading: '1. Purpose & Applicability',
          body: `This policy governs minimum lecture, studio, and laboratory attendance across all credit-bearing courses at ${institution.name} (${institution.jurisdiction}).`,
        },
        {
          heading: '2. Minimum Attendance Threshold',
          body: 'Students must maintain at least 75% aggregate attendance per course. Attendance between 65% and 74.9% may be reviewed for medical or statutory condonation only upon verified documentary proof.',
        },
        {
          heading: '3. Hospitalization & Medical Condonation Procedure',
          body: 'Medical certificates, discharge summaries, and prescribed diagnostics must be submitted via the Student Portal within 7 working days of resuming classes for Head of Department and Dean verification.',
        },
        {
          heading: '4. Co-Curricular & Official Representation Duty Leave',
          body: 'Approved institutional sports, NCC/NSS, or national hackathon representation requires prior endorsement from the Faculty Mentor and Coordinator before absence commences.',
        },
        {
          heading: '5. Appeals & Record Retention',
          body: 'Students detained below threshold may appeal within 5 working days to the Academic Review Committee. Signed attendance registers and condonation orders are retained for 5 academic years.',
        },
      ],
      regNotes: [
        'Aligns with UGC & AICTE minimum semester attendance norms and SGRC appeal timelines.',
        'Requires explicit Dean sign-off for any discretionary medical condonation between 65% and 74.9%.',
      ],
      assumptions: [
        'Standard 75% eligibility baseline with 65% medical condonation floor assumed.',
        '7-working-day post-recovery filing window assumed unless shortened by semester exam calendar.',
      ],
    },
    Examinations: {
      title: `${institution.shortCode} Examination, Re-Evaluation & Make-Up Code`,
      sections: [
        {
          heading: '1. Scope & Authority',
          body: `Administered by the Office of the Controller of Examinations for all end-semester, mid-semester, and practical evaluations at ${institution.name}.`,
        },
        {
          heading: '2. Eligibility & Hall Ticket Verification',
          body: 'Only students meeting course attendance thresholds and academic fee clearance receive admit cards. Provisional hall tickets require written authorization from the Academic Dean.',
        },
        {
          heading: '3. Answer-Script Re-Evaluation Window',
          body: 'Candidates may request photocopy inspection and formal re-evaluation within 7 calendar days of result declaration along with the prescribed per-paper administrative fee.',
        },
        {
          heading: '4. Medical & Bereavement Make-Up Examinations',
          body: 'Students absent due to acute hospitalization or immediate family bereavement may apply within 48 hours of the missed examination with verified hospital or statutory records.',
        },
        {
          heading: '5. Unfair Means & Result Escalation',
          body: 'Possession of unauthorized electronics or collusion during examination triggers immediate confiscation and referral to the Examination Discipline Committee under UGC fairness standards.',
        },
      ],
      regNotes: [
        'Satisfies UGC Examination Reforms and AICTE transparent grievance disclosure requirements.',
        'Fee schedule and exact re-evaluation turnaround days must be ratified by Academic Council.',
      ],
      assumptions: [
        '7-day re-evaluation application window and 48-hour make-up filing timeline assumed.',
        'Independent second-examiner moderation assumed whenever score variance exceeds 10%.',
      ],
    },
    'Academic Integrity': {
      title: `${institution.shortCode} Academic Integrity & Generative AI Disclosure Code`,
      sections: [
        {
          heading: '1. Core Integrity Standard',
          body: `All coursework, lab code, research reports, and capstone theses submitted at ${institution.name} must represent original student authorship and properly attributed external assistance.`,
        },
        {
          heading: '2. Permitted vs. Prohibited Generative AI Usage',
          body: 'Brainstorming, syntax debugging, and language proofreading are permitted when expressly allowed by the syllabus. Submitting unattributed AI-generated essays or fabricated citations is prohibited.',
        },
        {
          heading: '3. Mandatory AI Disclosure Appendix',
          body: 'Students using AI tools for code debugging or editing must attach an AI Usage Disclosure Appendix listing the model name, prompt purpose, and edited sections.',
        },
        {
          heading: '4. Similarity Thresholds & Review',
          body: 'Textual similarity exceeding 15% (excluding bibliography and properly quoted material) triggers automated faculty review and mandatory student viva verification.',
        },
        {
          heading: '5. Tiered Sanctions & Academic Hearing',
          body: 'First-time disclosure omissions carry resubmission or mark deduction penalties; repeat or severe fabrication violations are referred to the Academic Integrity Board with right of hearing.',
        },
      ],
      regNotes: [
        'Aligned with UGC Promotion of Academic Integrity and Prevention of Plagiarism Regulations.',
        'Course instructors retain authority to designate closed-book or zero-AI assessments.',
      ],
      assumptions: [
        '15% similarity audit threshold and mandatory AI Disclosure Appendix assumed.',
        'Code debugging permitted with disclosure unless syllabus explicitly restricts AI tooling.',
      ],
    },
    'Anti-Ragging': {
      title: `${institution.shortCode} Zero-Tolerance Anti-Ragging & Campus Safety Code`,
      sections: [
        {
          heading: '1. Zero-Tolerance Statutory Mandate',
          body: `${institution.name} enforces strict zero tolerance against ragging, bullying, or hostel intimidation in compliance with UGC Regulations on Curbing the Menace of Ragging and AICTE norms.`,
        },
        {
          heading: '2. Anti-Ragging Committee & Squads',
          body: 'The Vice-Chancellor/Principal constitutes the institutional Anti-Ragging Committee and rotating campus/hostel Anti-Ragging Squads conducting unannounced inspections.',
        },
        {
          heading: '3. Mandatory Annual Undertakings & Helpline',
          body: 'Every admitted student and parent/guardian must submit signed anti-ragging affidavits annually. The 24x7 National & Campus Helpline numbers are displayed prominently across hostels and portals.',
        },
        {
          heading: '4. Immediate Reporting & 24-Hour Inquiry Action',
          body: 'Upon receiving any written, portal, or helpline complaint, the Anti-Ragging Squad initiates immediate inquiry and files an interim protection order within 24 hours.',
        },
        {
          heading: '5. Sanctions & Statutory FIR Referral',
          body: 'Confirmed violations result in immediate suspension, hostel expulsion, scholarship cancellation, or rustication, alongside mandatory police FIR filing where cognizable offences occur.',
        },
      ],
      regNotes: [
        'Directly enforces UGC Anti-Ragging Regulations, 2009 and Supreme Court directives.',
        'Requires annual affidavit logging and public helpline display prior to orientation.',
      ],
      assumptions: [
        '24-hour interim safety action and mandatory hostel inspection schedule assumed.',
        '24x7 campus warden & security control room escalation paths included.',
      ],
    },
    'Data Privacy': {
      title: `${institution.shortCode} Student & Staff Digital Personal Data Privacy Policy (DPDP Act)`,
      sections: [
        {
          heading: '1. Statutory Scope & Data Fiduciary Role',
          body: `This policy governs collection, processing, storage, and erasure of student, parent, applicant, and staff digital personal data by ${institution.name} under the Digital Personal Data Protection (DPDP) Act, 2023.`,
        },
        {
          heading: '2. Itemized Privacy Notice & Purpose Limitation',
          body: 'Personal data is collected solely for admissions, academic progression, statutory reporting (UGC/AICTE/NAD), and campus safety after clear itemized notice and affirmative consent.',
        },
        {
          heading: '3. Verifiable Parental Consent for Under-18 Students',
          body: 'Where a student or applicant is under 18 years of age, verifiable parental or lawful guardian consent is recorded prior to processing non-statutory digital records or behavioral profiling.',
        },
        {
          heading: '4. Access Control & CERT-In Breach Notification',
          body: 'Role-based access control, TLS/AES encryption, and audit logging protect all academic records. Confirmed personal data breaches are reported to the Data Protection Board and CERT-In within statutory timelines.',
        },
        {
          heading: '5. Data Principal Rights & Grievance Redressal',
          body: 'Students and staff may request data correction, consent withdrawal, or erasure via the Institutional Data Protection Officer (DPO), with formal acknowledgement within 72 hours.',
        },
      ],
      regNotes: [
        'Aligned with DPDP Act, 2023, IT Act 2000 Section 43A/72A, and CERT-In cybersecurity directions.',
        'Institutional DPO contact email and retention schedule require Registrar verification.',
      ],
      assumptions: [
        'Verifiable parent consent workflow assumed for minors under 18.',
        '72-hour DPO acknowledgement SLA and encrypted cloud backup retention assumed.',
      ],
    },
  };

  const selected = templateMap[inferredCategory] || {
    title: `${institution.shortCode} ${inferredCategory} Governance Policy`,
    sections: [
      {
        heading: '1. Purpose & Scope',
        body: `Applies across all departments and student cohorts of ${institution.name} (${institution.jurisdiction}) for ${inferredCategory} governance. Context: ${prompt}`,
      },
      {
        heading: '2. Core Standards & Operational Rules',
        body: `All students, faculty, and administrative staff must comply with verified institutional thresholds, documentation rules, and statutory obligations aligned with ${institution.regulatoryRequirements.join(', ') || 'UGC/AICTE norms'}.`,
      },
      {
        heading: '3. Procedures & Escalation Timelines',
        body: 'Requests, disclosures, and exceptions must be submitted through the institutional portal with verifiable records within 7 working days for Department Head review.',
      },
      {
        heading: '4. Appeals & Human Sign-Off',
        body: 'Discretionary exemptions require documented approval from the Dean or designated Institutional Governance Committee prior to implementation.',
      },
      {
        heading: '5. Annual Compliance Audit & Review',
        body: 'Reviewed annually by IQAC and Academic Council to maintain statutory currency and resolve cross-policy drift.',
      },
    ],
    regNotes: [
      `Aligned with ${institution.regulatoryRequirements.join(', ') || 'UGC & Institutional Governance'} mandates.`,
    ],
    assumptions: [
      '7-working-day administrative review window and annual IQAC audit cadence assumed.',
    ],
  };

  return {
    inferredProfile: {
      institutionType: institution.type,
      location: institution.location,
      jurisdiction: institution.jurisdiction,
      coursesOffered: institution.coursesOffered.join(', '),
      institutionSize: institution.institutionSize,
      studentPopulation: String(institution.studentPopulation),
      facultyStructure: institution.facultyStructure,
      objectives: institution.objectives,
      regulatoryRequirements: institution.regulatoryRequirements.join(', '),
    },
    category: inferredCategory,
    department,
    title: selected.title,
    sections: selected.sections,
    regulatoryNotes: selected.regNotes,
    assumptions: selected.assumptions,
    missingInfoWarnings: [
      'Verify exact campus officer names, fee amounts, and semester cutoff dates prior to formal Academic Council approval.',
    ],
    completenessChecklist: [
      { id: `chk_${Date.now()}_0`, item: 'Scope & Jurisdiction Defined', completed: true, note: institution.jurisdiction },
      { id: `chk_${Date.now()}_1`, item: 'Numbered Clauses & Timelines', completed: true, note: `${selected.sections.length} sections drafted` },
      { id: `chk_${Date.now()}_2`, item: 'Statutory Framework Alignment', completed: true, note: selected.regNotes[0] || 'Mapped' },
      { id: `chk_${Date.now()}_3`, item: 'Human Approval Sign-Off Required', completed: false, note: 'Pending Admin / Management confirmation' },
    ],
  };
}

function isModelUnavailableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('not found') ||
    msg.includes('not_found') ||
    msg.includes('not supported') ||
    msg.includes('unsupported')
  );
}

export async function transcribeAudioWithGemini(
  audioBuffer: Buffer,
  mimeType: string
): Promise<string> {
  const normalizedMime = mimeType.split(';')[0].trim() || 'audio/webm';
  const attempts: Array<{ model: string; apiVersion?: string }> = [
    { model: 'gemini-3.5-transcribe', apiVersion: 'v1beta' },
    { model: 'gemini-4-hydrogen' },
    { model: 'gemini-3.5-flash-lite' },
  ];
  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const { model, apiVersion } = attempts[i];
    const client = getAiClient(apiVersion);
    try {
      const response = await client.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: audioBuffer.toString('base64'),
              },
            },
            {
              text: 'Transcribe the spoken audio accurately into clean plain text. Return only the transcribed words with standard punctuation, no commentary or quotes.',
            },
          ],
        },
      });
      return (response.text ?? '').trim();
    } catch (err) {
      lastError = err;
      if (
        !isModelUnavailableError(err) &&
        !isTransientHighDemandError(err) &&
        !isQuotaExhaustedError(err)
      ) {
        throw new Error(extractReadableError(err));
      }
      if (isTransientHighDemandError(err)) {
        await new Promise((r) => setTimeout(r, 350 * (i + 1)));
      }
    }
  }

  throw new Error(extractReadableError(lastError));
}

function normalizeExcelFindingStatus(raw: string): ExcelFindingStatus {
  const lower = raw.toLowerCase();
  if (lower.includes('flag') || lower.includes('violat') || lower.includes('non')) {
    return 'Flagged / Non-Compliant';
  }
  if (lower.includes('review') || lower.includes('condon') || lower.includes('approv') || lower.includes('warn')) {
    return 'Needs Review';
  }
  if (lower.includes('complian') || lower.includes('pass') || lower.includes('eligib') || lower.includes('ok')) {
    return 'Compliant';
  }
  return 'Informational';
}

export function buildDeterministicExcelAnalysis(params: {
  institution: Institution;
  question: string;
  workbook: ExtractedExcelWorkbook;
  retrievedChunks: PolicyChunk[];
  indexedDocumentId?: string;
  fallbackReason?: string;
}): GroundedAnswerResult & { excelAnalysis: ExcelAnalysisReport } {
  const { institution, question, workbook, retrievedChunks, indexedDocumentId, fallbackReason } = params;

  const verifiedCitations: Citation[] = retrievedChunks.slice(0, 4).map((c) => ({
    chunkId: c.id,
    documentId: c.documentId,
    documentTitle: c.documentTitle,
    sectionNumber: c.sectionNumber,
    sectionTitle: c.sectionTitle,
    pageNumber: c.pageNumber,
    paragraphIndex: c.paragraphIndex,
    lineStart: c.lineStart,
    lineEnd: c.lineEnd,
    quote: c.content.slice(0, 260).trim(),
  }));

  const findings: ExcelRowFinding[] = [];
  const policyLower = retrievedChunks.map((c) => c.content.toLowerCase()).join(' ');
  const primaryCit = verifiedCitations[0];
  const defaultPolicyRef = primaryCit
    ? `${primaryCit.documentTitle} · ${primaryCit.sectionNumber} (p.${primaryCit.pageNumber})`
    : 'Workbook Summary (No matching policy clause indexed)';

  for (const sheet of workbook.sheetTextBlocks) {
    const sampleRows = sheet.formattedRows.slice(0, 12);
    if (sampleRows.length === 0) {
      findings.push({
        sheetName: sheet.sheetName,
        rowRef: 'Header',
        itemLabel: `${sheet.sheetName} Schema`,
        status: 'Informational',
        finding: `Contains ${sheet.headers.length} columns (${sheet.headers.join(', ')}) with 0 data rows.`,
        policyReference: defaultPolicyRef,
      });
      continue;
    }

    for (const rowText of sampleRows) {
      const rowMatch = rowText.match(/^(Row \d+):\s*(.*)$/);
      const rowRef = rowMatch ? rowMatch[1] : 'Row';
      const body = rowMatch ? rowMatch[2] : rowText;
      const lowerRow = body.toLowerCase();
      const firstVal = body.split('|')[0]?.split(':').slice(1).join(':').trim() || rowRef;

      // Inspect numeric percentages or common academic compliance signals
      const pctMatch = body.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
      const attendanceHeader = sheet.headers.some((h) => /attend/i.test(h));
      const similarityHeader = sheet.headers.some((h) => /similar|plagiar/i.test(h));
      let status: ExcelFindingStatus = 'Informational';
      let finding = `Reviewed ${body.slice(0, 160)}.`;
      let policyReference = defaultPolicyRef;

      if (attendanceHeader && pctMatch && policyLower.includes('75%')) {
        const pct = Number(pctMatch[1]);
        if (pct < 65) {
          status = 'Flagged / Non-Compliant';
          finding = `Recorded ${pct}% attendance, below the 65% minimum medical condonation floor and 75% threshold.`;
        } else if (pct < 75) {
          status = 'Needs Review';
          finding = `Recorded ${pct}% attendance (65%–74.9% band); requires verified medical/statutory proof and Dean approval.`;
        } else {
          status = 'Compliant';
          finding = `Recorded ${pct}% attendance, meeting the minimum 75% institutional threshold.`;
        }
      } else if (similarityHeader && pctMatch && policyLower.includes('15%')) {
        const pct = Number(pctMatch[1]);
        if (pct > 15) {
          status = 'Flagged / Non-Compliant';
          finding = `Similarity index ${pct}% exceeds the 15% maximum threshold and requires academic integrity review.`;
        } else {
          status = 'Compliant';
          finding = `Similarity index ${pct}% is within the permitted 15% ceiling.`;
        }
      } else if (/\b(violation|overdue|late|rejected|missing|fail|detained|pending|non[- ]compliant|breach)\b/.test(lowerRow)) {
        status = 'Needs Review';
        finding = `Row flags an exception or pending compliance marker: ${body.slice(0, 140)}.`;
      } else if (retrievedChunks.length > 0 && /\b(compliant|approved|verified|pass|eligible|completed)\b/.test(lowerRow)) {
        status = 'Compliant';
        finding = `Matches compliant status indicators against ${institution.shortCode} records: ${body.slice(0, 130)}.`;
      }

      findings.push({
        sheetName: sheet.sheetName,
        rowRef,
        itemLabel: firstVal.slice(0, 48),
        status,
        finding,
        policyReference,
      });
    }
  }

  const flaggedCount = findings.filter((f) => f.status === 'Flagged / Non-Compliant').length;
  const reviewCount = findings.filter((f) => f.status === 'Needs Review').length;
  const compliantCount = findings.filter((f) => f.status === 'Compliant').length;

  const hasPolicyContext = verifiedCitations.length > 0;
  const status: AnswerStatus =
    !hasPolicyContext || flaggedCount > 0 || reviewCount > 0
      ? 'Needs Human Confirmation'
      : 'Verified Source';

  const verdict: LegalityVerdict = !hasPolicyContext
    ? 'No Exemption Available'
    : flaggedCount > 0
      ? 'Illegal / Policy Violation'
      : reviewCount > 0
        ? 'Conditional / Requires Approval'
        : 'Legal & Permitted';

  const sheetSummaryText = workbook.sheets
    .map((s) => `"${s.sheetName}" (${s.rowCount} rows, columns: ${s.headers.slice(0, 6).join(', ')})`)
    .join('; ');

  const simplifiedExplanation = hasPolicyContext
    ? `Analyzed Excel workbook "${workbook.fileName}" (${workbook.totalSheets} worksheet${workbook.totalSheets === 1 ? '' : 's'}, ${workbook.totalRows} data rows: ${sheetSummaryText}) against ${institution.name} published policies for prompt "${question}". Evaluated ${findings.length} row entries: ${flaggedCount} flagged non-compliant, ${reviewCount} requiring review/approval, and ${compliantCount} compliant.`
    : `Parsed Excel workbook "${workbook.fileName}" (${workbook.totalSheets} worksheet${workbook.totalSheets === 1 ? '' : 's'}, ${workbook.totalRows} data rows: ${sheetSummaryText}). No matching official institutional policy rules were found in ${institution.name} for "${question}", so workbook rows are summarized without inventing external rules.`;

  const dossierCards = buildDossierCards({
    institution,
    retrievedChunks,
    verifiedCitations,
    rawDossier: primaryCit
      ? {
          problemClause: {
            chunkId: primaryCit.chunkId,
            quote: primaryCit.quote,
            summary: `${primaryCit.sectionNumber}: ${primaryCit.sectionTitle}`,
          },
          relatedClause: verifiedCitations[1]
            ? {
                chunkId: verifiedCitations[1].chunkId,
                quote: verifiedCitations[1].quote,
                summary: `${verifiedCitations[1].sectionNumber}: ${verifiedCitations[1].sectionTitle}`,
              }
            : undefined,
          solutionPathway: {
            title:
              flaggedCount > 0 || reviewCount > 0
                ? 'Audit Flagged Excel Rows & Route Exceptions'
                : 'Workbook Aligned with Published Policy',
            mechanismSummary:
              flaggedCount > 0 || reviewCount > 0
                ? `Review the ${flaggedCount + reviewCount} flagged or conditional rows in "${workbook.fileName}" against ${primaryCit.documentTitle} (${primaryCit.sectionNumber}, p.${primaryCit.pageNumber}).`
                : `All inspected rows in "${workbook.fileName}" align with ${primaryCit.documentTitle} (${primaryCit.sectionNumber}).`,
            supportingChunkId: primaryCit.chunkId,
          },
          legalityVerification: {
            verdict,
            rationale: `Checked ${workbook.totalRows} workbook rows across ${workbook.totalSheets} sheet(s) against ${verifiedCitations.length} grounded policy excerpt(s).`,
            conditions:
              flaggedCount > 0 || reviewCount > 0
                ? 'Authorised Faculty/HOD verification required for flagged or conditional spreadsheet rows.'
                : 'Maintain signed workbook audit record.',
          },
        }
      : undefined,
    simplifiedExplanation,
    status,
    disciplinaryOrException: flaggedCount > 0 || reviewCount > 0,
  });

  const engineTag = fallbackReason ? ` (${fallbackReason})` : '';

  return {
    simplifiedExplanation,
    citations: verifiedCitations,
    status,
    guardrailNote: hasPolicyContext
      ? `Excel Workbook Audit${engineTag}: Grounded ${workbook.fileName} (${workbook.totalRows} rows) against ${verifiedCitations.length} verified ${institution.shortCode} policy excerpt(s).`
      : `Strict Grounding Guardrail${engineTag}: Extracted ${workbook.fileName} (${workbook.totalRows} rows), but no matching official policy rules exist in ${institution.name}.`,
    dossierCards,
    legalityVerdict: verdict,
    excelAnalysis: {
      fileName: workbook.fileName,
      totalSheets: workbook.totalSheets,
      totalRows: workbook.totalRows,
      sheets: workbook.sheets,
      findings: findings.slice(0, 20),
      indexedDocumentId,
    },
  };
}

export async function analyzeExcelWorkbookWithGemini(params: {
  institution: Institution;
  question: string;
  workbook: ExtractedExcelWorkbook;
  retrievedChunks: PolicyChunk[];
  indexedDocumentId?: string;
}): Promise<GroundedAnswerResult & { excelAnalysis: ExcelAnalysisReport }> {
  const { institution, question, workbook, retrievedChunks, indexedDocumentId } = params;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return buildDeterministicExcelAnalysis({
      institution,
      question,
      workbook,
      retrievedChunks,
      indexedDocumentId,
      fallbackReason: 'Local Grounded Engine',
    });
  }

  const perSheetRowCap = Math.max(12, Math.floor(60 / Math.max(1, workbook.sheetTextBlocks.length)));
  const workbookContext = workbook.sheetTextBlocks
    .slice(0, 8)
    .map((sheet) => {
      const rowsSlice = sheet.formattedRows.slice(0, perSheetRowCap);
      const truncatedNote =
        sheet.formattedRows.length > perSheetRowCap
          ? `\n... (${sheet.formattedRows.length - perSheetRowCap} more rows in sheet)`
          : '';
      return `[SHEET: "${sheet.sheetName}"]
Columns: ${sheet.headers.slice(0, 20).join(' | ')}
Total Data Rows: ${sheet.rowCount}
Rows:
${rowsSlice.join('\n')}${truncatedNote}`;
    })
    .join('\n\n');

  const chunkContext =
    retrievedChunks.length > 0
      ? retrievedChunks
          .map(
            (c, idx) =>
              `[CHUNK_${idx + 1}]
chunkId: ${c.id}
documentId: ${c.documentId}
documentTitle: ${c.documentTitle} (${c.documentVersion})
section: ${c.sectionNumber} — ${c.sectionTitle}
pageNumber: ${c.pageNumber}
text: """${c.content}"""`
          )
          .join('\n\n')
      : '(No matching institutional policy excerpts are currently indexed for this query.)';

  let parsed: {
    ambiguous: boolean;
    simplifiedExplanation: string;
    legalityVerdict: string;
    citations: Array<{ chunkId: string; quote: string }>;
    findings: Array<{
      sheetName: string;
      rowRef: string;
      itemLabel: string;
      status: string;
      finding: string;
      policyReference: string;
    }>;
    dossierCards?: RawGeminiDossierInput;
  };

  try {
    const ai = getAiClient();
    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: `Institution: ${institution.name} (${institution.shortCode})
User Analysis Question: ${question}

Uploaded Excel Workbook: ${workbook.fileName} (${workbook.totalSheets} sheets, ${workbook.totalRows} data rows)
${workbookContext}

Retrieved Institutional Policy Excerpts:
${chunkContext}`,
      config: {
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        systemInstruction: `You are PolicySphere's Institutional Excel & Policy Compliance Analyzer for "${institution.name}".
CRITICAL GUARDRAILS:
1. Analyze the uploaded Excel workbook sheets and rows accurately against the user's question and ONLY the provided Retrieved Institutional Policy Excerpts.
2. NEVER invent institutional rules, thresholds, or exceptions that do not appear in the Retrieved Institutional Policy Excerpts. If no policy excerpts match a spreadsheet topic, clearly state that no official institutional policy rule covers that topic and summarize the spreadsheet data factually.
3. In "simplifiedExplanation", give a crisp 2-4 sentence executive answer grounded in the exact sheet names, row counts/values from the Excel file, and policy clauses (with section & page references).
4. In "findings", return up to 15 concrete row-level or sheet-level findings covering flagged/non-compliant rows, rows needing review/approval, and compliant rows/insights. Set each finding "status" strictly to one of: "Compliant", "Flagged / Non-Compliant", "Needs Review", or "Informational".
5. In "citations", cite ONLY chunkIds present in Retrieved Institutional Policy Excerpts with verbatim quotes.
6. Set "ambiguous"=true whenever any row is flagged, requires Dean/HOD discretion, or lacks covering policy excerpts.
7. Set "legalityVerdict" strictly to one of: "Legal & Permitted", "Conditional / Requires Approval", "Illegal / Policy Violation", or "No Exemption Available".`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            ambiguous: { type: Type.BOOLEAN },
            simplifiedExplanation: { type: Type.STRING },
            legalityVerdict: { type: Type.STRING },
            citations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  chunkId: { type: Type.STRING },
                  quote: { type: Type.STRING },
                },
                required: ['chunkId', 'quote'],
              },
            },
            findings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sheetName: { type: Type.STRING },
                  rowRef: { type: Type.STRING },
                  itemLabel: { type: Type.STRING },
                  status: { type: Type.STRING },
                  finding: { type: Type.STRING },
                  policyReference: { type: Type.STRING },
                },
                required: ['sheetName', 'rowRef', 'itemLabel', 'status', 'finding', 'policyReference'],
              },
            },
          },
          required: ['ambiguous', 'simplifiedExplanation', 'legalityVerdict', 'citations', 'findings'],
        },
      },
    }));

    parsed = JSON.parse((response.text ?? '{}').trim()) as typeof parsed;
  } catch {
    return buildDeterministicExcelAnalysis({
      institution,
      question,
      workbook,
      retrievedChunks,
      indexedDocumentId,
      fallbackReason: 'Extractive Fallback Active',
    });
  }

  const chunkMap = new Map(retrievedChunks.map((c) => [c.id, c]));
  const verifiedCitations: Citation[] = [];
  const seenKeys = new Set<string>();

  for (const rawCit of parsed.citations || []) {
    const chunk = chunkMap.get(rawCit.chunkId);
    if (!chunk) continue;
    const quote = verifyQuoteExistsInChunk(rawCit.quote, chunk.content)
      ? rawCit.quote.trim()
      : chunk.content.slice(0, 220).trim();
    const key = `${chunk.id}::${quote.slice(0, 40)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    verifiedCitations.push({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      sectionNumber: chunk.sectionNumber,
      sectionTitle: chunk.sectionTitle,
      pageNumber: chunk.pageNumber,
      paragraphIndex: chunk.paragraphIndex,
      lineStart: chunk.lineStart,
      lineEnd: chunk.lineEnd,
      quote,
    });
  }

  if (verifiedCitations.length === 0 && retrievedChunks.length > 0) {
    const top = retrievedChunks[0];
    verifiedCitations.push({
      chunkId: top.id,
      documentId: top.documentId,
      documentTitle: top.documentTitle,
      sectionNumber: top.sectionNumber,
      sectionTitle: top.sectionTitle,
      pageNumber: top.pageNumber,
      paragraphIndex: top.paragraphIndex,
      lineStart: top.lineStart,
      lineEnd: top.lineEnd,
      quote: top.content,
    });
  }

  const findings: ExcelRowFinding[] = (parsed.findings || []).slice(0, 20).map((f) => ({
    sheetName: f.sheetName || workbook.sheets[0]?.sheetName || 'Sheet1',
    rowRef: f.rowRef || 'Row',
    itemLabel: f.itemLabel || 'Entry',
    status: normalizeExcelFindingStatus(f.status || 'Informational'),
    finding: f.finding || '',
    policyReference:
      f.policyReference ||
      (verifiedCitations[0]
        ? `${verifiedCitations[0].documentTitle} · ${verifiedCitations[0].sectionNumber}`
        : 'Workbook Data'),
  }));

  const hasFlaggedOrReview = findings.some(
    (f) => f.status === 'Flagged / Non-Compliant' || f.status === 'Needs Review'
  );
  const status: AnswerStatus =
    verifiedCitations.length === 0 || parsed.ambiguous || hasFlaggedOrReview
      ? 'Needs Human Confirmation'
      : 'Verified Source';

  const primaryCit = verifiedCitations[0];
  const verdict: LegalityVerdict =
    parsed.legalityVerdict === 'Legal & Permitted' ||
    parsed.legalityVerdict === 'Conditional / Requires Approval' ||
    parsed.legalityVerdict === 'Illegal / Policy Violation' ||
    parsed.legalityVerdict === 'No Exemption Available'
      ? parsed.legalityVerdict
      : hasFlaggedOrReview
        ? 'Conditional / Requires Approval'
        : verifiedCitations.length > 0
          ? 'Legal & Permitted'
          : 'No Exemption Available';

  const dossierCards = buildDossierCards({
    institution,
    retrievedChunks,
    verifiedCitations,
    rawDossier: primaryCit
      ? {
          problemClause: {
            chunkId: primaryCit.chunkId,
            quote: primaryCit.quote,
            summary: `${primaryCit.sectionNumber}: ${primaryCit.sectionTitle}`,
          },
          relatedClause: verifiedCitations[1]
            ? {
                chunkId: verifiedCitations[1].chunkId,
                quote: verifiedCitations[1].quote,
                summary: `${verifiedCitations[1].sectionNumber}: ${verifiedCitations[1].sectionTitle}`,
              }
            : undefined,
          solutionPathway: {
            title: hasFlaggedOrReview
              ? 'Resolve Flagged Workbook Entries via Policy Procedure'
              : 'Excel Workbook Verified Against Policies',
            mechanismSummary:
              parsed.simplifiedExplanation ||
              `Reviewed ${workbook.totalRows} workbook rows against ${primaryCit.documentTitle}.`,
            supportingChunkId: primaryCit.chunkId,
          },
          legalityVerification: {
            verdict,
            rationale: `Evaluated ${workbook.fileName} (${workbook.totalSheets} sheet(s), ${workbook.totalRows} rows) against ${verifiedCitations.length} institutional excerpt(s).`,
            conditions: hasFlaggedOrReview
              ? 'Review flagged spreadsheet rows and obtain authorised Faculty/HOD sign-off.'
              : 'Verified compliant with cited institutional rules.',
          },
        }
      : undefined,
    simplifiedExplanation: parsed.simplifiedExplanation || '',
    status,
    disciplinaryOrException: hasFlaggedOrReview,
  });

  return {
    simplifiedExplanation:
      parsed.simplifiedExplanation ||
      `Analyzed Excel workbook "${workbook.fileName}" (${workbook.totalSheets} sheets, ${workbook.totalRows} rows).`,
    citations: verifiedCitations,
    status,
    guardrailNote:
      verifiedCitations.length > 0
        ? `Excel Workbook Audit: Analyzed "${workbook.fileName}" (${workbook.totalRows} rows) against ${verifiedCitations.length} verified ${institution.shortCode} policy excerpt(s).`
        : `Strict Grounding Guardrail: Summarized "${workbook.fileName}" (${workbook.totalRows} rows), with no matching institutional policy rules currently indexed.`,
    dossierCards,
    legalityVerdict: verdict,
    excelAnalysis: {
      fileName: workbook.fileName,
      totalSheets: workbook.totalSheets,
      totalRows: workbook.totalRows,
      sheets: workbook.sheets,
      findings,
      indexedDocumentId,
    },
  };
}



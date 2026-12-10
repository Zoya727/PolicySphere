import type { PolicyChunk } from '../src/types/policy.ts';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'shall',
  'should', 'can', 'could', 'may', 'might', 'must', 'of', 'in', 'to',
  'for', 'with', 'on', 'at', 'from', 'by', 'about', 'as', 'into',
  'like', 'through', 'after', 'over', 'between', 'out', 'against',
  'during', 'without', 'before', 'under', 'around', 'among', 'and',
  'or', 'but', 'if', 'while', 'what', 'which', 'who', 'whom', 'this',
  'that', 'these', 'those', 'my', 'your', 'our', 'their', 'me', 'i',
  'we', 'you', 'they', 'it', 'how', 'when', 'where', 'why',
]);

const SYNONYMS: Record<string, string[]> = {
  attendance: ['absent', 'absence', 'present', 'leave', 'condonation', 'shortage', '75'],
  exam: ['examination', 'examinations', 'test', 'midterm', 'endsem', 'admit', 'revaluation', 'makeup', 'grade'],
  examination: ['exam', 'examinations', 'test', 'admit', 'revaluation', 'makeup', 'passing'],
  plagiarism: ['cheating', 'copying', 'integrity', 'similarity', 'turnitin', 'ai', 'fabrication', 'dishonesty'],
  cheating: ['plagiarism', 'unfair', 'integrity', 'misconduct', 'malpractice'],
  project: ['capstone', 'submission', 'deliverable', 'milestone', 'late', 'team'],
  ragging: ['bullying', 'harassment', 'hazing', 'antiragging', 'anti-ragging'],
  grievance: ['complaint', 'ombudsman', 'redressal', 'appeal', 'dispute'],
  medical: ['illness', 'hospital', 'doctor', 'certificate', 'sick', 'condonation'],
  late: ['deadline', 'penalty', 'extension', 'delay', 'overdue'],
};

const DOMAIN_BOILERPLATE_WORDS = new Set([
  'policy', 'policies', 'rule', 'rules', 'regulation', 'regulations',
  'guideline', 'guidelines', 'code', 'codes', 'university', 'college',
  'campus', 'institute', 'institution', 'institutional', 'student', 'students',
  'academic', 'semester', 'allowed', 'permitted', 'require', 'required',
  'official', 'document', 'documents', 'available', 'itm', 'apex', 'tech',
  'school', 'future', 'tell', 'explain', 'please', 'question', 'happens',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function extractDomainTokens(text: string): string[] {
  return tokenize(text).filter((t) => !DOMAIN_BOILERPLATE_WORDS.has(t));
}

function expandTokens(tokens: string[]): string[] {
  const expanded = new Set<string>(tokens);
  for (const t of tokens) {
    const syns = SYNONYMS[t];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return Array.from(expanded);
}

export interface ScoredChunk {
  chunk: PolicyChunk;
  score: number;
}

/**
 * Checks whether a query has genuine domain-specific term overlap with the candidate chunks
 * (ignoring generic words like "policy", "student", "campus", "university").
 */
export function hasStrongDomainOverlap(query: string, chunks: PolicyChunk[]): boolean {
  if (chunks.length === 0) return false;
  const domainTokens = Array.from(new Set(extractDomainTokens(query)));
  if (domainTokens.length === 0) return false;

  const chunkCorpusTokens = new Set<string>();
  for (const c of chunks) {
    const combined = `${c.documentTitle} ${c.category} ${c.sectionTitle} ${c.content}`;
    for (const tok of tokenize(combined)) {
      chunkCorpusTokens.add(tok);
    }
  }

  let matchedCount = 0;
  for (const dt of domainTokens) {
    if (chunkCorpusTokens.has(dt)) {
      matchedCount += 1;
      continue;
    }
    const syns = SYNONYMS[dt] || [];
    if (syns.some((s) => chunkCorpusTokens.has(s))) {
      matchedCount += 0.85;
    }
  }

  if (domainTokens.length === 1) {
    return matchedCount >= 0.85;
  }
  if (domainTokens.length === 2) {
    return matchedCount >= 1.0;
  }
  return matchedCount >= 1.7 && matchedCount / domainTokens.length >= 0.25;
}

/**
 * Strictly scopes retrieval to `institutionId` BEFORE scoring.
 * Never returns chunks belonging to another institution.
 */
export function retrieveScopedChunks(params: {
  allChunks: PolicyChunk[];
  institutionId: string;
  query: string;
  categoryFilter?: string;
  limit?: number;
}): ScoredChunk[] {
  const { allChunks, institutionId, query, categoryFilter, limit = 8 } = params;

  const tenantChunks = allChunks.filter((c) => {
    if (c.institutionId !== institutionId) return false;
    if (categoryFilter && categoryFilter !== 'All' && c.category !== categoryFilter) {
      return false;
    }
    return true;
  });

  if (tenantChunks.length === 0) return [];

  const baseTokens = tokenize(query);
  const domainTokens = extractDomainTokens(query);
  if (baseTokens.length === 0) {
    return tenantChunks.slice(0, limit).map((chunk) => ({ chunk, score: 0.1 }));
  }

  const expandedTokens = expandTokens(baseTokens);
  const queryLower = query.toLowerCase();

  // Compute document frequency across tenant chunks
  const df = new Map<string, number>();
  const tokenizedChunks = tenantChunks.map((chunk) => {
    const combined = `${chunk.documentTitle} ${chunk.category} ${chunk.sectionTitle} ${chunk.content}`;
    const tokens = tokenize(combined);
    const unique = new Set(tokens);
    for (const u of unique) {
      df.set(u, (df.get(u) || 0) + 1);
    }
    return { chunk, tokens, unique, lower: combined.toLowerCase() };
  });

  const N = tenantChunks.length;
  const scored: ScoredChunk[] = [];

  for (const item of tokenizedChunks) {
    let score = 0;
    let domainMatches = 0;
    const titleLower = `${item.chunk.documentTitle} ${item.chunk.sectionTitle} ${item.chunk.category}`.toLowerCase();

    for (const tok of baseTokens) {
      const isDomain = !DOMAIN_BOILERPLATE_WORDS.has(tok);
      const weightMultiplier = isDomain ? 2.4 : 0.35;
      if (item.unique.has(tok)) {
        const docFreq = df.get(tok) || 1;
        const idf = Math.log(1 + (N + 1) / (docFreq + 0.5));
        const tf = item.tokens.filter((t) => t === tok).length;
        score += (1 + Math.log(tf)) * idf * weightMultiplier;
        if (isDomain) domainMatches += 1;
      }
      if (titleLower.includes(tok) && isDomain) {
        score += 2.0;
      }
    }

    for (const syn of expandedTokens) {
      const isDomain = !DOMAIN_BOILERPLATE_WORDS.has(syn);
      if (!baseTokens.includes(syn) && item.unique.has(syn)) {
        score += isDomain ? 1.1 : 0.2;
        if (isDomain) domainMatches += 0.5;
      }
    }

    // Exact phrase / bigram boost
    for (let i = 0; i < baseTokens.length - 1; i++) {
      const bigram = `${baseTokens[i]} ${baseTokens[i + 1]}`;
      if (item.lower.includes(bigram)) {
        score += 3.5;
      }
    }

    // Numeric / percentage match boost (e.g. 75%, 40%, 65%)
    const numMatches = queryLower.match(/\b\d+%?\b/g);
    if (numMatches) {
      for (const n of numMatches) {
        if (item.lower.includes(n)) {
          score += 2.5;
          domainMatches += 1;
        }
      }
    }

    // Require at least some domain-specific relevance when the query contains domain terms
    if ((domainTokens.length === 0 || domainMatches >= 0.5) && score > 0.6) {
      scored.push({ chunk: item.chunk, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/**
 * Retrieves top relevant chunks plus supplementary cross-policy exception/remedy chunks
 * strictly within the active `institutionId` so Gemini can discover Card 2 (Related Clause)
 * and Card 3 (Solution via other clauses) across institutional documents.
 */
export function retrieveDossierContextChunks(params: {
  allChunks: PolicyChunk[];
  institutionId: string;
  query: string;
  categoryFilter?: string;
  limit?: number;
}): ScoredChunk[] {
  const { allChunks, institutionId, query, categoryFilter, limit = 6 } = params;
  const primary = retrieveScopedChunks({
    allChunks,
    institutionId,
    query,
    categoryFilter,
    limit,
  });

  if (primary.length === 0) {
    return primary;
  }

  const seenIds = new Set(primary.map((s) => s.chunk.id));
  // Always look across ALL categories in the same tenant for related relief / appeal / make-up / exception clauses
  const crossPolicyPool = retrieveScopedChunks({
    allChunks,
    institutionId,
    query: `${query} condonation exception appeal makeup extension declaration permission approval`,
    categoryFilter: 'All',
    limit: 6,
  });

  const merged = [...primary];
  for (const cand of crossPolicyPool) {
    if (seenIds.has(cand.chunk.id)) continue;
    seenIds.add(cand.chunk.id);
    merged.push(cand);
    if (merged.length >= limit + 2) break;
  }
  return merged;
}

/**
 * Flags disciplinary, sanction, expulsion, waiver, or medical/special exception queries
 * so human confirmation guardrails are always surfaced.
 */
export function isDisciplinaryOrExceptionQuery(query: string): boolean {
  const q = query.toLowerCase();
  const patterns = [
    /\bexpel(?:led|ling|sion)?\b/,
    /\bsuspend(?:ed|ing|sion)?\b/,
    /\bdisciplin(?:e|ary)\b/,
    /\bpunish(?:ment)?\b/,
    /\bpenalt(?:y|ies)\b/,
    /\bwaive(?:r|d)?\b/,
    /\bexception(?:s)?\b/,
    /\bexempt(?:ion|ed)?\b/,
    /\bappeal(?:s|ing)?\b/,
    /\bcondon(?:ation|e)\b/,
    /\bmedical\s+emergency\b/,
    /\bragging\b/,
    /\bunfair\s+means\b/,
    /\bspecial\s+permission\b/,
    /\bcase[- ]by[- ]case\b/,
  ];
  return patterns.some((re) => re.test(q));
}

export function verifyQuoteExistsInChunk(quote: string, chunkContent: string): boolean {
  const cleanQuote = quote.replace(/\s+/g, ' ').trim().toLowerCase();
  const cleanChunk = chunkContent.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!cleanQuote) return false;
  if (cleanChunk.includes(cleanQuote)) return true;

  // Check if at least 70% of content words from quote appear in chunk
  const quoteTokens = tokenize(cleanQuote);
  if (quoteTokens.length === 0) return false;
  const chunkTokens = new Set(tokenize(cleanChunk));
  const matched = quoteTokens.filter((t) => chunkTokens.has(t)).length;
  return matched / quoteTokens.length >= 0.7;
}

import type { PolicyPage } from '../types/policy';

/**
 * Splits a policy paragraph deterministically into ~88-character display lines
 * so line numbers computed by the indexer always align 1:1 with Policy Reader lines.
 */
export function splitParagraphIntoLines(text: string, maxChars = 88): string[] {
  const normalized = (text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const words = normalized.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface NumberedPolicyLine {
  lineNumber: number;
  text: string;
}

export interface ParagraphLineRange {
  paragraphIndex: number;
  lineStart: number;
  lineEnd: number;
  lines: NumberedPolicyLine[];
}

/**
 * Computes deterministic 1-indexed page-scoped line numbers for every paragraph on a page.
 */
export function computePageParagraphLineRanges(
  paragraphs: PolicyPage['paragraphs']
): ParagraphLineRange[] {
  let cursor = 1;
  return paragraphs.map((para) => {
    const rawLines = splitParagraphIntoLines(para.text);
    const lines: NumberedPolicyLine[] = rawLines.map((lineText) => ({
      lineNumber: cursor++,
      text: lineText,
    }));
    const lineStart = lines[0]?.lineNumber ?? cursor;
    const lineEnd = lines[lines.length - 1]?.lineNumber ?? lineStart;
    return {
      paragraphIndex: para.paragraphIndex,
      lineStart,
      lineEnd,
      lines,
    };
  });
}

export function formatLineRange(lineStart?: number, lineEnd?: number): string {
  if (typeof lineStart !== 'number') return 'Line 1';
  if (typeof lineEnd !== 'number' || lineEnd <= lineStart) {
    return `Line ${lineStart}`;
  }
  return `Lines ${lineStart}–${lineEnd}`;
}

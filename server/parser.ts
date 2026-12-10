import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { computePageParagraphLineRanges } from '../src/lib/lineNumbers.ts';
import type {
  ExcelSheetSummary,
  PolicyCategory,
  PolicyChunk,
  PolicyDocument,
  PolicyPage,
  PolicyParagraph,
  PolicySection,
} from '../src/types/policy.ts';

export interface ParsedDocumentResult {
  pages: PolicyPage[];
  sections: PolicySection[];
  chunks: PolicyChunk[];
}

const SUPPORTED_EXTENSIONS = new Set(['pdf', 'docx', 'txt', 'xlsx', 'xls']);

export function getFileExtension(fileName: string): string {
  const parts = fileName.toLowerCase().trim().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function isSupportedFileType(
  fileName: string
): fileName is `${string}.${'pdf' | 'docx' | 'txt' | 'xlsx' | 'xls'}` {
  return SUPPORTED_EXTENSIONS.has(getFileExtension(fileName));
}

function detectHeading(line: string): { sectionNumber: string; sectionTitle: string } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 110) return null;

  // Markdown heading: # 1.2 Title or ## Section Title
  const mdMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
  if (mdMatch) {
    const body = mdMatch[1].trim();
    const numSplit = body.match(/^(\d+(?:\.\d+)*|[IVX]+)\s*[:.)-]?\s+(.+)$/i);
    if (numSplit) {
      return { sectionNumber: numSplit[1], sectionTitle: numSplit[2].trim() };
    }
    return { sectionNumber: 'Section', sectionTitle: body };
  }

  // Numbered heading: "1. Attendance Requirements" or "2.3 Medical Condonation" or "Section 4: Appeals"
  const secMatch = trimmed.match(/^(?:Section|Article|Clause|Chapter)\s+(\d+(?:\.\d+)*|[IVX]+)\s*[:.\-–—]?\s+([A-Z].{2,90})$/i);
  if (secMatch) {
    return { sectionNumber: `Section ${secMatch[1]}`, sectionTitle: secMatch[2].trim() };
  }

  const numMatch = trimmed.match(/^(\d+(?:\.\d+)*)\.?\s+([A-Z][A-Za-z0-9\s,&/()\-–—]{2,85})$/);
  if (numMatch && !trimmed.endsWith('.')) {
    return { sectionNumber: `Section ${numMatch[1]}`, sectionTitle: numMatch[2].trim() };
  }

  // Short uppercase heading (at least 2 words, <= 70 chars)
  if (/^[A-Z0-9][A-Z0-9\s,&/\-–—]{4,70}$/.test(trimmed) && /[A-Z]{2,}/.test(trimmed)) {
    return { sectionNumber: 'Section', sectionTitle: toTitleCase(trimmed) };
  }

  return null;
}

function toTitleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function structureTextIntoPagesAndChunks(params: {
  rawPages: Array<{ pageNumber: number; text: string }>;
  institutionId: string;
  documentId: string;
  documentTitle: string;
  documentVersion: string;
  department: string;
  category: PolicyCategory;
}): ParsedDocumentResult {
  const {
    rawPages,
    institutionId,
    documentId,
    documentTitle,
    documentVersion,
    department,
    category,
  } = params;

  const pages: PolicyPage[] = [];
  const sections: PolicySection[] = [];
  const seenSections = new Set<string>();
  const chunks: PolicyChunk[] = [];

  let activeSectionNumber = 'Section 1';
  let activeSectionTitle = 'General Provisions';

  for (const rawPage of rawPages) {
    const normalized = rawPage.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!normalized) continue;

    // Split on double newlines or explicit page/heading boundaries
    const rawBlocks = normalized
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    const paragraphs: PolicyParagraph[] = [];
    let pIndex = 0;

    for (const block of rawBlocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;

      let bufferLines: string[] = [];

      const flushBuffer = () => {
        const joined = bufferLines.join(' ').replace(/\s+/g, ' ').trim();
        bufferLines = [];
        if (!joined || joined.length < 15) return;

        // If paragraph is very long (> 900 chars), split into clean sub-chunks on sentence boundaries
        const subChunks = splitLongParagraph(joined, 750);
        for (const sub of subChunks) {
          const paraIdx = pIndex++;
          paragraphs.push({
            paragraphIndex: paraIdx,
            sectionNumber: activeSectionNumber,
            sectionTitle: activeSectionTitle,
            text: sub,
          });
          chunks.push({
            id: `${documentId}_p${rawPage.pageNumber}_${paraIdx}`,
            institutionId,
            documentId,
            documentTitle,
            documentVersion,
            department,
            category,
            pageNumber: rawPage.pageNumber,
            sectionNumber: activeSectionNumber,
            sectionTitle: activeSectionTitle,
            paragraphIndex: paraIdx,
            content: sub,
          });
        }
      };

      for (const line of lines) {
        const heading = detectHeading(line);
        if (heading) {
          flushBuffer();
          activeSectionNumber = heading.sectionNumber;
          activeSectionTitle = heading.sectionTitle;
          const secKey = `${activeSectionNumber}::${activeSectionTitle}`;
          if (!seenSections.has(secKey)) {
            seenSections.add(secKey);
            sections.push({
              sectionNumber: activeSectionNumber,
              sectionTitle: activeSectionTitle,
              pageNumber: rawPage.pageNumber,
            });
          }
        } else {
          bufferLines.push(line);
        }
      }
      flushBuffer();
    }

    if (paragraphs.length > 0) {
      const ranges = computePageParagraphLineRanges(paragraphs);
      const rangeByIdx = new Map(ranges.map((r) => [r.paragraphIndex, r]));
      for (const p of paragraphs) {
        const range = rangeByIdx.get(p.paragraphIndex);
        if (range) {
          p.lineStart = range.lineStart;
          p.lineEnd = range.lineEnd;
        }
      }
      for (const ch of chunks) {
        if (ch.pageNumber === rawPage.pageNumber) {
          const range = rangeByIdx.get(ch.paragraphIndex);
          if (range) {
            ch.lineStart = range.lineStart;
            ch.lineEnd = range.lineEnd;
          }
        }
      }
      pages.push({
        pageNumber: rawPage.pageNumber,
        paragraphs,
      });
    }
  }

  if (sections.length === 0 && pages.length > 0) {
    sections.push({
      sectionNumber: 'Section 1',
      sectionTitle: 'General Provisions',
      pageNumber: pages[0].pageNumber,
    });
  }

  return { pages, sections, chunks };
}

function splitLongParagraph(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [text];
  const out: string[] = [];
  let current = '';

  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (current && current.length + 1 + trimmed.length > maxLen) {
      out.push(current.trim());
      current = trimmed;
    } else {
      current = current ? `${current} ${trimmed}` : trimmed;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

export interface ExtractedExcelWorkbook {
  fileName: string;
  totalSheets: number;
  totalRows: number;
  sheets: ExcelSheetSummary[];
  sheetTextBlocks: Array<{
    sheetName: string;
    headers: string[];
    rowCount: number;
    formattedRows: string[];
  }>;
  rawPages: Array<{ pageNumber: number; text: string }>;
  combinedText: string;
}

function formatExcelCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    return cell.toISOString().slice(0, 10);
  }
  return String(cell).replace(/\s+/g, ' ').trim();
}

export function extractExcelWorkbookSummary(
  buffer: Buffer,
  fileName: string
): ExtractedExcelWorkbook {
  if (!buffer || buffer.length === 0) {
    throw new Error('The uploaded Excel file is empty (0 bytes). Please upload a valid .xlsx workbook.');
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  } catch {
    throw new Error(`Unable to read "${fileName}" as an Excel workbook. Please verify it is a valid .xlsx or .xls file.`);
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error(`The workbook "${fileName}" contains no worksheets.`);
  }

  const sheets: ExcelSheetSummary[] = [];
  const sheetTextBlocks: ExtractedExcelWorkbook['sheetTextBlocks'] = [];
  const rawPages: Array<{ pageNumber: number; text: string }> = [];
  let totalRows = 0;

  workbook.SheetNames.forEach((sheetName, sheetIdx) => {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) return;

    // Scan actual populated cell keys so sheets with Excel formatting out to XFD1048576 don't OOM or stall
    let minRow = Number.POSITIVE_INFINITY;
    let maxRow = -1;
    let minCol = Number.POSITIVE_INFINITY;
    let maxCol = -1;
    for (const key of Object.keys(worksheet)) {
      if (key.startsWith('!')) continue;
      const cell = worksheet[key] as XLSX.CellObject | undefined;
      if (!cell || cell.v === undefined || cell.v === null || cell.v === '') continue;
      const addr = XLSX.utils.decode_cell(key);
      if (addr.r < minRow) minRow = addr.r;
      if (addr.r > maxRow) maxRow = addr.r;
      if (addr.c < minCol) minCol = addr.c;
      if (addr.c > maxCol) maxCol = addr.c;
    }

    if (maxRow < 0 || maxCol < 0) return;

    const clampedRange: XLSX.Range = {
      s: { r: minRow, c: minCol },
      e: {
        r: Math.min(maxRow, minRow + 2000),
        c: Math.min(maxCol, minCol + 49),
      },
    };

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
      range: clampedRange,
    });

    const cleanedRows = matrix
      .map((row) => (Array.isArray(row) ? row.map(formatExcelCell) : []))
      .filter((row) => row.some((cell) => cell.length > 0));

    if (cleanedRows.length === 0) return;

    const maxCols = Math.max(...cleanedRows.map((r) => r.length), 1);
    const firstRow = cleanedRows[0];
    const hasHeaderCandidate =
      cleanedRows.length >= 2 &&
      firstRow.some((c) => c.length > 0 && /[A-Za-z]/.test(c));

    const headers = Array.from({ length: maxCols }, (_, colIdx) => {
      const h = hasHeaderCandidate ? firstRow[colIdx] : '';
      return h || `Column ${colIdx + 1}`;
    });

    const dataRows = hasHeaderCandidate ? cleanedRows.slice(1) : cleanedRows;
    totalRows += dataRows.length;

    const previewRows = dataRows.slice(0, 8).map((row) =>
      Array.from({ length: maxCols }, (_, colIdx) => row[colIdx] || '—')
    );

    sheets.push({
      sheetName,
      rowCount: dataRows.length,
      columnCount: maxCols,
      headers,
      previewRows,
    });

    const formattedRows = dataRows.map((row, rIdx) => {
      const excelRowNumber = hasHeaderCandidate ? rIdx + 2 : rIdx + 1;
      const pairs = headers
        .map((h, cIdx) => {
          const val = row[cIdx];
          return val ? `${h}: ${val}` : '';
        })
        .filter(Boolean);
      return `Row ${excelRowNumber}: ${pairs.join(' | ')}`;
    });

    sheetTextBlocks.push({
      sheetName,
      headers,
      rowCount: dataRows.length,
      formattedRows,
    });

    // Split large sheets into ~25-row pages so citations & Policy Reader stay crisp
    const rowsPerPage = 25;
    if (formattedRows.length === 0) {
      rawPages.push({
        pageNumber: rawPages.length + 1,
        text: `Section ${sheetIdx + 1}: Worksheet ${sheetName}\nColumns: ${headers.join(', ')}. Header-only worksheet from ${fileName}.`,
      });
    } else {
      for (let start = 0; start < formattedRows.length; start += rowsPerPage) {
        const slice = formattedRows.slice(start, start + rowsPerPage);
        const pageHeading =
          start === 0
            ? `Section ${sheetIdx + 1}: Worksheet ${sheetName}`
            : `Section ${sheetIdx + 1}: Worksheet ${sheetName} (Continued)`;
        const headerSummary = `Worksheet "${sheetName}" columns (${maxCols}): ${headers.join(', ')}. Total data rows: ${dataRows.length}.`;
        const blocks = [pageHeading, headerSummary, ...slice].join('\n\n');
        rawPages.push({
          pageNumber: rawPages.length + 1,
          text: blocks,
        });
      }
    }
  });

  if (sheets.length === 0 || rawPages.length === 0) {
    throw new Error(`No populated rows or cells were found in "${fileName}".`);
  }

  return {
    fileName,
    totalSheets: sheets.length,
    totalRows,
    sheets,
    sheetTextBlocks,
    rawPages,
    combinedText: rawPages.map((p) => p.text).join('\n\n'),
  };
}

export async function extractRawPagesFromBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{
  fileType: 'pdf' | 'docx' | 'txt' | 'xlsx';
  rawPages: Array<{ pageNumber: number; text: string }>;
}> {
  const ext = getFileExtension(fileName);
  if (ext !== 'pdf' && ext !== 'docx' && ext !== 'txt' && ext !== 'xlsx' && ext !== 'xls') {
    throw new Error(
      `Unsupported file format ".${ext || 'unknown'}". Please upload a .pdf, .docx, .txt, or .xlsx document.`
    );
  }
  if (!buffer || buffer.length === 0) {
    throw new Error('The uploaded file is empty (0 bytes). Please upload a valid policy document.');
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const summary = extractExcelWorkbookSummary(buffer, fileName);
    return {
      fileType: 'xlsx',
      rawPages: summary.rawPages,
    };
  }

  if (ext === 'txt') {
    const raw = buffer.toString('utf8').trim();
    if (!raw) {
      throw new Error('The uploaded .txt file contains no readable text.');
    }
    // Support explicit page breaks (\f or "--- Page N ---") or paginate ~2200 chars per page
    if (raw.includes('\f')) {
      const splitPages = raw.split('\f').map((t) => t.trim()).filter(Boolean);
      return {
        fileType: 'txt',
        rawPages: splitPages.map((text, idx) => ({ pageNumber: idx + 1, text })),
      };
    }
    const pageMarkerRegex = /(?:^|\n)---\s*Page\s+\d+\s*---\s*(?:\n|$)/gi;
    if (pageMarkerRegex.test(raw)) {
      const splitPages = raw.split(pageMarkerRegex).map((t) => t.trim()).filter(Boolean);
      return {
        fileType: 'txt',
        rawPages: splitPages.map((text, idx) => ({ pageNumber: idx + 1, text })),
      };
    }
    return {
      fileType: 'txt',
      rawPages: paginatePlainText(raw, 2200),
    };
  }

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const raw = (result.value || '').trim();
    if (!raw) {
      throw new Error('No extractable text was found inside the .docx document.');
    }
    return {
      fileType: 'docx',
      rawPages: paginatePlainText(raw, 2200),
    };
  }

  // PDF extraction using pdfjs-dist legacy build
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const uint8 = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data: uint8,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdfDoc = await loadingTask.promise;
  const rawPages: Array<{ pageNumber: number; text: string }> = [];

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      const y = Array.isArray(item.transform) ? item.transform[5] : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = str;
      } else {
        currentLine = currentLine ? `${currentLine} ${str}` : str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const pageText = lines.join('\n').trim();
    if (pageText) {
      rawPages.push({ pageNumber: pageNum, text: pageText });
    }
  }

  if (rawPages.length === 0) {
    throw new Error('No readable text could be extracted from this PDF (scanned image-only PDFs require OCR first).');
  }

  return { fileType: 'pdf', rawPages };
}

function paginatePlainText(text: string, approxCharsPerPage: number): Array<{ pageNumber: number; text: string }> {
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const pages: Array<{ pageNumber: number; text: string }> = [];
  let currentBlocks: string[] = [];
  let currentLen = 0;

  for (const block of blocks) {
    if (currentLen > 0 && currentLen + block.length > approxCharsPerPage) {
      pages.push({
        pageNumber: pages.length + 1,
        text: currentBlocks.join('\n\n'),
      });
      currentBlocks = [block];
      currentLen = block.length;
    } else {
      currentBlocks.push(block);
      currentLen += block.length + 2;
    }
  }
  if (currentBlocks.length > 0) {
    pages.push({
      pageNumber: pages.length + 1,
      text: currentBlocks.join('\n\n'),
    });
  }
  return pages;
}

export async function parsePolicyDocumentBuffer(params: {
  buffer: Buffer;
  fileName: string;
  institutionId: string;
  documentId: string;
  documentTitle: string;
  documentVersion: string;
  department: string;
  category: PolicyCategory;
}): Promise<{ fileType: 'pdf' | 'docx' | 'txt' | 'xlsx'; parsed: ParsedDocumentResult; document: Omit<PolicyDocument, 'uploadedBy' | 'uploadedAt' | 'effectiveDate' | 'reviewDueDate' | 'status'> }> {
  const { fileType, rawPages } = await extractRawPagesFromBuffer(params.buffer, params.fileName);
  const parsed = structureTextIntoPagesAndChunks({
    rawPages,
    institutionId: params.institutionId,
    documentId: params.documentId,
    documentTitle: params.documentTitle,
    documentVersion: params.documentVersion,
    department: params.department,
    category: params.category,
  });

  if (parsed.chunks.length === 0) {
    throw new Error('Document parsed cleanly, but no policy paragraphs of sufficient length were detected.');
  }

  return {
    fileType,
    parsed,
    document: {
      id: params.documentId,
      institutionId: params.institutionId,
      title: params.documentTitle,
      fileName: params.fileName,
      fileType,
      department: params.department,
      category: params.category,
      version: params.documentVersion,
      pages: parsed.pages,
      sections: parsed.sections,
    },
  };
}

const CATEGORY_KEYWORDS: Record<PolicyCategory, string[]> = {
  Admissions: ['admission', 'admissions', 'intake', 'eligibility', 'enrollment', 'enrolment', 'merit list', 'counseling', 'seat'],
  Attendance: ['attendance', 'absent', 'condonation', 'medical leave', 'shortage', '75%', 'lecture', 'detention'],
  Examinations: ['examination', 'exam', 're-evaluation', 'revaluation', 'answer script', 'admit card', 'hall ticket', 'grading', 'sgpa', 'cgpa', 'supplementary'],
  'Academic Integrity': ['plagiarism', 'turnitin', 'academic integrity', 'unfair means', 'cheating', 'fabrication', 'citation', 'ai disclosure', 'honor code'],
  'Student Conduct': ['conduct', 'discipline', 'hostel', 'curfew', 'code of conduct', 'dress code', 'campus behavior', 'suspension'],
  'Project Submissions': ['capstone', 'project submission', 'deliverable', 'thesis', 'dissertation', 'milestone', 'viva', 'late submission'],
  'Grievance Redressal': ['grievance', 'ombudsman', 'ombudsperson', 'redressal', 'complaint', 'dispute resolution', 'sgrc'],
  'Anti-Ragging': ['ragging', 'anti-ragging', 'antiragging', 'hazing', 'bullying', 'ugc squad', 'undertaking'],
  'Faculty Management': ['faculty', 'appraisal', 'sabbatical', 'workload', 'recruitment', 'promotion', 'teaching staff', 'leave rules'],
  Research: ['research', 'irb', 'ethics committee', 'intellectual property', 'patent', 'grant', 'publication', 'fellowship'],
  'Data Privacy': ['privacy', 'dpdp', 'gdpr', 'personal data', 'student records', 'ferpa', 'consent', 'pii', 'confidentiality'],
  Cybersecurity: ['cybersecurity', 'cyber', 'password', 'mfa', 'phishing', 'ransomware', 'firewall', 'network security', 'incident response', 'infosec'],
};

const CATEGORY_TO_DEPT_KEYWORDS: Record<PolicyCategory, string[]> = {
  Admissions: ['admission', 'registrar', 'academic'],
  Attendance: ['academic', 'dean', 'student'],
  Examinations: ['exam', 'controller', 'academic'],
  'Academic Integrity': ['academic', 'research', 'ethics'],
  'Student Conduct': ['welfare', 'student', 'disciplinary'],
  'Project Submissions': ['engineering', 'academic', 'project'],
  'Grievance Redressal': ['welfare', 'grievance', 'ombuds'],
  'Anti-Ragging': ['welfare', 'disciplinary', 'student'],
  'Faculty Management': ['hr', 'faculty', 'human resources', 'academic'],
  Research: ['research', 'academic', 'dean'],
  'Data Privacy': ['it', 'compliance', 'legal', 'privacy'],
  Cybersecurity: ['it', 'cyber', 'infosec', 'compliance'],
};

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function parseDateMatch(raw: string): string | null {
  const iso = raw.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const monthFirst = raw.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i
  );
  if (monthFirst) {
    const mm = MONTH_MAP[monthFirst[1].toLowerCase()];
    if (mm) return `${monthFirst[3]}-${mm}-${monthFirst[2].padStart(2, '0')}`;
  }
  const dayFirst = raw.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?),?\s+(20\d{2})\b/i
  );
  if (dayFirst) {
    const mm = MONTH_MAP[dayFirst[2].toLowerCase()];
    if (mm) return `${dayFirst[3]}-${mm}-${dayFirst[1].padStart(2, '0')}`;
  }
  return null;
}

export function inferDocumentTagsFromContent(params: {
  fileName: string;
  rawText: string;
  institutionDepartments: string[];
  referenceDate?: Date;
}): {
  title: string;
  category: PolicyCategory;
  department: string;
  version: string;
  effectiveDate: string;
  reviewDueDate: string;
  confidenceNote: string;
} {
  const { fileName, rawText, institutionDepartments, referenceDate = new Date('2026-12-08T00:00:00Z') } = params;
  const cleanFileTitle = fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\bv\d+(?:\.\d+)?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const lower = `${fileName} ${rawText.slice(0, 4000)}`.toLowerCase();

  let bestCat: PolicyCategory = 'Academic Integrity';
  let bestScore = 0;

  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS) as Array<[PolicyCategory, string[]]>) {
    let score = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) {
        score += kw.includes(' ') ? 3 : 2;
      }
      if (fileName.toLowerCase().includes(kw.replace(/\s+/g, ''))) {
        score += 3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  if (bestScore === 0) {
    bestCat = 'Student Conduct';
  }

  // Match department from institutionDepartments
  const deptHints = CATEGORY_TO_DEPT_KEYWORDS[bestCat] || [];
  let matchedDept = institutionDepartments[0] || 'Academic Affairs';
  for (const hint of deptHints) {
    const found = institutionDepartments.find((d) => d.toLowerCase().includes(hint));
    if (found) {
      matchedDept = found;
      break;
    }
  }

  // Extract version token like v2.1, _v2.4, or Version 1.4
  const verMatch = `${fileName} ${rawText.slice(0, 800)}`.match(/(?:^|[\s_-])(?:version|ver\.?|v)\s*(\d+(?:\.\d+)?)\b/i);
  const version = verMatch ? `v${verMatch[1]}` : 'v1.0';

  // Extract effectiveDate and reviewDueDate from policy metadata headers
  const headerSlice = rawText.slice(0, 2500);
  const effClauseMatch = headerSlice.match(/(?:effective\s*(?:date|from)|adopted\s*on|commencing)\s*[:\-]?\s*([^\n]{6,40})/i);
  const revClauseMatch = headerSlice.match(/(?:next\s*review(?:\s*due)?|review\s*(?:date|due|by)|valid\s*until)\s*[:\-]?\s*([^\n]{6,40})/i);

  const defaultEff = referenceDate.toISOString().slice(0, 10);
  const effectiveDate = (effClauseMatch && parseDateMatch(effClauseMatch[1])) || defaultEff;

  let reviewDueDate = revClauseMatch ? parseDateMatch(revClauseMatch[1]) : null;
  if (!reviewDueDate) {
    const effParsed = new Date(`${effectiveDate}T00:00:00Z`);
    const baseMs = Number.isNaN(effParsed.getTime()) ? referenceDate.getTime() : effParsed.getTime();
    reviewDueDate = new Date(baseMs + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  // Extract first heading line if cleaner than filename
  const firstLines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 6 && l.length <= 85 && !l.startsWith('---'));
  const headingCandidate = firstLines[0]?.replace(/^#{1,4}\s+/, '').replace(/^(?:Section|Article)\s+\d+[:.\s-]*/i, '').trim();
  const title =
    headingCandidate && /policy|regulations|handbook|charter|guidelines|code|rules/i.test(headingCandidate)
      ? headingCandidate
      : cleanFileTitle
        ? `${cleanFileTitle.replace(/\b\w/g, (m) => m.toUpperCase())}`
        : `${bestCat} Policy`;

  return {
    title,
    category: bestCat,
    department: matchedDept,
    version,
    effectiveDate,
    reviewDueDate,
    confidenceNote:
      bestScore > 0
        ? `Auto-tagged "${bestCat}" · ${matchedDept} · Effective ${effectiveDate} · Review due ${reviewDueDate}.`
        : `Defaulted to "${bestCat}" · ${matchedDept} · Effective ${effectiveDate}.`,
  };
}

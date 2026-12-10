import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileText, Search, Upload } from 'lucide-react';
import { computePageParagraphLineRanges, formatLineRange } from '../lib/lineNumbers';
import type { Citation, Institution, PolicyDocument } from '../types/policy';
import { StatusBadge } from './StatusBadge';

interface DocumentViewerViewProps {
  institution: Institution;
  documents: PolicyDocument[];
  targetCitation: Citation | null;
  selectedDocId: string | null;
  onSelectDoc: (docId: string) => void;
  onNavigateToUpload: () => void;
}

export function DocumentViewerView({
  institution,
  documents,
  targetCitation,
  selectedDocId,
  onSelectDoc,
  onNavigateToUpload,
}: DocumentViewerViewProps) {
  const activeDoc =
    documents.find((d) => d.id === (targetCitation?.documentId || selectedDocId)) ||
    documents[0] ||
    null;

  const [activePage, setActivePage] = useState<number>(1);
  const [activeSectionNumber, setActiveSectionNumber] = useState<string | null>(null);
  const [inlineSearch, setInlineSearch] = useState('');
  const highlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (targetCitation && activeDoc && targetCitation.documentId === activeDoc.id) {
      setActivePage(targetCitation.pageNumber);
      setActiveSectionNumber(targetCitation.sectionNumber);
    } else if (activeDoc && activeDoc.pages.length > 0) {
      const firstPage = activeDoc.pages[0].pageNumber;
      setActivePage(firstPage);
      const firstSec = activeDoc.sections.find((s) => s.pageNumber === firstPage);
      setActiveSectionNumber(firstSec?.sectionNumber || null);
    }
  }, [targetCitation, activeDoc]);

  useEffect(() => {
    if (highlightRef.current) {
      const timer = setTimeout(() => {
        highlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
      return () => clearTimeout(timer);
    }
  }, [activePage, targetCitation, activeDoc?.id]);

  const currentPageData = useMemo(
    () => activeDoc?.pages.find((p) => p.pageNumber === activePage) || activeDoc?.pages[0],
    [activeDoc, activePage]
  );

  const pageLineRanges = useMemo(() => {
    if (!currentPageData) return new Map<number, ReturnType<typeof computePageParagraphLineRanges>[number]>();
    const ranges = computePageParagraphLineRanges(currentPageData.paragraphs);
    return new Map(ranges.map((r) => [r.paragraphIndex, r]));
  }, [currentPageData]);

  if (documents.length === 0 || !activeDoc || !currentPageData) {
    return (
      <div className="rounded-xl border-2 border-dashed border-[#475030] bg-[#14170D] p-12 text-center space-y-4">
        <FileText className="mx-auto h-10 w-10 text-[#F2AE1C]" aria-hidden="true" />
        <h1 className="font-display text-3xl text-[#F5F2E9] uppercase">
          No official documents published in {institution.name}
        </h1>
        <p className="mx-auto max-w-md text-[15px] leading-relaxed text-[#D2CCB8]">
          Upload institutional .pdf, .docx, .txt, or .xlsx documents in Governance Studio to inspect
          line-numbered clauses and citations here.
        </p>
        <button
          type="button"
          onClick={onNavigateToUpload}
          className="inline-flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-5 py-2.5 text-[14px] font-bold text-[#14170D] hover:bg-[#F8C446] transition-colors cursor-pointer"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Open Uploads &amp; Workspace Settings</span>
        </button>
      </div>
    );
  }

  const isHighlightedParagraph = (text: string, paraIdx: number, pageNum: number) => {
    if (!targetCitation || targetCitation.documentId !== activeDoc.id) return false;
    if (targetCitation.pageNumber !== pageNum) return false;
    if (
      typeof targetCitation.paragraphIndex === 'number' &&
      targetCitation.paragraphIndex === paraIdx
    ) {
      return true;
    }
    const cleanQuote = targetCitation.quote.slice(0, 48).toLowerCase().trim();
    return Boolean(cleanQuote && text.toLowerCase().includes(cleanQuote));
  };

  const isLineHighlighted = (lineNumber: number, paraHighlighted: boolean) => {
    if (!targetCitation || targetCitation.documentId !== activeDoc.id) return false;
    if (targetCitation.pageNumber !== currentPageData.pageNumber) return false;
    if (typeof targetCitation.lineStart === 'number' && typeof targetCitation.lineEnd === 'number') {
      return lineNumber >= targetCitation.lineStart && lineNumber <= targetCitation.lineEnd;
    }
    return paraHighlighted;
  };

  return (
    <div className="space-y-6">
      {/* Document Selector Bar */}
      <div className="rounded-xl border border-[#383F25] bg-[#14170D] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="viewer-doc-select"
            className="font-mono text-[13px] font-semibold uppercase tracking-wider text-[#F2AE1C]"
          >
            Policy Document
          </label>
          <select
            id="viewer-doc-select"
            value={activeDoc.id}
            onChange={(e) => {
              onSelectDoc(e.target.value);
              setActivePage(1);
            }}
            className="rounded-lg border border-[#475030] bg-[#1D2214] px-3.5 py-2 text-[15px] font-medium text-[#F5F2E9] focus:border-[#F2AE1C] focus:outline-none"
          >
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.title} ({doc.version})
              </option>
            ))}
          </select>
          <StatusBadge
            label={activeDoc.status === 'Official / Published' ? 'Verified Policy' : activeDoc.status}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-[#D2CCB8]">
          <span>{activeDoc.department}</span>
          <span aria-hidden="true">·</span>
          <span>{activeDoc.category}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">Effective {activeDoc.effectiveDate}</span>
        </div>
      </div>

      {/* Two-Pane Reader Layout */}
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left Black Outline & Page Rail */}
        <aside
          aria-label="Document Section Outline"
          className="rounded-xl border border-[#383F25] bg-[#14170D] p-5 lg:col-span-4 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#383F25] pb-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
              <h2 className="font-display text-xl text-[#F5F2E9] uppercase tracking-wide">
                Outline &amp; Pages
              </h2>
            </div>
            <span className="font-mono text-[13px] text-[#D2CCB8] tabular-nums">
              {activeDoc.pages.length} page(s)
            </span>
          </div>

          <div className="relative">
            <label htmlFor="viewer-inline-filter" className="sr-only">
              Filter clauses in page
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#D2CCB8]"
              aria-hidden="true"
            />
            <input
              id="viewer-inline-filter"
              type="text"
              value={inlineSearch}
              onChange={(e) => setInlineSearch(e.target.value)}
              placeholder="Filter clauses on page..."
              className="w-full rounded-lg border border-[#475030] bg-[#1D2214] py-2.5 pr-3 pl-9 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772] focus:border-[#F2AE1C] focus:outline-none"
            />
          </div>

          <nav aria-label="Document Sections" className="space-y-1.5 max-h-[420px] overflow-y-auto">
            {activeDoc.sections.map((sec, i) => {
              const isSelectedSection =
                activeSectionNumber === sec.sectionNumber && sec.pageNumber === activePage;
              const isOnCurrentPage = sec.pageNumber === activePage;
              return (
                <button
                  key={`${sec.sectionNumber}_${i}`}
                  type="button"
                  onClick={() => {
                    setActivePage(sec.pageNumber);
                    setActiveSectionNumber(sec.sectionNumber);
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg px-3.5 py-2.5 text-left text-[14px] transition-colors cursor-pointer ${
                    isSelectedSection
                      ? 'bg-[#F2AE1C] font-bold text-[#14170D]'
                      : isOnCurrentPage
                        ? 'border border-[#475030] bg-[#242A19] font-medium text-[#F5F2E9]'
                        : 'text-[#E6E1D3] hover:bg-[#242A19]'
                  }`}
                >
                  <span className="leading-snug">
                    <span className="font-semibold">{sec.sectionNumber}</span> · {sec.sectionTitle}
                  </span>
                  <span
                    className={`font-mono text-[13px] tabular-nums shrink-0 ${
                      isSelectedSection ? 'text-[#14170D]' : 'text-[#D2CCB8]'
                    }`}
                  >
                    p.{sec.pageNumber}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#383F25] pt-4">
            <p className="mb-2.5 text-[13px] font-semibold uppercase tracking-wider text-[#D2CCB8]">
              Page Navigator
            </p>
            <div className="flex flex-wrap gap-2">
              {activeDoc.pages.map((p) => (
                <button
                  key={p.pageNumber}
                  type="button"
                  onClick={() => setActivePage(p.pageNumber)}
                  className={`rounded-md px-3 py-1.5 font-mono text-[13.5px] tabular-nums transition-colors cursor-pointer ${
                    activePage === p.pageNumber
                      ? 'bg-[#F2AE1C] font-bold text-[#14170D]'
                      : 'border border-[#475030] bg-[#1D2214] text-[#F5F2E9] hover:border-[#F2AE1C]'
                  }`}
                >
                  {p.pageNumber}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Right Ivory Line-Numbered Policy Broadsheet */}
        <section
          aria-label="Document Page Content"
          data-testid="document-viewer-pane"
          className="cream-card bg-halftone-cream shadow-offset-blue rounded-xl p-6 md:p-8 lg:col-span-8 space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#14170D]/20 pb-5">
            <div className="space-y-1">
              <h1 className="font-display text-3xl sm:text-4xl text-[#14170D] uppercase tracking-wide">
                {activeDoc.title}
              </h1>
              <p className="text-[14px] font-medium text-[#464239]">
                {activeDoc.fileName} · Version {activeDoc.version} · {activeDoc.uploadedBy}
              </p>
            </div>
            <span className="rounded-md border-2 border-[#14170D] bg-[#14170D] px-3 py-1 font-mono text-[13px] font-bold text-[#F5F2E9] tabular-nums">
              Page {currentPageData.pageNumber} of {activeDoc.pages.length}
            </span>
          </div>

          {targetCitation && targetCitation.documentId === activeDoc.id && (
            <div
              role="status"
              className="rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-4 py-3 text-[14.5px] font-bold text-[#14170D]"
            >
              Jumped to Cited Excerpt: {targetCitation.documentTitle} · Page{' '}
              <span className="font-mono tabular-nums">{targetCitation.pageNumber}</span> ·{' '}
              <span className="font-mono tabular-nums">
                {formatLineRange(targetCitation.lineStart, targetCitation.lineEnd)}
              </span>{' '}
              ({targetCitation.sectionNumber})
            </div>
          )}

          <div className="space-y-5">
            {currentPageData.paragraphs
              .filter(
                (para) =>
                  !inlineSearch.trim() ||
                  para.text.toLowerCase().includes(inlineSearch.toLowerCase()) ||
                  para.sectionTitle.toLowerCase().includes(inlineSearch.toLowerCase())
              )
              .map((para, idx) => {
                const highlighted = isHighlightedParagraph(
                  para.text,
                  para.paragraphIndex,
                  currentPageData.pageNumber
                );
                const prevSection =
                  idx > 0 ? currentPageData.paragraphs[idx - 1].sectionNumber : null;
                const showSectionHeader = para.sectionNumber !== prevSection || idx === 0;
                const lineRange = pageLineRanges.get(para.paragraphIndex);
                const lines = lineRange?.lines || [{ lineNumber: idx + 1, text: para.text }];

                return (
                  <div
                    key={`${currentPageData.pageNumber}_${para.paragraphIndex}`}
                    ref={highlighted ? highlightRef : undefined}
                    data-highlighted={highlighted ? 'true' : 'false'}
                    className={`rounded-xl border transition-colors ${
                      highlighted
                        ? 'border-2 border-[#14170D] bg-white/95 shadow-offset-crimson p-4'
                        : 'border-[#14170D]/15 bg-white/60 p-4'
                    }`}
                  >
                    {showSectionHeader && (
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#14170D]/15 pb-2">
                        <h3 className="text-[17px] font-bold text-[#14170D]">
                          {para.sectionNumber} — {para.sectionTitle}
                        </h3>
                        {lineRange && (
                          <span className="font-mono text-[12.5px] font-semibold text-[#464239] tabular-nums">
                            {formatLineRange(lineRange.lineStart, lineRange.lineEnd)}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="space-y-1">
                      {lines.map((line) => {
                        const lineActive = isLineHighlighted(line.lineNumber, highlighted);
                        return (
                          <div
                            key={line.lineNumber}
                            className={`flex items-start gap-3 rounded px-2 py-0.5 ${
                              lineActive
                                ? 'bg-[#F2AE1C] text-[#14170D] font-semibold'
                                : 'text-[#14170D]'
                            }`}
                          >
                            <span
                              className={`w-8 shrink-0 select-none font-mono text-[12.5px] tabular-nums pt-0.5 ${
                                lineActive ? 'font-bold text-[#14170D]' : 'text-[#6E6550]'
                              }`}
                            >
                              {String(line.lineNumber).padStart(2, '0')}
                            </span>
                            <span className="text-[15.5px] leading-[1.6] font-sans-body">
                              {line.text}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      </div>
    </div>
  );
}

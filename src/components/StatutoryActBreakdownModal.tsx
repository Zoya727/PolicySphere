import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ExternalLink,
  FileText,
  FileUp,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { StatutoryActEvaluation } from '../lib/statutoryCompliance';
import type { Institution, PolicyCategory } from '../types/policy';
import { StatusBadge } from './StatusBadge';
import { FrostedFolderLookbook, type FolderSheet } from './ui/frosted-folder-lookbook';
import {
  getStatutoryFriendlyStatus,
  getStatutoryTint,
} from './ui/frosted-statutory-folder-card';

interface StatutoryActBreakdownModalProps {
  act: StatutoryActEvaluation;
  actIndex: number;
  totalActs: number;
  institution: Institution;
  onClose: () => void;
  onStepAct: (delta: -1 | 1) => void;
  onOpenDocument?: (docId: string) => void;
  onNavigateToUpload: () => void;
  onJumpToGenerator: (category: PolicyCategory) => void;
  onAssignAiSuggestion: (
    suggestion: StatutoryActEvaluation['aiSuggestions'][number]
  ) => Promise<void>;
}

const INSPECTOR_TABS = [
  { id: 0, label: '01 Obligations' },
  { id: 1, label: '02 Policies' },
  { id: 2, label: '03 Evidence' },
  { id: 3, label: '04 AI Plan' },
] as const;

export function StatutoryActBreakdownModal({
  act,
  actIndex,
  totalActs,
  institution,
  onClose,
  onStepAct,
  onOpenDocument,
  onNavigateToUpload,
  onJumpToGenerator,
  onAssignAiSuggestion,
}: StatutoryActBreakdownModalProps) {
  const [assigningTitle, setAssigningTitle] = useState<string | null>(null);
  const [assignedTitles, setAssignedTitles] = useState<Record<string, boolean>>({});
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [folderOpen, setFolderOpen] = useState(false);

  // Trigger spring folder-opening transition cleanly right after mount
  useEffect(() => {
    setSelectedSheetIdx(0);
    setFolderOpen(false);
    const timer = window.setTimeout(() => {
      setFolderOpen(true);
    }, 65);
    return () => window.clearTimeout(timer);
  }, [act.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onStepAct(-1);
      if (e.key === 'ArrowRight') onStepAct(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onStepAct]);

  async function handleAssign(suggestion: StatutoryActEvaluation['aiSuggestions'][number]) {
    if (assignedTitles[suggestion.title] || assigningTitle === suggestion.title) return;
    setAssigningTitle(suggestion.title);
    try {
      await onAssignAiSuggestion(suggestion);
      setAssignedTitles((prev) => ({ ...prev, [suggestion.title]: true }));
    } finally {
      setAssigningTitle(null);
    }
  }

  const friendlyStatus = getStatutoryFriendlyStatus(act.status);
  const folderTint = getStatutoryTint(act.status);
  const primaryDoc = act.linkedDocuments[0];
  const primaryDraft = act.linkedDrafts[0];
  const primaryClause = act.matchedClauses[0];
  const primarySuggestion = act.aiSuggestions[0];

  const sheets = useMemo<FolderSheet[]>(() => {
    const obligationsQuote = act.obligations
      .map((ob, idx) => `${idx + 1}. ${ob}`)
      .join(' ');

    const policiesQuote =
      act.linkedDocuments.length > 0
        ? `Published / indexed: ${act.linkedDocuments
            .map((d) => `${d.title} (${d.version})`)
            .join(' · ')}`
        : act.linkedDrafts.length > 0
          ? `Pending draft(s): ${act.linkedDrafts
              .map((d) => `${d.title} (${d.status})`)
              .join(' · ')}`
          : `No institutional policies indexed yet for ${act.shortTitle}. Upload an official PDF or generate a draft in ${act.generatorCategory}.`;

    const evidenceQuote = primaryClause
      ? `“${primaryClause.quote}”`
      : `No verified clauses matched inside Official / Published documents for ${act.shortTitle}.`;

    const aiQuote = primarySuggestion
      ? `${primarySuggestion.title} — ${primarySuggestion.rationale}`
      : act.statusReason;

    return [
      {
        statusKicker: '01 · Statutory Obligations',
        code: `${act.obligations.length} Mandates`,
        title: act.shortTitle,
        detail: act.responsibleCommittee,
        tone: 'related',
        clauseQuote: obligationsQuote,
        actionLabel: 'Inspect Full Obligations →',
      },
      {
        statusKicker: '02 · Linked Policies',
        code: `${act.linkedDocuments.length} Doc · ${act.linkedDrafts.length} Draft`,
        title: primaryDoc?.title || primaryDraft?.title || 'No Policy Indexed',
        detail: primaryDoc
          ? `${primaryDoc.version} · ${primaryDoc.category}`
          : `Category: ${act.generatorCategory}`,
        tone:
          act.linkedDocuments.length > 0
            ? 'verified'
            : act.linkedDrafts.length > 0
              ? 'review'
              : 'missing',
        clauseQuote: policiesQuote,
        actionLabel:
          primaryDoc && onOpenDocument ? 'Open Policy in Reader →' : 'Upload Policy →',
      },
      {
        statusKicker: '03 · Verified Evidence',
        code: primaryClause
          ? `Sec. ${primaryClause.sectionNumber} · p.${primaryClause.pageNumber}`
          : '0 Clauses',
        title: primaryClause?.sectionTitle || 'Evidence Grounding',
        detail: primaryClause?.documentTitle || `${institution.shortCode} Published Corpus`,
        tone: act.matchedClauses.length > 0 ? 'verified' : 'missing',
        clauseQuote: evidenceQuote,
        actionLabel:
          primaryClause && onOpenDocument ? 'Read Source Clause →' : 'Draft Policy →',
      },
      {
        statusKicker: '04 · Verdict & AI Plan',
        code: primarySuggestion ? `${primarySuggestion.priority} Priority` : 'Audit',
        title: primarySuggestion?.title || 'Compliance Action',
        detail: primarySuggestion
          ? `${primarySuggestion.assignedDepartment} · Due ${primarySuggestion.recommendedDueDate}`
          : act.responsibleCommittee,
        tone:
          act.status === 'Verified Policy'
            ? 'verified'
            : act.status === 'Needs Review'
              ? 'review'
              : 'missing',
        verdictBadge: friendlyStatus,
        clauseQuote: aiQuote,
        actionLabel: primarySuggestion
          ? assignedTitles[primarySuggestion.title]
            ? '✓ Task Assigned'
            : assigningTitle === primarySuggestion.title
              ? 'Assigning...'
              : '+ Assign Task →'
          : 'Inspect AI Plan →',
      },
    ];
  }, [
    act,
    assignedTitles,
    assigningTitle,
    friendlyStatus,
    institution.shortCode,
    onOpenDocument,
    primaryClause,
    primaryDoc,
    primaryDraft,
    primarySuggestion,
  ]);

  function handleSheetAction(index: number) {
    setSelectedSheetIdx(index);
    if (index === 1) {
      if (primaryDoc && onOpenDocument) {
        onClose();
        onOpenDocument(primaryDoc.id);
      } else {
        onClose();
        onNavigateToUpload();
      }
    } else if (index === 2) {
      if (primaryClause && onOpenDocument) {
        onClose();
        onOpenDocument(primaryClause.documentId);
      } else {
        onClose();
        onJumpToGenerator(act.generatorCategory);
      }
    } else if (index === 3 && primarySuggestion) {
      void handleAssign(primarySuggestion);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#828B54] text-[#F5F2E9]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="statutory-act-dialog-title"
    >
      {/* Top Statutory Dossier Bar */}
      <header className="shrink-0 border-b border-[#383F25] bg-[#14170D]/95 px-4 sm:px-6 py-3.5 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#D2CCB8]">
              <span className="font-mono uppercase tracking-wider text-[#F2AE1C]">
                {act.code}
              </span>
              <span>·</span>
              <span className="font-mono text-[#E6E1D3]">{institution.shortCode}</span>
              <span>·</span>
              <StatusBadge label={friendlyStatus} />
              <span className="hidden md:inline text-[#8C8772]">·</span>
              <span className="hidden md:inline-flex items-center gap-1.5 text-[#D2CCB8] truncate">
                <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{act.responsibleCommittee}</span>
              </span>
            </div>

            <h2
              id="statutory-act-dialog-title"
              className="font-display text-2xl sm:text-3xl tracking-wide uppercase text-[#F5F2E9] truncate"
            >
              {act.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 pr-1">
              <span className="font-mono text-[13px] text-[#D2CCB8] tabular-nums mr-1">
                {actIndex + 1}/{totalActs}
              </span>
              <button
                type="button"
                onClick={() => onStepAct(-1)}
                aria-label="Previous statutory act"
                className="grid h-9 w-9 place-items-center rounded-lg border border-[#475030] bg-[#242A19] text-[#E6E1D3] hover:border-[#F2AE1C] hover:text-white cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onStepAct(1)}
                aria-label="Next statutory act"
                className="grid h-9 w-9 place-items-center rounded-lg border border-[#475030] bg-[#242A19] text-[#E6E1D3] hover:border-[#F2AE1C] hover:text-white cursor-pointer"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToUpload();
              }}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#475030] bg-[#242A19] px-3 py-2 text-[13px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload Policy</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onJumpToGenerator(act.generatorCategory);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#F2AE1C] px-3 py-2 text-[13px] font-bold text-[#14170D] hover:bg-[#F8C446] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Draft Policy</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close statutory breakdown"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#475030] bg-[#242A19] px-3 py-2 text-[13px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="hidden md:inline">Close</span>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Stage: Interactive Frosted Folder Lookbook + Untruncated Dossier Inspector */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Interactive Frosted Folder Lookbook Canvas */}
        <div className="relative h-[440px] sm:h-[500px] lg:h-full lg:flex-1 shrink-0 min-w-0">
          <FrostedFolderLookbook
            title={act.shortTitle}
            subtitle={act.code}
            line={act.responsibleCommittee}
            footer={`${act.linkedDocuments.length} Docs · ${act.matchedClauses.length} Clauses`}
            wordmark={`Act ${String(actIndex + 1).padStart(2, '0')}`}
            sheets={sheets}
            openLabel="Open statutory folder"
            closeLabel="Close statutory folder"
            tint={folderTint}
            paper="#F5F2E9"
            background="#828B54"
            open={folderOpen}
            onOpenChange={setFolderOpen}
            selectedIndex={selectedSheetIdx}
            closeOnEscape={false}
            height="100%"
            onSheetClick={(_sheet, idx) => {
              setSelectedSheetIdx(idx);
            }}
            onActionClick={(_sheet, idx) => {
              handleSheetAction(idx);
            }}
          />
        </div>

        {/* Docked Untruncated Statutory Dossier Inspector */}
        <aside
          aria-label="Statutory dossier details and actions"
          className="w-full lg:w-[420px] xl:w-[460px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#383F25] bg-[#14170D] flex flex-col lg:h-full lg:min-h-0"
        >
          {/* Synchronized 4-Sheet Selector Tabs */}
          <div className="shrink-0 border-b border-[#383F25] bg-[#1D2214] px-4 py-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
              {INSPECTOR_TABS.map((tab) => {
                const active = selectedSheetIdx === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSelectedSheetIdx(tab.id);
                      if (!folderOpen) setFolderOpen(true);
                    }}
                    className={`rounded-lg px-2.5 py-2 text-left font-mono text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#F2AE1C] text-[#14170D]'
                        : 'border border-[#383F25] bg-[#242A19] text-[#E6E1D3] hover:border-[#F2AE1C]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Tab Detail Pane */}
          <div className="flex-1 lg:overflow-y-auto p-5 space-y-5">
            {/* Compact Status Reason Banner */}
            <div className="rounded-lg border border-[#383F25] bg-[#1D2214] p-3.5 text-[14px] leading-[1.55] text-[#E6E1D3]">
              {act.statusReason}
            </div>

            {selectedSheetIdx === 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#383F25] pb-2.5">
                  <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                    Key Statutory Obligations
                  </h3>
                  <span className="font-mono text-[12.5px] text-[#D2CCB8] tabular-nums">
                    {act.obligations.length} items
                  </span>
                </div>
                <p className="text-[14px] leading-[1.6] text-[#D2CCB8]">{act.summary}</p>
                <ol className="space-y-3">
                  {act.obligations.map((ob, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 rounded-lg border border-[#383F25] bg-[#1D2214] p-3.5 text-[14.5px] leading-[1.6] text-[#F5F2E9]"
                    >
                      <span className="mt-0.5 font-mono text-[12.5px] font-bold text-[#F2AE1C] tabular-nums shrink-0">
                        0{idx + 1}
                      </span>
                      <span>{ob}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {selectedSheetIdx === 1 && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#383F25] pb-2.5">
                  <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                    Linked Policies ({institution.shortCode})
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateToUpload();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#475030] bg-[#242A19] px-2.5 py-1.5 text-[12.5px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onJumpToGenerator(act.generatorCategory);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#F5F2E9] px-2.5 py-1.5 text-[12.5px] font-bold text-[#14170D] hover:bg-white whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Draft Policy</span>
                    </button>
                  </div>
                </div>

                {act.linkedDocuments.length === 0 && act.linkedDrafts.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#475030] bg-[#1D2214] p-5 text-center space-y-2">
                    <p className="text-[15.5px] font-semibold text-[#F5F2E9]">
                      No institutional policies indexed for {act.shortTitle}
                    </p>
                    <p className="text-[14px] leading-[1.6] text-[#D2CCB8]">
                      Upload an official policy PDF/document or generate a tailored draft in the{' '}
                      {act.generatorCategory} category for {institution.shortCode}.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {act.linkedDocuments.map((doc) => (
                      <div
                        key={doc.id}
                        className="rounded-lg border border-[#383F25] bg-[#1D2214] p-3.5 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <FileText
                              className="h-4 w-4 text-[#F2AE1C] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="text-[15px] font-semibold text-[#F5F2E9]">
                              {doc.title}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge
                              label={
                                doc.status === 'Official / Published'
                                  ? 'Verified Policy'
                                  : doc.status
                              }
                            />
                            <span className="font-mono text-[12px] text-[#D2CCB8]">
                              {doc.version} · Review {doc.reviewDueDate}
                            </span>
                          </div>
                        </div>

                        {onOpenDocument && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenDocument(doc.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#475030] bg-[#242A19] px-3 py-1.5 text-[12.5px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}

                    {act.linkedDrafts.map((draft) => (
                      <div
                        key={draft.id}
                        className="rounded-lg border border-[#383F25] bg-[#1D2214] p-3.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Sparkles
                            className="h-4 w-4 text-[#F2AE1C] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-[15px] font-semibold text-[#F5F2E9]">
                            {draft.title}
                          </span>
                          <StatusBadge
                            label={draft.status === 'Draft' ? 'AI Draft' : draft.status}
                          />
                        </div>
                        <p className="font-mono text-[12px] text-[#D2CCB8]">
                          {draft.currentVersion} · {draft.category} · {draft.department}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {selectedSheetIdx === 2 && (
              <section aria-label="Verified Policy Evidence" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2AE1C]/25 pb-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
                    <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                      Verified Evidence
                    </h3>
                  </div>
                  <StatusBadge label="Verified Policy Evidence" />
                </div>

                <p className="text-[13.5px] leading-[1.55] text-[#FDE68A]">
                  Clauses matched verbatim inside Official / Published institutional documents in{' '}
                  {institution.shortCode}. Strictly separated from AI recommendations.
                </p>

                {act.matchedClauses.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#F2AE1C]/35 bg-[#222717] p-4 text-[14.5px] leading-[1.6] text-[#D2CCB8]">
                    No verified clauses were found in uploaded Official / Published policies for{' '}
                    <span className="text-[#F5F2E9] font-semibold">{act.shortTitle}</span>. Upload
                    or approve a policy document to ground this Act with verifiable evidence.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {act.matchedClauses.map((clause, idx) => (
                      <article
                        key={`${clause.documentId}_${clause.sectionNumber}_${idx}`}
                        className="rounded-lg border border-[#F2AE1C]/30 bg-[#222717] p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[12px] text-[#F2AE1C]">
                            {clause.documentTitle} · Sec. {clause.sectionNumber} (p.{' '}
                            {clause.pageNumber})
                          </span>
                          {onOpenDocument && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenDocument(clause.documentId);
                              }}
                              className="text-[12.5px] font-semibold text-[#F2AE1C] underline decoration-[#F2AE1C]/50 underline-offset-4 hover:text-[#FDE68A] cursor-pointer"
                            >
                              Read source
                            </button>
                          )}
                        </div>
                        <p className="text-[14.5px] font-semibold text-[#F5F2E9]">
                          {clause.sectionTitle}
                        </p>
                        <blockquote className="text-[14px] italic leading-[1.6] text-[#E6E1D3]">
                          &ldquo;{clause.quote}&rdquo;
                        </blockquote>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {selectedSheetIdx === 3 && (
              <section aria-label="AI Remediation Suggestions" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C83A2E]/30 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#C83A2E]" aria-hidden="true" />
                    <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                      AI Suggestions
                    </h3>
                  </div>
                  <StatusBadge label="AI-Generated Recommendation" />
                </div>

                <p className="text-[13.5px] leading-[1.55] text-[#FDB4A6]">
                  {act.aiSuggestions.some((s) => s.fromLiveScan)
                    ? 'Auto-synced Gemini recommendations calibrated against live workspace gaps.'
                    : 'Advisory statutory action guidance — requires human review and approval.'}
                </p>

                <div className="space-y-3">
                  {act.aiSuggestions.map((sug, idx) => {
                    const isAssigned = Boolean(assignedTitles[sug.title]);
                    const isAssigning = assigningTitle === sug.title;
                    return (
                      <div
                        key={`${sug.title}_${idx}`}
                        className="rounded-lg border border-[#C83A2E]/30 bg-[#261813] p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-[15px] font-semibold text-[#F5F2E9]">
                            {sug.title}
                          </h4>
                          <span className="font-mono text-[12px] text-[#FDB4A6] tabular-nums shrink-0">
                            {sug.priority} · Due {sug.recommendedDueDate}
                          </span>
                        </div>
                        <p className="text-[14px] leading-[1.6] text-[#E6E1D3]">
                          {sug.rationale}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[12.5px] text-[#D2CCB8]">
                            {sug.assignedDepartment} · {sug.category}
                          </span>
                          <button
                            type="button"
                            disabled={isAssigned || isAssigning}
                            onClick={() => handleAssign(sug)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              isAssigned
                                ? 'border border-[#F2AE1C]/45 bg-[#F2AE1C]/20 text-[#FDE68A]'
                                : 'bg-[#F5F2E9] text-[#14170D] hover:bg-white disabled:opacity-60'
                            }`}
                          >
                            {isAssigned ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Task Assigned</span>
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{isAssigning ? 'Assigning...' : 'Assign Task'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

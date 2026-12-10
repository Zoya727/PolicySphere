import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Edit3,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { DraftChecklistItem, Institution, PolicyDraft } from '../types/policy';
import { StatusBadge } from './StatusBadge';
import { FrostedFolderLookbook, type FolderSheet } from './ui/frosted-folder-lookbook';
import { getDraftTint } from './ui/frosted-draft-clause-card';

interface DraftClauseFolderModalProps {
  draft: PolicyDraft;
  clauseIndex: number;
  institution: Institution;
  onClose: () => void;
  onSelectClause: (index: number) => void;
  onSaveSection: (index: number, heading: string, body: string) => Promise<void>;
  onToggleChecklist: (checklist: DraftChecklistItem[]) => Promise<void>;
  onSubmitForReview: () => Promise<void>;
}

const INSPECTOR_TABS = [
  { id: 0, label: '01 Clause' },
  { id: 1, label: '02 Structure' },
  { id: 2, label: '03 Regulatory' },
  { id: 3, label: '04 Sign-Off' },
] as const;

export function DraftClauseFolderModal({
  draft,
  clauseIndex,
  institution,
  onClose,
  onSelectClause,
  onSaveSection,
  onToggleChecklist,
  onSubmitForReview,
}: DraftClauseFolderModalProps) {
  const safeIndex = Math.max(0, Math.min(clauseIndex, Math.max(0, draft.sections.length - 1)));
  const activeSection = draft.sections[safeIndex] || {
    heading: draft.title,
    body: 'No clause content available.',
  };
  const clauseNum = String(safeIndex + 1).padStart(2, '0');
  const totalClauses = Math.max(1, draft.sections.length);

  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [folderOpen, setFolderOpen] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editHeading, setEditHeading] = useState(activeSection.heading);
  const [editBody, setEditBody] = useState(activeSection.body);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalNotice, setModalNotice] = useState('');

  useEffect(() => {
    setSelectedSheetIdx(0);
    setEditing(false);
    setModalNotice('');
    setFolderOpen(false);
    const timer = window.setTimeout(() => {
      setFolderOpen(true);
    }, 65);
    return () => window.clearTimeout(timer);
  }, [draft.id]);

  useEffect(() => {
    setEditHeading(activeSection.heading);
    setEditBody(activeSection.body);
    setEditing(false);
    setModalNotice('');
  }, [safeIndex, activeSection.heading, activeSection.body]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (!inEditable && draft.sections.length > 1) {
        if (e.key === 'ArrowLeft') {
          onSelectClause((safeIndex - 1 + draft.sections.length) % draft.sections.length);
        } else if (e.key === 'ArrowRight') {
          onSelectClause((safeIndex + 1) % draft.sections.length);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft.sections.length, onClose, onSelectClause, safeIndex]);

  const completedCount = draft.completenessChecklist.filter((c) => c.completed).length;
  const totalChecklist = draft.completenessChecklist.length;
  const canSubmit = draft.status === 'Draft' || draft.status === 'Changes Requested';
  const statusLabel = draft.status === 'Draft' ? 'AI Draft' : draft.status;
  const folderTint = getDraftTint(draft.status);

  const sheets = useMemo<FolderSheet[]>(() => {
    const outlineText = draft.sections
      .map((s, idx) => `${String(idx + 1).padStart(2, '0')}. ${s.heading}`)
      .join(' · ');

    const regulatoryText =
      draft.regulatoryNotes.length > 0
        ? draft.regulatoryNotes.join(' ')
        : `Aligned with ${institution.shortCode} ${draft.category} governance requirements.`;

    const checklistText =
      totalChecklist > 0
        ? `${completedCount} of ${totalChecklist} governance checks complete. ${draft.completenessChecklist
            .slice(0, 2)
            .map((c) => `${c.completed ? '✓' : '○'} ${c.item}`)
            .join(' ')}`
        : 'Ready for departmental and governance sign-off.';

    return [
      {
        statusKicker: `01 · Clause ${clauseNum}`,
        code: `Sec. ${clauseNum}`,
        title: activeSection.heading,
        detail: `${draft.title} · ${draft.currentVersion}`,
        tone: 'related',
        clauseQuote: activeSection.body,
        actionLabel: 'Edit Clause Text →',
      },
      {
        statusKicker: '02 · Draft Structure',
        code: `${draft.sections.length} Clauses`,
        title: draft.title,
        detail: `${draft.category} · ${draft.department}`,
        tone: 'verified',
        clauseQuote: outlineText || activeSection.heading,
        actionLabel: 'Browse All Sections →',
      },
      {
        statusKicker: '03 · Regulatory Notes',
        code: `${draft.regulatoryNotes.length} Notes`,
        title: `${draft.category} Alignment`,
        detail: institution.shortCode,
        tone: draft.missingInfoWarnings.length > 0 ? 'review' : 'verified',
        clauseQuote: regulatoryText,
        actionLabel: 'Inspect Regulatory Notes →',
      },
      {
        statusKicker: '04 · Readiness & Workflow',
        code: totalChecklist > 0 ? `${completedCount}/${totalChecklist}` : draft.currentVersion,
        title: statusLabel,
        detail: `${draft.department} · ${institution.shortCode}`,
        tone:
          draft.status === 'Rejected'
            ? 'missing'
            : draft.status === 'Under Review' || draft.status === 'Changes Requested'
              ? 'review'
              : 'verified',
        verdictBadge: statusLabel,
        clauseQuote: checklistText,
        actionLabel: canSubmit ? 'Submit for Review →' : 'View Sign-Off Checklist →',
      },
    ];
  }, [
    activeSection.body,
    activeSection.heading,
    canSubmit,
    clauseNum,
    completedCount,
    draft,
    institution.shortCode,
    statusLabel,
    totalChecklist,
  ]);

  async function handleSaveEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!editHeading.trim() || !editBody.trim() || saving) return;
    setSaving(true);
    setModalNotice('');
    try {
      await onSaveSection(safeIndex, editHeading.trim(), editBody.trim());
      setEditing(false);
      setModalNotice(`Saved updates to Section ${clauseNum}.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleWorkflowSubmit() {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setModalNotice('');
    try {
      await onSubmitForReview();
      setModalNotice(`Submitted "${draft.title}" for Governance Review.`);
    } finally {
      setSubmitting(false);
    }
  }

  function handleSheetAction(index: number) {
    setSelectedSheetIdx(index);
    if (index === 0) {
      setEditing(true);
    } else if (index === 3 && canSubmit) {
      void handleWorkflowSubmit();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#828B54] text-[#F5F2E9]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="draft-clause-dialog-title"
    >
      {/* Top Draft Clause Header */}
      <header className="shrink-0 border-b border-[#383F25] bg-[#14170D]/95 px-4 sm:px-6 py-3.5 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#D2CCB8]">
              <span className="font-mono uppercase tracking-wider text-[#F2AE1C]">
                SECTION {clauseNum} · {draft.category}
              </span>
              <span>·</span>
              <span className="font-mono text-[#E6E1D3]">{draft.currentVersion}</span>
              <span>·</span>
              <StatusBadge label={statusLabel} />
              <span className="hidden md:inline text-[#8C8772]">·</span>
              <span className="hidden md:inline-flex items-center gap-1.5 text-[#D2CCB8] truncate">
                <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{draft.department}</span>
              </span>
            </div>

            <h2
              id="draft-clause-dialog-title"
              className="font-display text-2xl sm:text-3xl tracking-wide uppercase text-[#F5F2E9] truncate"
            >
              {activeSection.heading}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {totalClauses > 1 && (
              <div className="flex items-center gap-1.5 pr-1">
                <span className="font-mono text-[13px] text-[#D2CCB8] tabular-nums mr-1">
                  {safeIndex + 1}/{totalClauses}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSelectClause((safeIndex - 1 + totalClauses) % totalClauses)
                  }
                  aria-label="Previous drafted clause"
                  className="grid h-9 w-9 place-items-center rounded-lg border border-[#475030] bg-[#242A19] text-[#E6E1D3] hover:border-[#F2AE1C] hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectClause((safeIndex + 1) % totalClauses)}
                  aria-label="Next drafted clause"
                  className="grid h-9 w-9 place-items-center rounded-lg border border-[#475030] bg-[#242A19] text-[#E6E1D3] hover:border-[#F2AE1C] hover:text-white cursor-pointer"
                >
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {canSubmit && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleWorkflowSubmit()}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#F2AE1C] px-3 py-2 text-[13px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{submitting ? 'Submitting...' : 'Submit for Review'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close clause folder modal"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#475030] bg-[#242A19] px-3 py-2 text-[13px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="hidden md:inline">Close</span>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Stage: Interactive Frosted Folder Lookbook + Untruncated Clause Inspector */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        <div className="relative h-[440px] sm:h-[500px] lg:h-full lg:flex-1 shrink-0 min-w-0">
          <FrostedFolderLookbook
            title={activeSection.heading}
            subtitle={`Section ${clauseNum} · ${draft.category}`}
            line={draft.title}
            footer={`${draft.currentVersion} · ${draft.sections.length} Clauses`}
            wordmark={`Sec ${clauseNum}`}
            sheets={sheets}
            openLabel="Open clause folder"
            closeLabel="Close clause folder"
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

        {/* Synchronized Untruncated Clause Inspector & Editor */}
        <aside
          aria-label="Drafted clause inspector"
          className="w-full lg:w-[420px] xl:w-[460px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#383F25] bg-[#14170D] flex flex-col lg:h-full lg:min-h-0"
        >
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

          <div className="flex-1 lg:overflow-y-auto p-5 space-y-5">
            {modalNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-[#F2AE1C]/45 bg-[#F2AE1C]/15 px-3.5 py-2.5 text-[13.5px] text-[#FDE68A]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F2AE1C]" aria-hidden="true" />
                <span>{modalNotice}</span>
              </div>
            )}

            {selectedSheetIdx === 0 && (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#383F25] pb-2.5">
                  <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                    Section {clauseNum} Clause Text
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#475030] bg-[#242A19] px-3 py-1.5 text-[12.5px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{editing ? 'Cancel Edit' : 'Edit Clause'}</span>
                  </button>
                </div>

                {editing ? (
                  <form onSubmit={handleSaveEdits} className="space-y-3.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="clause-modal-heading"
                        className="block font-mono text-[12px] font-semibold uppercase tracking-wider text-[#D2CCB8]"
                      >
                        Section Heading
                      </label>
                      <input
                        id="clause-modal-heading"
                        type="text"
                        value={editHeading}
                        onChange={(e) => setEditHeading(e.target.value)}
                        className="w-full rounded-lg border border-[#475030] bg-[#1D2214] px-3.5 py-2.5 text-[15px] font-semibold text-[#F5F2E9] focus:border-[#F2AE1C] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="clause-modal-body"
                        className="block font-mono text-[12px] font-semibold uppercase tracking-wider text-[#D2CCB8]"
                      >
                        Clause Body
                      </label>
                      <textarea
                        id="clause-modal-body"
                        rows={7}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        className="w-full rounded-lg border border-[#475030] bg-[#1D2214] px-3.5 py-2.5 text-[14.5px] leading-[1.6] text-[#F5F2E9] focus:border-[#F2AE1C] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={saving || !editHeading.trim() || !editBody.trim()}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#F2AE1C] px-4 py-2.5 text-[13.5px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>{saving ? 'Saving Clause...' : 'Save Clause'}</span>
                    </button>
                  </form>
                ) : (
                  <div className="rounded-lg border border-[#383F25] bg-[#1D2214] p-4 space-y-2.5">
                    <p className="font-mono text-[12px] font-bold uppercase tracking-wider text-[#F2AE1C]">
                      {draft.title}
                    </p>
                    <h4 className="text-[17px] font-bold text-[#F5F2E9]">
                      {activeSection.heading}
                    </h4>
                    <p className="text-[15px] leading-[1.7] text-[#E6E1D3] whitespace-pre-wrap">
                      {activeSection.body}
                    </p>
                  </div>
                )}
              </section>
            )}

            {selectedSheetIdx === 1 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#383F25] pb-2.5">
                  <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                    Full Draft Structure
                  </h3>
                  <span className="font-mono text-[12.5px] text-[#D2CCB8] tabular-nums">
                    {draft.sections.length} clauses
                  </span>
                </div>
                <div className="space-y-2.5">
                  {draft.sections.map((sec, idx) => {
                    const isCurrent = idx === safeIndex;
                    return (
                      <button
                        key={`${sec.heading}_${idx}`}
                        type="button"
                        onClick={() => {
                          onSelectClause(idx);
                          setSelectedSheetIdx(0);
                        }}
                        className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                          isCurrent
                            ? 'border-[#F2AE1C] bg-[#F2AE1C]/15'
                            : 'border-[#383F25] bg-[#1D2214] hover:border-[#F2AE1C]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[12px] font-bold text-[#F2AE1C] tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-mono text-[11.5px] text-[#D2CCB8]">
                            {isCurrent ? 'Active' : 'Inspect →'}
                          </span>
                        </div>
                        <p className="mt-1 text-[15px] font-semibold text-[#F5F2E9]">
                          {sec.heading}
                        </p>
                        <p className="mt-1 text-[13.5px] leading-[1.5] text-[#D2CCB8] line-clamp-2">
                          {sec.body}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {selectedSheetIdx === 2 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#F2AE1C]/25 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
                    <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                      Regulatory Alignment &amp; Assumptions
                    </h3>
                  </div>
                </div>

                {draft.regulatoryNotes.length > 0 && (
                  <div className="rounded-lg border border-[#F2AE1C]/30 bg-[#222717] p-4 space-y-2">
                    <p className="font-mono text-[12px] font-bold uppercase tracking-wider text-[#F2AE1C]">
                      Regulatory Alignment Notes
                    </p>
                    <ul className="space-y-1.5 text-[14px] leading-[1.6] text-[#FDE68A] list-disc pl-5">
                      {draft.regulatoryNotes.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {draft.assumptions.length > 0 && (
                  <div className="rounded-lg border border-[#383F25] bg-[#1D2214] p-4 space-y-2">
                    <p className="font-mono text-[12px] font-bold uppercase tracking-wider text-[#D2CCB8]">
                      Drafting Assumptions
                    </p>
                    <ul className="space-y-1.5 text-[14px] leading-[1.6] text-[#E6E1D3] list-disc pl-5">
                      {draft.assumptions.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {draft.missingInfoWarnings.length > 0 && (
                  <div className="rounded-lg border border-[#C83A2E]/35 bg-[#261813] p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-[#C83A2E]" aria-hidden="true" />
                      <p className="font-mono text-[12px] font-bold uppercase tracking-wider text-[#FDB4A6]">
                        Needs Human Verification
                      </p>
                    </div>
                    <ul className="space-y-1.5 text-[14px] leading-[1.6] text-[#FDB4A6] list-disc pl-5">
                      {draft.missingInfoWarnings.map((warn, idx) => (
                        <li key={idx}>{warn}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {selectedSheetIdx === 3 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#383F25] pb-2.5">
                  <h3 className="text-[16px] font-semibold text-[#F5F2E9]">
                    Governance Completeness Checklist
                  </h3>
                  <span className="font-mono text-[12.5px] text-[#F2AE1C] tabular-nums">
                    {completedCount}/{totalChecklist}
                  </span>
                </div>

                {draft.completenessChecklist.length === 0 ? (
                  <p className="text-[14px] text-[#D2CCB8]">
                    No checklist items attached to this draft.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {draft.completenessChecklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-start gap-3 rounded-lg border border-[#383F25] bg-[#1D2214] p-3.5 cursor-pointer hover:border-[#F2AE1C]/60"
                      >
                        <input
                          type="checkbox"
                          checked={item.completed}
                          onChange={() => {
                            const updated = draft.completenessChecklist.map((c) =>
                              c.id === item.id ? { ...c, completed: !c.completed } : c
                            );
                            void onToggleChecklist(updated);
                          }}
                          className="mt-1 h-4 w-4 rounded border-[#68724A] accent-[#F2AE1C]"
                        />
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-[14.5px] font-semibold text-[#F5F2E9]">
                            {item.item}
                          </p>
                          {item.note && (
                            <p className="text-[13px] text-[#D2CCB8]">{item.note}</p>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                )}

                {canSubmit && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleWorkflowSubmit()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#F2AE1C] px-4 py-2.5 text-[14px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {submitting
                        ? 'Submitting for Review...'
                        : 'Submit Draft for Governance Review'}
                    </span>
                  </button>
                )}
              </section>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

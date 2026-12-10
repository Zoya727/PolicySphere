import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { resolveDossierCards, verdictTone } from '../lib/dossierCards';
import type { Citation, Institution, QueryLog } from '../types/policy';
import { FrostedFolderLookbook, type FolderSheet } from './ui/frosted-folder-lookbook';

interface PolicyClauseFolderModalProps {
  isOpen: boolean;
  loading: boolean;
  slowRetryNote: boolean;
  question: string;
  institution: Institution;
  queryLog: QueryLog | null;
  error: string;
  folderOpen: boolean;
  onFolderOpenChange: (open: boolean) => void;
  onClose: () => void;
  onJumpToCitation: (citation: Citation) => void;
  onFeedback?: (log: QueryLog, choice: 'helpful' | 'not_helpful') => Promise<void>;
  onEscalateQuery?: (log: QueryLog) => Promise<void>;
  onOpenTriageQueue: () => void;
}

export function PolicyClauseFolderModal({
  isOpen,
  loading,
  slowRetryNote,
  institution,
  queryLog,
  error,
  folderOpen,
  onFolderOpenChange,
  onClose,
  onJumpToCitation,
  onOpenTriageQueue,
}: PolicyClauseFolderModalProps) {
  const [selectedCardIdx, setSelectedCardIdx] = useState(0);

  useEffect(() => {
    setSelectedCardIdx(0);
  }, [queryLog?.id, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const dossier = useMemo(
    () => (queryLog ? resolveDossierCards(queryLog, institution) : null),
    [queryLog, institution]
  );

  const sheets = useMemo<FolderSheet[]>(() => {
    if (loading || !queryLog || !dossier) {
      // Load cards only after Gemini analysis finishes
      return [];
    }

    const pCit = dossier.problemClause.citation;
    const rCit = dossier.relatedClause.citation;
    const sCit = dossier.solutionCard.citation;
    const legalVerdict = dossier.legalityVerification.verdict;
    const legalTone = verdictTone(legalVerdict);

    return [
      {
        code: pCit ? `${pCit.sectionNumber} · p.${pCit.pageNumber}` : 'No Rule',
        title: pCit ? pCit.documentTitle : institution.shortCode,
        detail: dossier.problemClause.headline,
        statusKicker: '01 · Problem Clause',
        tone: pCit ? 'problem' : 'missing',
        clauseQuote: pCit ? `“${dossier.problemClause.body}”` : dossier.problemClause.body,
        actionLabel: pCit ? `Open p.${pCit.pageNumber} in Reader →` : 'Inspect Gap →',
      },
      {
        code: rCit ? `${rCit.sectionNumber} · p.${rCit.pageNumber}` : 'No Match',
        title: rCit ? rCit.documentTitle : 'Cross-Policy Check',
        detail: dossier.relatedClause.headline,
        statusKicker: '02 · Related Clause',
        tone: rCit ? 'related' : 'review',
        clauseQuote: rCit ? `“${dossier.relatedClause.body}”` : dossier.relatedClause.body,
        actionLabel: rCit ? `Open p.${rCit.pageNumber} in Reader →` : 'View Details →',
      },
      {
        code: sCit ? `Via ${sCit.sectionNumber}` : 'Guidance',
        title: dossier.solutionCard.headline,
        detail: sCit ? sCit.documentTitle : 'Compliance Path',
        statusKicker: '03 · Solution (Clause Escape)',
        tone: 'verified',
        clauseQuote: dossier.solutionCard.body,
        actionLabel: sCit
          ? `Open Supporting p.${sCit.pageNumber} →`
          : queryLog.escalatedTicketId
            ? 'Open Faculty Queue →'
            : undefined,
      },
      {
        code: 'Gemini Audit',
        title: legalVerdict || 'Verification',
        detail: dossier.legalityVerification.conditions || 'Institutional compliance check',
        statusKicker: '04 · Legal or Illegal Check',
        tone: legalTone,
        verdictBadge: legalVerdict || 'Conditional / Requires Approval',
        clauseQuote: dossier.legalityVerification.body,
        actionLabel: queryLog.escalatedTicketId ? 'Review in Queue →' : undefined,
      },
    ];
  }, [loading, queryLog, dossier, institution.shortCode]);

  if (!isOpen) return null;

  const partCitations: Array<Citation | undefined> = dossier
    ? [
        dossier.problemClause.citation,
        dossier.relatedClause.citation,
        dossier.solutionCard.citation,
        dossier.legalityVerification.citation,
      ]
    : [];

  function handleActionTrigger(index: number) {
    setSelectedCardIdx(index);
    const cit = partCitations[index];
    if (cit && (index === 0 || index === 1 || index === 2)) {
      onClose();
      onJumpToCitation(cit);
    } else if (index === 3 && queryLog?.escalatedTicketId) {
      onClose();
      onOpenTriageQueue();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Policy clause dossier folder"
      data-testid="clause-folder-dialog"
      className="fixed inset-0 z-50 w-screen h-[100dvh] bg-[#828B54] overflow-hidden"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close policy folder dialog"
        className="absolute top-4 right-4 z-20 inline-flex items-center gap-1.5 rounded-lg border border-[#475030] bg-[#14170D]/90 px-3.5 py-2 text-[13px] font-medium text-[#C5BFA8] hover:border-[#8C8772] hover:text-[#F5F2E9] transition-colors backdrop-blur-sm"
      >
        <span className="hidden sm:inline">Back to Search</span>
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      {error && (
        <div
          role="alert"
          className="absolute top-4 left-4 right-20 sm:right-auto sm:max-w-md z-20 rounded-lg border border-[#C83A2E]/50 bg-[#261813]/95 px-4 py-2.5 text-[13px] text-[#FDB4A6] shadow-lg"
        >
          {error}
        </div>
      )}

      <div className="w-full h-full">
        <FrostedFolderLookbook
          title={`${institution.shortCode} FILE`}
          subtitle={loading ? 'Gemini Analysing' : '4-Part Legal Dossier'}
          line={
            loading
              ? 'Evaluating institutional corpus...'
              : queryLog
                ? `${new Date(queryLog.timestamp).toLocaleDateString()} · ${institution.shortCode}`
                : 'Institutional Register'
          }
          footer={loading ? 'Pending AI Audit' : '4 Verified Parts'}
          wordmark="Policy"
          sheets={sheets}
          openLabel="Open 4-part folder"
          closeLabel="Close folder"
          loadingLabel={
            slowRetryNote
              ? 'High demand — retrying Gemini legal analysis...'
              : 'Gemini is analysing clauses before opening cards...'
          }
          tint="#F2AE1C"
          paper="#F5F2E9"
          background="#828B54"
          open={loading ? false : folderOpen}
          onOpenChange={onFolderOpenChange}
          selectedIndex={selectedCardIdx}
          closeOnEscape={false}
          height="100%"
          onSheetClick={(_sheet, index) => {
            setSelectedCardIdx(index);
          }}
          onActionClick={(_sheet, index) => {
            handleActionTrigger(index);
          }}
        />
      </div>
    </div>
  );
}

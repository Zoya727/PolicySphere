import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Flag,
  Mic,
  Play,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Table2,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  analyzeExcelInAsk,
  askPolicyQuestion,
  submitQueryFeedback,
  transcribeVoiceAudio,
} from '../api/client';
import { formatLineRange } from '../lib/lineNumbers';
import type {
  Citation,
  ClarificationTicket,
  ExcelFindingStatus,
  Institution,
  PolicyDocument,
  QueryLog,
  UserRole,
} from '../types/policy';
import { StatusBadge } from './StatusBadge';
import GlyphMoundVoiceInput, {
  type GlyphMoundVariant,
  type GlyphMoundVoiceInputHandle,
  type Phase,
} from './ui/glyph-mound-voice-input';

interface AskWorkspaceViewProps {
  institution: Institution;
  documents: PolicyDocument[];
  role: UserRole;
  userName: string;
  onQueryCompleted: (log: QueryLog, autoTicket?: ClarificationTicket) => void;
  onDocumentUploaded?: (doc: PolicyDocument) => void;
  onOpenDocument?: (docId: string) => void;
  onJumpToCitation: (citation: Citation) => void;
  onEscalateQuery: (log: QueryLog) => Promise<void>;
  onOpenTriageQueue: () => void;
  initialQuestion?: string | null;
  onInitialQuestionConsumed?: () => void;
}

type MicPermissionState = 'checking' | 'prompt' | 'granted' | 'denied' | 'unsupported';

interface ScenarioFlashcard {
  id: string;
  title: string;
  category: string;
  prompt: string;
  shadowClass: string;
  badgeText: string;
  isAbstentionCheck?: boolean;
}

const SAMPLE_VOICE_PHRASE =
  'My attendance is 68% due to hospitalized medical leave—am I eligible to sit for semester exams?';

const SCENARIO_FLASHCARDS: ScenarioFlashcard[] = [
  {
    id: 'card_attendance',
    title: 'Attendance & Medical Leave',
    category: 'Attendance Policy',
    prompt:
      'My attendance is 68% due to hospitalized medical leave—am I eligible to sit for semester exams?',
    shadowClass: 'shadow-offset-blue',
    badgeText: 'Scenario 01',
  },
  {
    id: 'card_exams',
    title: 'Examinations & Re-Evaluation',
    category: 'Examination Regulations',
    prompt:
      'What is the deadline and fee process to apply for answer-script re-evaluation or a make-up exam?',
    shadowClass: 'shadow-offset-blue',
    badgeText: 'Scenario 02',
  },
  {
    id: 'card_projects',
    title: 'Project & Assignment Submissions',
    category: 'Project Submissions',
    prompt:
      'What penalty applies if a capstone report is submitted 36 hours late without prior approval?',
    shadowClass: 'shadow-offset-blue',
    badgeText: 'Scenario 03',
  },
  {
    id: 'card_integrity',
    title: 'Academic Integrity & AI Usage',
    category: 'Integrity & AI Code',
    prompt:
      'If I use an AI tool to debug code in my lab project, how must I disclose it to avoid plagiarism?',
    shadowClass: 'shadow-offset-blue',
    badgeText: 'Scenario 04',
  },
  {
    id: 'card_abstention',
    title: 'Unsupported Rule / Abstention Check',
    category: 'Strict Grounding Guardrail',
    prompt: 'What is the university policy for keeping a pet bird inside campus hostels?',
    shadowClass: 'shadow-offset-crimson',
    badgeText: 'Scenario 05 · Abstention',
    isAbstentionCheck: true,
  },
];

const EXCEL_QUICK_PROMPTS = [
  'Check every row against active policies & flag violations',
  'Summarize all worksheets and key thresholds',
  'Highlight rows needing Faculty or Dean approval',
];

function getExcelFindingBadgeClass(status: ExcelFindingStatus): string {
  switch (status) {
    case 'Flagged / Non-Compliant':
      return 'border-[#C83A2E]/60 bg-[#C83A2E]/20 text-[#FDB4A6]';
    case 'Needs Review':
      return 'border-[#FBBF24]/60 bg-[#FBBF24]/15 text-[#FDE68A]';
    case 'Compliant':
      return 'border-[#F2AE1C]/60 bg-[#F2AE1C]/20 text-[#FDE68A]';
    default:
      return 'border-[#68724A]/60 bg-[#2C331E] text-[#E6E1D3]';
  }
}

function getPlainOutcomeLabel(log: QueryLog): string {
  if (log.status === 'Not Found') return 'Not in Policy';
  if (log.status === 'Needs Human Confirmation') return 'Sent for Faculty Review';
  return 'Answered from Policy';
}

export function AskWorkspaceView({
  institution,
  documents,
  role,
  userName,
  onQueryCompleted,
  onDocumentUploaded,
  onOpenDocument,
  onJumpToCitation,
  onEscalateQuery,
  onOpenTriageQueue,
  initialQuestion,
  onInitialQuestionConsumed,
}: AskWorkspaceViewProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [progressStep, setProgressStep] = useState(0);
  const [error, setError] = useState('');
  const [activeLog, setActiveLog] = useState<QueryLog | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState('');
  const [escalating, setEscalating] = useState(false);

  const responseStageRef = useRef<HTMLDivElement | null>(null);

  // Excel (.xlsx/.xls) workbook analysis state
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [indexWorkbookAsDoc, setIndexWorkbookAsDoc] = useState(false);
  const [excelDragActive, setExcelDragActive] = useState(false);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  // Voice controls state
  const voiceRef = useRef<GlyphMoundVoiceInputHandle>(null);
  const pendingMicStartRef = useRef(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceVariant, setVoiceVariant] = useState<GlyphMoundVariant>('glyph');
  const [voicePhase, setVoicePhase] = useState<Phase>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [autoSubmitVoice, setAutoSubmitVoice] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [micPermission, setMicPermission] = useState<MicPermissionState>('checking');
  const [requestingMic, setRequestingMic] = useState(false);
  const autoSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Batch verification state across the 5 scenario cards
  const [suiteRunning, setSuiteRunning] = useState(false);
  const [suiteProgress, setSuiteProgress] = useState({ done: 0, total: 0 });
  const [cardOutcomes, setCardOutcomes] = useState<Record<string, QueryLog>>({});

  useEffect(() => {
    setActiveLog(null);
    setCardOutcomes({});
    setSuiteProgress({ done: 0, total: 0 });
    setError('');
    setExcelFile(null);
    setActiveSheetIdx(0);
  }, [institution.id]);

  useEffect(() => {
    const q = initialQuestion?.trim();
    if (!q) return;
    onInitialQuestionConsumed?.();
    void runPolicySearch(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  useEffect(() => {
    if (!loading) {
      setProgressStep(0);
      return;
    }
    setProgressStep(1);
    const t1 = setTimeout(() => setProgressStep(2), 550);
    const t2 = setTimeout(() => setProgressStep(3), 1300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [loading]);

  useEffect(() => {
    if (voiceOpen && !previewMode && pendingMicStartRef.current) {
      pendingMicStartRef.current = false;
      voiceRef.current?.toggle();
    }
  }, [voiceOpen, previewMode]);

  useEffect(() => {
    return () => {
      if (autoSubmitTimerRef.current) clearTimeout(autoSubmitTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      return;
    }
    let active = true;
    let statusObj: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((res) => {
          if (!active) return;
          statusObj = res;
          setMicPermission(
            res.state === 'granted' ? 'granted' : res.state === 'denied' ? 'denied' : 'prompt'
          );
          res.onchange = () => {
            if (!active) return;
            setMicPermission(
              res.state === 'granted' ? 'granted' : res.state === 'denied' ? 'denied' : 'prompt'
            );
          };
        })
        .catch(() => {
          if (active) setMicPermission('prompt');
        });
    } else {
      setMicPermission('prompt');
    }
    return () => {
      active = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, []);

  async function requestMicrophonePermission(startDictationAfter = false) {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      setVoiceError('Microphone capture is not supported in this browser.');
      return;
    }
    setRequestingMic(true);
    setVoiceError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) {
        track.stop();
      }
      setMicPermission('granted');
      if (startDictationAfter) {
        if (previewMode) setPreviewMode(false);
        setVoiceOpen(true);
        setTimeout(() => voiceRef.current?.toggle(), 60);
      }
    } catch (err) {
      const isDenied =
        err instanceof Error &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      setMicPermission(isDenied ? 'denied' : 'prompt');
      setVoiceError(
        isDenied
          ? 'Microphone access is blocked. Enable microphone permission in your browser site settings and retry.'
          : 'No active microphone device detected.'
      );
    } finally {
      setRequestingMic(false);
    }
  }

  async function handleSelectExcelFile(selected: File | null) {
    if (!selected) return;
    const ext = selected.name.toLowerCase().split('.').pop() || '';
    if (ext !== 'xlsx' && ext !== 'xls') {
      setError(`Unsupported workbook ".${ext}". Please attach a .xlsx or .xls Excel file.`);
      return;
    }
    setError('');
    try {
      const bytes = await selected.arrayBuffer();
      const bufferedFile = new File([bytes], selected.name, {
        type:
          selected.type ||
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      setExcelFile(bufferedFile);
    } catch {
      setError(`Unable to read "${selected.name}" from disk. Please re-select the file.`);
    }
  }

  async function runExcelAnalysis(promptText: string, fileToAnalyze: File) {
    if (loading) return;
    const cleanQ = promptText.trim();
    const displayLabel = cleanQ
      ? `[${fileToAnalyze.name}] ${cleanQ}`
      : `Full policy & compliance audit of ${fileToAnalyze.name}`;

    setPendingQuestion(displayLabel);
    setActiveCardId(null);
    setError('');
    setVoiceError('');
    setLoading(true);
    setActiveSheetIdx(0);

    setTimeout(() => {
      responseStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);

    try {
      const fd = new FormData();
      fd.append('file', fileToAnalyze);
      fd.append('institutionId', institution.id);
      fd.append('question', cleanQ);
      fd.append('indexAsDocument', String(indexWorkbookAsDoc));
      fd.append('role', role);
      fd.append('userName', userName);

      const res = await analyzeExcelInAsk(fd);
      setActiveLog(res.queryLog);
      if (res.indexedDocument && onDocumentUploaded) {
        onDocumentUploaded(res.indexedDocument);
      }
      onQueryCompleted(res.queryLog, res.autoTicket);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze Excel workbook.');
    } finally {
      setLoading(false);
    }
  }

  async function runPolicySearch(promptText: string, cardId: string | null = null) {
    if (loading) return;
    if (excelFile && !cardId) {
      await runExcelAnalysis(promptText, excelFile);
      return;
    }
    const cleanQ = promptText.trim();
    if (!cleanQ) {
      setError('Please enter a policy question, attach an .xlsx workbook, or select a scenario.');
      return;
    }
    setQuestion(cleanQ);
    setPendingQuestion(cleanQ);
    setActiveCardId(cardId);
    setError('');
    setVoiceError('');
    setLoading(true);

    setTimeout(() => {
      responseStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);

    try {
      const res = await askPolicyQuestion({
        institutionId: institution.id,
        question: cleanQ,
        categoryFilter: 'All',
        role,
        userName,
      });
      setActiveLog(res.queryLog);
      if (cardId) {
        setCardOutcomes((prev) => ({ ...prev, [cardId]: res.queryLog }));
      }
      onQueryCompleted(res.queryLog, res.autoTicket);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete policy search.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRunAllScenarios() {
    if (suiteRunning || loading) return;
    setError('');
    setSuiteRunning(true);
    setSuiteProgress({ done: 0, total: SCENARIO_FLASHCARDS.length });

    for (let i = 0; i < SCENARIO_FLASHCARDS.length; i++) {
      const card = SCENARIO_FLASHCARDS[i];
      setActiveCardId(card.id);
      try {
        const res = await askPolicyQuestion({
          institutionId: institution.id,
          question: card.prompt,
          categoryFilter: 'All',
          role,
          userName,
        });
        setCardOutcomes((prev) => ({ ...prev, [card.id]: res.queryLog }));
        setActiveLog(res.queryLog);
        setPendingQuestion(card.prompt);
        onQueryCompleted(res.queryLog, res.autoTicket);
      } catch (err) {
        setError(
          err instanceof Error
            ? `Scenario "${card.title}" failed: ${err.message}`
            : 'Automated scenario run failed.'
        );
        break;
      } finally {
        setSuiteProgress({ done: i + 1, total: SCENARIO_FLASHCARDS.length });
      }
    }
    setActiveCardId(null);
    setSuiteRunning(false);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (autoSubmitTimerRef.current) {
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
    await runPolicySearch(question, null);
  }

  function handleVoiceTranscript(transcript: string) {
    const clean = transcript.trim();
    if (!clean) return;
    setQuestion(clean);
    setError('');
    setVoiceError('');

    if (!previewMode && autoSubmitVoice) {
      if (autoSubmitTimerRef.current) clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = setTimeout(() => {
        autoSubmitTimerRef.current = null;
        void runPolicySearch(clean, null);
      }, 850);
    }
  }

  async function handleFeedback(log: QueryLog, choice: 'helpful' | 'not_helpful') {
    try {
      const updated = await submitQueryFeedback(institution.id, log.id, choice);
      if (activeLog?.id === updated.id) setActiveLog(updated);
      onQueryCompleted(updated);
    } catch {
      // Ignore transient feedback error
    }
  }

  async function handleEscalate(log: QueryLog) {
    setEscalating(true);
    try {
      await onEscalateQuery(log);
    } finally {
      setEscalating(false);
    }
  }

  const isListening = voicePhase === 'listening';
  const isThinking = voicePhase === 'thinking';
  const publishedCount = documents.filter((d) => d.status === 'Official / Published').length;
  const activeExcelReport = activeLog?.excelAnalysis;
  const activeExcelSheet = activeExcelReport?.sheets[activeSheetIdx] || activeExcelReport?.sheets[0];

  return (
    <div className="space-y-8">
      {/* Bold Graphic Search, Excel Analysis & Voice Hero Stage */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setExcelDragActive(true);
        }}
        onDragLeave={() => setExcelDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setExcelDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) {
            handleSelectExcelFile(dropped);
          }
        }}
        className={`rounded-xl border-2 bg-olive-panel p-6 md:p-8 shadow-offset-ink space-y-5 transition-colors ${
          excelDragActive ? 'border-[#F2AE1C] ring-2 ring-[#14170D]' : 'border-[#14170D]'
        }`}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="inline-block rounded bg-[#14170D] px-2.5 py-0.5 font-mono text-[12.5px] font-semibold uppercase tracking-wider text-[#F2AE1C]">
              {institution.shortCode} · Grounded Institutional Policy &amp; Excel Analyzer
            </p>
            <h1 className="font-display text-4xl sm:text-5xl text-[#14170D] tracking-wide uppercase">
              Ask Institutional Policies
            </h1>
            <p className="text-[15px] font-medium leading-relaxed text-[#14170D]/90">
              Ask policy questions or attach a{' '}
              <span className="rounded bg-[#14170D] px-1.5 py-0.5 font-mono text-[13px] font-bold text-[#F2AE1C]">
                .xlsx
              </span>{' '}
              workbook to audit rows against your indexed {publishedCount} published{' '}
              {institution.shortCode} policy document{publishedCount === 1 ? '' : 's'} with exact
              page &amp; line citations.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#F2AE1C]/55 bg-[#14170D] px-4 py-2.5 text-[14px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] hover:bg-[#242A19] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
              <span>{excelFile ? 'Change .xlsx' : 'Analyze .xlsx Excel'}</span>
            </button>

            <button
              type="button"
              onClick={() => setVoiceOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#475030] bg-[#14170D] px-4 py-2.5 text-[14px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
              <span>{voiceOpen ? 'Hide Voice Studio' : 'Voice Dictation'}</span>
              {voiceOpen ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xls"
          aria-label="Upload Excel workbook for analysis"
          onClick={(e) => {
            e.currentTarget.value = '';
          }}
          onChange={(e) => {
            const f = e.target.files?.[0] || null;
            void handleSelectExcelFile(f);
          }}
          className="sr-only"
        />

        {/* High-Contrast Search Input */}
        <form
          onSubmit={handleFormSubmit}
          className="flex flex-col gap-2.5 rounded-xl border-2 border-[#14170D] bg-[#F5F2E9] p-2.5 shadow-offset-blue sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <label htmlFor="policy-search-input" className="sr-only">
              Enter your policy question or Excel analysis prompt
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#464239]"
              aria-hidden="true"
            />
            <input
              id="policy-search-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                excelFile
                  ? `Ask about ${excelFile.name} (or leave blank for full policy audit)...`
                  : 'Ask about attendance, exam re-evaluation, late submissions, or drop an .xlsx file...'
              }
              className="w-full bg-transparent py-3 pr-4 pl-11 text-[16px] font-medium text-[#14170D] placeholder:text-[#5B564C] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              disabled={loading}
              aria-label="Attach .xlsx Excel file"
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-3.5 py-3 text-[14px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                excelFile
                  ? 'border-[#14170D] bg-[#FEF3C7] text-[#14170D]'
                  : 'border-[#14170D]/30 bg-white text-[#14170D] hover:border-[#14170D]'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4 text-[#B47B09]" aria-hidden="true" />
              <span>.xlsx</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (autoSubmitTimerRef.current) {
                  clearTimeout(autoSubmitTimerRef.current);
                  autoSubmitTimerRef.current = null;
                }
                setVoiceError('');
                if (previewMode) {
                  setPreviewMode(false);
                }
                if (voiceOpen && !previewMode && voiceRef.current) {
                  voiceRef.current.toggle();
                } else {
                  pendingMicStartRef.current = true;
                  setVoiceOpen(true);
                }
              }}
              disabled={loading || isThinking || requestingMic}
              aria-label={isListening ? 'Stop voice prompt' : 'Speak policy prompt'}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-4 py-3 text-[14px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                isListening
                  ? 'border-[#C83A2E] bg-[#C83A2E] text-[#F5F2E9]'
                  : 'border-[#14170D] bg-[#14170D] text-[#F5F2E9] hover:bg-[#2C331E]'
              }`}
            >
              {isListening ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Stop</span>
                </>
              ) : isThinking ? (
                <>
                  <Mic className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
                  <span>Transcribing...</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
                  <span>{requestingMic ? 'Asking...' : 'Speak'}</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-6 py-3 text-[15px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>
                {loading
                  ? excelFile
                    ? 'Analyzing Excel...'
                    : 'Checking Policies...'
                  : excelFile
                    ? 'Analyze Excel'
                    : 'Ask PolicySphere'}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>

        {/* Attached Excel (.xlsx) Workbook Bar */}
        {excelFile && (
          <div className="rounded-xl border border-[#F2AE1C]/55 bg-[#14170D]/95 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#F2AE1C]/45 bg-[#F2AE1C]/15 text-[#F2AE1C]">
                  <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-[#F5F2E9] truncate">{excelFile.name}</p>
                  <p className="font-mono text-[12.5px] text-[#FDE68A] tabular-nums">
                    {(excelFile.size / 1024).toFixed(1)} KB · Ready to parse all sheets &amp; cross-check against {institution.shortCode} policies
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[#E6E1D3] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={indexWorkbookAsDoc}
                    onChange={(e) => setIndexWorkbookAsDoc(e.target.checked)}
                    className="h-4 w-4 rounded border-[#475030] accent-[#F2AE1C]"
                  />
                  <span>Also index workbook in Policy Register</span>
                </label>

                <button
                  type="button"
                  onClick={() => setExcelFile(null)}
                  aria-label="Remove attached Excel workbook"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#475030] bg-[#242A19] px-2.5 py-1.5 text-[13px] font-medium text-[#FDB4A6] hover:border-[#C83A2E] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[#383F25] pt-3">
              <span className="font-mono text-[12px] uppercase tracking-wider text-[#B5B09B]">
                Quick Analysis:
              </span>
              {EXCEL_QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setQuestion(qp);
                    void runExcelAnalysis(qp, excelFile);
                  }}
                  className="rounded-lg border border-[#475030] bg-[#242A19] px-3 py-1.5 text-[13px] font-medium text-[#FDE68A] hover:border-[#F2AE1C] hover:bg-[#2C331E] disabled:opacity-50 cursor-pointer"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Voice Studio & Mic Permission Panel */}
        {voiceOpen && (
          <div className="rounded-xl border border-[#475030] bg-[#14170D]/95 p-5 space-y-4">
            {(micPermission === 'prompt' || micPermission === 'denied') && !previewMode && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#475030] bg-[#1D2214] px-4 py-3 text-[14px]">
                <div className="flex items-center gap-2 text-[#F5F2E9] min-w-0">
                  {micPermission === 'denied' ? (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#C83A2E]" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4 shrink-0 text-[#F2AE1C]" aria-hidden="true" />
                  )}
                  <span>
                    {micPermission === 'denied'
                      ? 'Microphone access is blocked in browser site settings.'
                      : 'Allow microphone permission to dictate your policy question.'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={requestingMic}
                  onClick={() => void requestMicrophonePermission(false)}
                  className="rounded-lg bg-[#F2AE1C] px-3.5 py-1.5 text-[13px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {requestingMic
                    ? 'Requesting...'
                    : micPermission === 'denied'
                      ? 'Retry Permission'
                      : 'Allow Microphone'}
                </button>
              </div>
            )}

            <div className="mx-auto w-full max-w-[480px] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#D2CCB8]">
                <span>
                  {previewMode
                    ? 'Visual Preview'
                    : isListening
                      ? 'Listening — Tap Stop When Finished'
                      : isThinking
                        ? 'Transcribing & Resolving Prompt'
                        : voicePhase === 'done'
                          ? 'Transcript Ready'
                          : micPermission === 'granted'
                            ? 'Microphone Ready'
                            : 'Tap Mic Key to Speak'}
                </span>
                <div className="flex items-center gap-2">
                  <div
                    role="group"
                    aria-label="Voice visualizer style"
                    className="flex items-center gap-0.5 rounded-lg border border-[#475030] bg-[#1D2214] p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setVoiceVariant('glyph')}
                      className={`rounded-md px-2.5 py-1 text-[13px] font-medium whitespace-nowrap cursor-pointer ${
                        voiceVariant === 'glyph'
                          ? 'bg-[#383F25] text-[#F5F2E9]'
                          : 'text-[#D2CCB8] hover:text-[#F5F2E9]'
                      }`}
                    >
                      Glyph
                    </button>
                    <button
                      type="button"
                      onClick={() => setVoiceVariant('dots')}
                      className={`rounded-md px-2.5 py-1 text-[13px] font-medium whitespace-nowrap cursor-pointer ${
                        voiceVariant === 'dots'
                          ? 'bg-[#383F25] text-[#F5F2E9]'
                          : 'text-[#D2CCB8] hover:text-[#F5F2E9]'
                      }`}
                    >
                      Dots
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAutoSubmitVoice((v) => !v)}
                    aria-pressed={autoSubmitVoice}
                    className="rounded-lg border border-[#475030] bg-[#242A19] px-2.5 py-1 text-[13px] font-medium text-[#F5F2E9] whitespace-nowrap cursor-pointer"
                  >
                    {autoSubmitVoice ? 'Auto-ask: On' : 'Auto-ask: Off'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setVoiceError('');
                      setPreviewMode((p) => !p);
                    }}
                    aria-pressed={previewMode}
                    className="rounded-lg border border-[#475030] bg-[#242A19] px-2.5 py-1 text-[13px] font-medium text-[#F2AE1C] whitespace-nowrap cursor-pointer"
                  >
                    {previewMode ? 'Use Mic' : 'Demo'}
                  </button>
                </div>
              </div>

              <GlyphMoundVoiceInput
                ref={voiceRef}
                variant={voiceVariant}
                liveVoice={!previewMode}
                autoPlay={previewMode}
                embedded
                maxWidth={480}
                phrase={SAMPLE_VOICE_PHRASE}
                placeholder="Tap the key and speak"
                listeningLabel="Listening…"
                onTranscribeAudio={transcribeVoiceAudio}
                onPermissionChange={(next) => setMicPermission(next)}
                onPhaseChange={setVoicePhase}
                onError={(msg) => setVoiceError(msg)}
                onTranscript={handleVoiceTranscript}
              />
            </div>
          </div>
        )}

        {(error || voiceError) && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border-2 border-[#C83A2E] bg-[#14170D] px-5 py-3.5 text-[15px] text-[#FDB4A6]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-[#C83A2E]" aria-hidden="true" />
            <span>{error || voiceError}</span>
          </div>
        )}
      </section>

      {/* Inline Live Viewfinder AI Response Stage */}
      {(loading || activeLog) && (
        <section
          ref={responseStageRef}
          aria-label="Live Grounded AI Response"
          className="viewfinder-stage rounded-xl p-6 md:p-8 space-y-6"
        >
          {loading ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[13px] font-semibold uppercase tracking-wider text-[#F2AE1C]">
                    Live Policy Verification
                  </p>
                  <h2 className="font-display text-3xl text-[#F5F2E9] uppercase tracking-wide mt-1">
                    Checking Official Sources
                  </h2>
                </div>
                <span className="font-mono text-[13px] text-[#F2AE1C] tabular-nums">
                  Step {progressStep} of 3
                </span>
              </div>

              <div className="rounded-lg border border-[#475030] bg-[#1D2214] px-5 py-4 text-[15px] text-[#F5F2E9]">
                &ldquo;{pendingQuestion}&rdquo;
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  {
                    step: 1,
                    title: excelFile
                      ? '1. Parsing .xlsx Sheets & Rows'
                      : '1. Scanning Indexed Pages & Lines',
                  },
                  {
                    step: 2,
                    title: excelFile
                      ? '2. Cross-Checking Active Policies'
                      : '2. Checking Grounding & Abstention',
                  },
                  {
                    step: 3,
                    title: excelFile
                      ? '3. Building Row Audit & Citations'
                      : '3. Linking Policy Page & Line Ranges',
                  },
                ].map((s) => {
                  const active = progressStep >= s.step;
                  return (
                    <div
                      key={s.step}
                      className={`rounded-lg border px-4 py-3 text-[14px] font-semibold transition-colors ${
                        active
                          ? 'border-[#F2AE1C] bg-[#F2AE1C]/15 text-[#F5F2E9]'
                          : 'border-[#383F25] bg-[#14170D] text-[#9A9486]'
                      }`}
                    >
                      {s.title}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : activeLog ? (
            <div className="space-y-6">
              {/* Outcome & Verdict Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#383F25] pb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <StatusBadge label={getPlainOutcomeLabel(activeLog)} />
                  {activeLog.dossierCards?.legalityVerification?.verdict && (
                    <span className="rounded-md border border-[#F2AE1C]/45 bg-[#F2AE1C]/15 px-3 py-1 text-[13px] font-semibold text-[#FDE68A]">
                      {activeLog.dossierCards.legalityVerification.verdict}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleFeedback(activeLog, 'helpful')}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeLog.feedback === 'helpful'
                        ? 'border-[#F2AE1C] bg-[#F2AE1C]/20 text-[#FDE68A]'
                        : 'border-[#475030] bg-[#1D2214] text-[#E6E1D3] hover:border-[#F2AE1C]'
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Helpful</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFeedback(activeLog, 'not_helpful')}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeLog.feedback === 'not_helpful'
                        ? 'border-[#C83A2E] bg-[#C83A2E]/20 text-[#FDB4A6]'
                        : 'border-[#475030] bg-[#1D2214] text-[#E6E1D3] hover:border-[#C83A2E]'
                    }`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Needs Clarification</span>
                  </button>
                  {activeLog.escalatedTicketId ? (
                    <button
                      type="button"
                      onClick={onOpenTriageQueue}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F2AE1C] px-3.5 py-1.5 text-[13px] font-bold text-[#14170D] hover:bg-[#F8C446] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>View in Faculty Queue</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={escalating}
                      onClick={() => void handleEscalate(activeLog)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C83A2E]/50 bg-[#C83A2E]/15 px-3.5 py-1.5 text-[13px] font-semibold text-[#FDB4A6] hover:bg-[#C83A2E]/25 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{escalating ? 'Sending...' : 'Send to Faculty Review'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Ivory High-Contrast Grounded Answer Card */}
              <div
                className={`cream-card rounded-xl p-6 space-y-4 ${
                  activeLog.status === 'Not Found'
                    ? 'shadow-offset-crimson'
                    : 'shadow-offset-blue'
                }`}
              >
                <div className="space-y-1">
                  <p className="font-mono text-[12.5px] font-bold uppercase tracking-wider text-[#464239]">
                    Asked Question
                  </p>
                  <p className="text-[17px] font-bold text-[#14170D]">{activeLog.question}</p>
                </div>

                <div className="border-t border-[#14170D]/15 pt-4 space-y-2">
                  <p className="font-mono text-[12.5px] font-bold uppercase tracking-wider text-[#464239]">
                    Grounded Policy Answer
                  </p>
                  <p className="text-[16px] leading-[1.65] text-[#14170D]">
                    {activeLog.simplifiedExplanation}
                  </p>
                </div>

                <div className="rounded-lg border border-[#14170D]/20 bg-white/80 px-4 py-3 text-[13.5px] font-medium text-[#2F2C26]">
                  <ShieldCheck
                    className="mr-1.5 inline h-4 w-4 text-[#14170D] align-text-bottom"
                    aria-hidden="true"
                  />
                  {activeLog.guardrailNote}
                </div>
              </div>

              {/* Excel Workbook Sheet Inspector & Row Findings */}
              {activeExcelReport && (
                <div className="space-y-5">
                  <div className="rounded-xl border border-[#475030] bg-[#1D2214] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Table2 className="h-5 w-5 text-[#F2AE1C] shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <h3 className="text-[17px] font-bold text-[#F5F2E9] truncate">
                            Excel Workbook Breakdown: {activeExcelReport.fileName}
                          </h3>
                          <p className="font-mono text-[13px] text-[#D2CCB8] tabular-nums">
                            {activeExcelReport.totalSheets} worksheet
                            {activeExcelReport.totalSheets === 1 ? '' : 's'} ·{' '}
                            {activeExcelReport.totalRows} data row
                            {activeExcelReport.totalRows === 1 ? '' : 's'}
                          </p>
                        </div>
                      </div>

                      {activeExcelReport.indexedDocumentId && onOpenDocument && (
                        <button
                          type="button"
                          onClick={() => onOpenDocument(activeExcelReport.indexedDocumentId!)}
                          className="inline-flex items-center gap-2 rounded-lg border border-[#F2AE1C] bg-[#F2AE1C]/15 px-3.5 py-2 text-[13px] font-semibold text-[#FDE68A] hover:bg-[#F2AE1C]/25 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <BookOpen className="h-4 w-4" aria-hidden="true" />
                          <span>Open Workbook in Policy Reader</span>
                        </button>
                      )}
                    </div>

                    {activeExcelReport.sheets.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-2">
                          {activeExcelReport.sheets.map((sheet, idx) => (
                            <button
                              key={`${sheet.sheetName}_${idx}`}
                              type="button"
                              onClick={() => setActiveSheetIdx(idx)}
                              className={`rounded-lg border px-3 py-1.5 font-mono text-[13px] font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                idx === activeSheetIdx ||
                                (activeSheetIdx >= activeExcelReport.sheets.length && idx === 0)
                                  ? 'border-[#F2AE1C] bg-[#F2AE1C] text-[#14170D]'
                                  : 'border-[#475030] bg-[#14170D] text-[#E6E1D3] hover:border-[#F2AE1C]/60'
                              }`}
                            >
                              {sheet.sheetName} ({sheet.rowCount}r × {sheet.columnCount}c)
                            </button>
                          ))}
                        </div>

                        {activeExcelSheet && (
                          <div className="overflow-x-auto rounded-lg border border-[#383F25] bg-[#14170D]">
                            <table className="w-full text-left text-[13.5px]">
                              <thead className="border-b border-[#383F25] bg-[#242A19] font-mono text-[12.5px] text-[#F2AE1C]">
                                <tr>
                                  {activeExcelSheet.headers.map((header, hIdx) => (
                                    <th key={`${header}_${hIdx}`} className="px-3.5 py-2.5 whitespace-nowrap">
                                      {header}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#383F25] text-[#E6E1D3]">
                                {activeExcelSheet.previewRows.length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan={Math.max(1, activeExcelSheet.headers.length)}
                                      className="px-3.5 py-4 text-center text-[#B5B09B]"
                                    >
                                      Header-only worksheet (no data rows).
                                    </td>
                                  </tr>
                                ) : (
                                  activeExcelSheet.previewRows.map((row, rIdx) => (
                                    <tr key={rIdx} className="hover:bg-[#242A19]/70">
                                      {row.map((cell, cIdx) => (
                                        <td key={cIdx} className="px-3.5 py-2 whitespace-nowrap">
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {activeExcelReport.findings.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="font-display text-2xl text-[#F5F2E9] uppercase tracking-wide">
                        Sheet &amp; Row Policy Audit Findings ({activeExcelReport.findings.length})
                      </h3>
                      <div className="grid gap-3 md:grid-cols-2">
                        {activeExcelReport.findings.map((finding, fIdx) => (
                          <div
                            key={`${finding.sheetName}_${finding.rowRef}_${fIdx}`}
                            className="rounded-xl border border-[#475030] bg-[#1D2214] p-4 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[12.5px] font-semibold text-[#F2AE1C] tabular-nums">
                                {finding.sheetName} · {finding.rowRef}
                              </span>
                              <span
                                className={`rounded-md border px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap shrink-0 ${getExcelFindingBadgeClass(
                                  finding.status
                                )}`}
                              >
                                {finding.status}
                              </span>
                            </div>
                            <p className="text-[15px] font-bold text-[#F5F2E9]">{finding.itemLabel}</p>
                            <p className="text-[14px] leading-relaxed text-[#E6E1D3]">{finding.finding}</p>
                            <p className="font-mono text-[12px] text-[#B5B09B] border-t border-[#383F25] pt-2">
                              Policy Ref: {finding.policyReference}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Grounded Source Excerpts with Exact Policy Name · Page · Lines Jump Links */}
              <div className="space-y-3">
                <h3 className="font-display text-2xl text-[#F5F2E9] uppercase tracking-wide">
                  Verified Source Citations ({activeLog.citations.length})
                </h3>

                {activeLog.citations.length === 0 ? (
                  <div className="rounded-xl border-2 border-[#C83A2E]/50 bg-[#C83A2E]/10 p-5 text-[15px] text-[#FDB4A6] space-y-2">
                    <p className="font-bold">
                      No matching policy section was found inside {institution.name}.
                    </p>
                    <p className="text-[14px] text-[#FDB4A6]">
                      PolicySphere abstained from guessing and automatically logged this request for
                      Faculty / Admin confirmation.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {activeLog.citations.map((cit, idx) => (
                      <div
                        key={`${cit.chunkId}_${idx}`}
                        className="cream-card shadow-offset-ink rounded-xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[13px] font-bold text-[#14170D] bg-[#F2AE1C] px-2.5 py-0.5 rounded border border-[#14170D]">
                              {cit.documentTitle} · Page {cit.pageNumber} ·{' '}
                              {formatLineRange(cit.lineStart, cit.lineEnd)}
                            </span>
                          </div>
                          <p className="text-[14px] font-bold text-[#464239]">
                            {cit.sectionNumber} — {cit.sectionTitle}
                          </p>
                          <p className="text-[15px] leading-[1.6] text-[#14170D] bg-white/80 rounded-lg border border-[#14170D]/15 p-3">
                            &ldquo;{cit.quote}&rdquo;
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onJumpToCitation(cit)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-4 py-2.5 text-[14px] font-bold text-[#14170D] hover:bg-[#F8C446] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <BookOpen className="h-4 w-4" aria-hidden="true" />
                          <span>
                            Jump to Policy Reader (p.{cit.pageNumber},{' '}
                            {formatLineRange(cit.lineStart, cit.lineEnd)})
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Concise 4-Part Action & Clause Summary */}
              {activeLog.dossierCards && (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[#475030] bg-[#1D2214] p-5 space-y-2">
                    <p className="font-mono text-[12.5px] font-semibold uppercase tracking-wider text-[#C83A2E]">
                      Primary Governing Clause
                    </p>
                    <h4 className="text-[16px] font-bold text-[#F5F2E9]">
                      {activeLog.dossierCards.problemClause.headline}
                    </h4>
                    <p className="text-[14.5px] leading-relaxed text-[#E6E1D3]">
                      {activeLog.dossierCards.problemClause.body}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#475030] bg-[#1D2214] p-5 space-y-2">
                    <p className="font-mono text-[12.5px] font-semibold uppercase tracking-wider text-[#F2AE1C]">
                      Required Action &amp; Approval Path
                    </p>
                    <h4 className="text-[16px] font-bold text-[#F5F2E9]">
                      {activeLog.dossierCards.actionSuggestion?.headline ||
                        activeLog.dossierCards.solutionCard.headline}
                    </h4>
                    <p className="text-[14.5px] leading-relaxed text-[#E6E1D3]">
                      {activeLog.dossierCards.actionSuggestion?.recommendedAction ||
                        activeLog.dossierCards.solutionCard.body}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>
      )}

      {/* 5 Interactive Verification Scenarios (Structured List) */}
      <section aria-label="Campus Verification Scenarios" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl text-[#14170D] uppercase tracking-wide">
              5 Campus Policy Scenarios
            </h2>
            <p className="text-[15px] font-medium text-[#14170D]/90">
              Select <span className="font-bold text-[#14170D]">Send to AI</span> on any row to
              verify real policy grounding and abstention live.
            </p>
          </div>

          <button
            type="button"
            disabled={suiteRunning || loading}
            onClick={() => void handleRunAllScenarios()}
            className="inline-flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#14170D] px-4 py-2.5 text-[14px] font-bold text-[#F2AE1C] hover:bg-[#F2AE1C] hover:text-[#14170D] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">
              {suiteRunning
                ? `Testing ${suiteProgress.done}/${suiteProgress.total}...`
                : 'Verify All 5 Scenarios'}
            </span>
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border-2 border-[#383F25] bg-[#14170D] divide-y divide-[#383F25]">
          {SCENARIO_FLASHCARDS.map((item, idx) => {
            const outcomeLog = cardOutcomes[item.id];
            const isRunningThis = loading && activeCardId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-4 p-5 transition-colors hover:bg-[#1D2214] lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <span
                    className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 border-[#14170D] font-mono text-[14px] font-bold tabular-nums ${
                      item.isAbstentionCheck
                        ? 'bg-[#C83A2E] text-[#F5F2E9]'
                        : 'bg-[#F2AE1C] text-[#14170D]'
                    }`}
                  >
                    0{idx + 1}
                  </span>

                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-[16px] font-bold text-[#F5F2E9]">{item.title}</h3>
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[12px] font-semibold ${
                          item.isAbstentionCheck
                            ? 'bg-[#C83A2E]/20 text-[#FDB4A6] border border-[#C83A2E]/45'
                            : 'bg-[#242A19] text-[#FDE68A] border border-[#F2AE1C]/35'
                        }`}
                      >
                        {item.category}
                      </span>
                    </div>

                    <p className="text-[15px] leading-[1.6] text-[#E6E1D3]">
                      &ldquo;{item.prompt}&rdquo;
                    </p>

                    {outcomeLog && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[13.5px]">
                        <StatusBadge label={getPlainOutcomeLabel(outcomeLog)} />
                        {outcomeLog.citations[0] ? (
                          <button
                            type="button"
                            onClick={() => onJumpToCitation(outcomeLog.citations[0])}
                            className="font-mono font-semibold text-[#F2AE1C] underline underline-offset-4 hover:text-[#F5F2E9] cursor-pointer"
                          >
                            {outcomeLog.citations[0].documentTitle} · p.
                            {outcomeLog.citations[0].pageNumber} ·{' '}
                            {formatLineRange(
                              outcomeLog.citations[0].lineStart,
                              outcomeLog.citations[0].lineEnd
                            )}
                          </button>
                        ) : (
                          <span className="font-mono text-[#FDB4A6]">
                            Abstained &amp; queued for faculty confirmation
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center shrink-0 lg:pl-4">
                  <button
                    type="button"
                    disabled={loading || suiteRunning}
                    onClick={() => void runPolicySearch(item.prompt, item.id)}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg border-2 border-[#14170D] px-4 py-2.5 text-[14px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                      item.isAbstentionCheck
                        ? 'bg-[#C83A2E] text-[#F5F2E9] hover:bg-[#A82E24]'
                        : 'bg-[#F2AE1C] text-[#14170D] hover:bg-[#F8C446]'
                    }`}
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>{isRunningThis ? 'Sending to AI...' : 'Send to AI'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

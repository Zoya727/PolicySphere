import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Mic,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  generateOneClickPolicy,
  runDraftWorkflow,
  transcribeVoiceAudio,
  updatePolicyDraft,
} from '../api/client';
import {
  POLICY_CATEGORIES,
  type DraftChecklistItem,
  type Institution,
  type PolicyCategory,
  type PolicyDraft,
  type UserRole,
} from '../types/policy';
import { DraftClauseFolderModal } from './DraftClauseFolderModal';
import { StatusBadge } from './StatusBadge';
import { FrostedDraftClauseCard } from './ui/frosted-draft-clause-card';
import GlyphMoundVoiceInput, {
  type GlyphMoundVariant,
  type GlyphMoundVoiceInputHandle,
  type Phase,
} from './ui/glyph-mound-voice-input';

interface PolicyGeneratorViewProps {
  institution: Institution;
  role: UserRole;
  userName: string;
  drafts: PolicyDraft[];
  initialCategory?: PolicyCategory | 'Auto';
  onDraftCreated: (draft: PolicyDraft) => void;
  onDraftUpdated: (draft: PolicyDraft) => void;
}

type MicPermissionState = 'checking' | 'prompt' | 'granted' | 'denied' | 'unsupported';

const SAMPLE_GENERATOR_VOICE_PHRASE =
  'Draft a DPDP Act 2023 student and staff data privacy policy with itemized consent notices, under-18 parental verification, and 72-hour breach escalation.';

interface DemoPromptOption {
  label: string;
  prompt: string;
}

const CATEGORY_DEMO_PROMPTS: Record<PolicyCategory, DemoPromptOption[]> = {
  Admissions: [
    {
      label: 'Merit Admissions & Fee Refund',
      prompt:
        'Draft an undergraduate and postgraduate merit-based admissions policy with reservation compliance, seat matrix disclosure, document verification deadlines, and UGC fee refund rules.',
    },
    {
      label: 'Lateral & International Entry',
      prompt:
        'Create an international and lateral-entry admissions SOP covering equivalence certificates, bridge coursework, English proficiency thresholds, and entrance cut-off transparency.',
    },
  ],
  Attendance: [
    {
      label: '75% Attendance & Condonation',
      prompt:
        'Draft a 75% mandatory attendance policy with medical and co-curricular condonation limits up to 10%, biometric logging, and semester-end shortage appeal procedures.',
    },
    {
      label: 'Roll-Call & Debarment Board',
      prompt:
        'Create an attendance compliance charter defining daily faculty roll-call deadlines, automated mentor alerts below 80%, and exam debarment review panels.',
    },
  ],
  Examinations: [
    {
      label: 'Semester Exams & Re-Evaluation',
      prompt:
        'Draft an end-semester examination and continuous internal assessment policy covering grading scales, re-evaluation timelines, medical make-up exams, and unfair means panels.',
    },
    {
      label: 'Blind Evaluation & SGPA Rules',
      prompt:
        'Create an examination conduct and question-paper moderation SOP with blind answer-script evaluation, SGPA/CGPA calculation rules, and supplementary exam eligibility.',
    },
  ],
  'Academic Integrity': [
    {
      label: 'Plagiarism & Generative AI Use',
      prompt:
        'Draft an academic integrity and plagiarism policy defining similarity thresholds, permitted generative AI citation rules, similarity screening, and tiered disciplinary sanctions.',
    },
    {
      label: 'Honor Code & Appeals Panel',
      prompt:
        'Create a student honor code covering lab report originality, collaborative assignment boundaries, and an Academic Integrity Review Committee appeals workflow.',
    },
  ],
  'Student Conduct': [
    {
      label: 'Campus Code & Hostel Norms',
      prompt:
        'Draft a campus student code of conduct covering classroom decorum, hostel curfew and visitor norms, substance-free campus enforcement, and natural-justice disciplinary hearings.',
    },
    {
      label: 'Proctorial & Restorative SOP',
      prompt:
        'Create an institutional student discipline and campus assembly policy outlining proctorial authority, suspension safeguards, and restorative community service.',
    },
  ],
  'Project Submissions': [
    {
      label: 'Capstone & IP Ownership',
      prompt:
        'Draft a capstone and final-year project submission policy with milestone rubrics, digital repository archival, external viva-voce grading, and student IP ownership rules.',
    },
    {
      label: 'Deadlines & Hardship Extensions',
      prompt:
        'Create a semester coursework and lab project submission policy defining late-submission penalties, documented hardship extensions, and group contribution audits.',
    },
  ],
  'Grievance Redressal': [
    {
      label: 'UGC SGRC & 15-Day SLA',
      prompt:
        'Draft a UGC-compliant Student Grievance Redressal Committee (SGRC) charter with a 15-day resolution SLA, confidential portal intake, and Ombudsperson appeal escalation.',
    },
    {
      label: 'Academic & Fee Dispute SOP',
      prompt:
        'Create an academic and fee-dispute grievance workflow specifying department-level mediation, anti-retaliation protections, and quarterly governance audit reporting.',
    },
  ],
  'Anti-Ragging': [
    {
      label: 'Zero-Tolerance & Hostel Squads',
      prompt:
        'Draft a zero-tolerance UGC Anti-Ragging policy with mandatory student and parent undertakings, 24x7 anti-ragging squad patrols, hostel monitoring, and immediate FIR escalation.',
    },
    {
      label: 'Fresher Orientation & 24h Inquiry',
      prompt:
        'Create an anti-ragging prevention and rapid-response SOP covering fresher orientation briefings, anonymous helpline intake, and 24-hour committee inquiry mandates.',
    },
  ],
  'Faculty Management': [
    {
      label: 'Workload, Leave & Sabbatical',
      prompt:
        'Draft an AICTE and UGC-aligned faculty workload, appraisal, and leave policy defining teaching-research hours, sabbatical eligibility, FDP mandates, and conflict-of-interest disclosure.',
    },
    {
      label: 'Probation & Promotion Framework',
      prompt:
        'Create a faculty recruitment, probation, and promotion framework with API score benchmarks, peer teaching observations, and annual performance review timelines.',
    },
  ],
  Research: [
    {
      label: 'Research Ethics & Seed Grants',
      prompt:
        'Draft an institutional research ethics and grants policy covering IRB/IEC approvals, authorship criteria, internal seed-grant milestones, and patent revenue-sharing.',
    },
    {
      label: 'Sponsored Consultancy & NDA',
      prompt:
        'Create an open-access repository and sponsored consultancy SOP addressing industry NDA rules, lab equipment utilization fees, and research misconduct inquiries.',
    },
  ],
  'Data Privacy': [
    {
      label: 'DPDP Act 2023 Privacy Charter',
      prompt:
        'Draft a DPDP Act 2023 institutional privacy policy with itemized student and staff consent notices, under-18 parental verification, data fiduciary duties, and 72-hour breach reporting.',
    },
    {
      label: 'ERP & Biometric Retention',
      prompt:
        'Create an ERP and LMS student records governance charter covering role-based access controls, biometric retention limits, and data principal correction or erasure requests.',
    },
  ],
  Cybersecurity: [
    {
      label: 'CERT-In 6h Incident Response',
      prompt:
        'Draft a campus cybersecurity and CERT-In 6-hour incident response policy covering campus Wi-Fi NAC, MFA enforcement, phishing drills, and compromised endpoint isolation.',
    },
    {
      label: 'Acceptable IT Use & BYOD',
      prompt:
        'Create an acceptable IT use and cloud asset protection SOP defining campus LMS hardening, BYOD network segmentation, and quarterly vulnerability audits.',
    },
  ],
};

const AUTO_DEMO_PROMPTS: DemoPromptOption[] = [
  {
    label: 'Admissions: Merit & Refund',
    prompt: CATEGORY_DEMO_PROMPTS.Admissions[0].prompt,
  },
  {
    label: 'Attendance: 75% & Condonation',
    prompt: CATEGORY_DEMO_PROMPTS.Attendance[0].prompt,
  },
  {
    label: 'Data Privacy: DPDP Act 2023',
    prompt: CATEGORY_DEMO_PROMPTS['Data Privacy'][0].prompt,
  },
];

const ALL_DEMO_PROMPT_TEXTS = new Set<string>(
  Object.values(CATEGORY_DEMO_PROMPTS).flatMap((opts) => opts.map((o) => o.prompt))
);

export function PolicyGeneratorView({
  institution,
  role,
  userName,
  drafts,
  initialCategory = 'Auto',
  onDraftCreated,
  onDraftUpdated,
}: PolicyGeneratorViewProps) {
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(drafts[0]?.id || null);
  const activeDraft =
    drafts.find((d) => d.id === selectedDraftId) || drafts[0] || null;

  // Prompt + generation state
  const [promptText, setPromptText] = useState('');
  const [category, setCategory] = useState<PolicyCategory | 'Auto'>(initialCategory);
  const [department, setDepartment] = useState<string>(institution.departments[0] || 'Auto');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [genNotice, setGenNotice] = useState('');

  // Draft workflow state
  const [submittingReview, setSubmittingReview] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [activeClauseIdx, setActiveClauseIdx] = useState<number | null>(null);

  // Voice controls state
  const voiceRef = useRef<GlyphMoundVoiceInputHandle>(null);
  const pendingMicStartRef = useRef(false);
  const autoSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceVariant, setVoiceVariant] = useState<GlyphMoundVariant>('glyph');
  const [voicePhase, setVoicePhase] = useState<Phase>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [autoGenerateVoice, setAutoGenerateVoice] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [micPermission, setMicPermission] = useState<MicPermissionState>('checking');
  const [requestingMic, setRequestingMic] = useState(false);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    setDepartment(institution.departments[0] || 'Auto');
  }, [institution.id, institution.departments]);

  useEffect(() => {
    if (drafts.length > 0 && !drafts.some((d) => d.id === selectedDraftId)) {
      setSelectedDraftId(drafts[0].id);
    } else if (drafts.length === 0) {
      setSelectedDraftId(null);
    }
  }, [drafts, selectedDraftId]);

  useEffect(() => {
    setSavedNotice('');
    setActiveClauseIdx(null);
  }, [activeDraft?.id]);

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

  async function runGeneratePolicy(promptValue: string) {
    if (generating) return;
    const cleanPrompt = promptValue.trim();
    if (!cleanPrompt) {
      setGenError('Please type or speak the policy requirements you want to generate.');
      return;
    }
    setGenError('');
    setGenNotice('');
    setVoiceError('');
    setGenerating(true);

    try {
      const res = await generateOneClickPolicy({
        institutionId: institution.id,
        prompt: cleanPrompt,
        category,
        department: department === 'Auto' ? undefined : department,
        createdBy: `${userName} (${role})`,
      });
      onDraftCreated(res.draft);
      setSelectedDraftId(res.draft.id);
      setPromptText('');
      setGenNotice(
        `Drafted "${res.draft.title}" (${res.draft.category} · ${res.draft.sections.length} sections).`
      );
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Unable to generate policy draft.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (autoSubmitTimerRef.current) {
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
    await runGeneratePolicy(promptText);
  }

  function handleCategoryChange(nextCategory: PolicyCategory | 'Auto') {
    setCategory(nextCategory);
    setGenError('');
    const currentTrimmed = promptText.trim();
    const canAutoReplace = !currentTrimmed || ALL_DEMO_PROMPT_TEXTS.has(currentTrimmed);
    if (!canAutoReplace) return;

    if (nextCategory === 'Auto') {
      setPromptText('');
    } else {
      const demo = CATEGORY_DEMO_PROMPTS[nextCategory]?.[0];
      if (demo) {
        setPromptText(demo.prompt);
      }
    }
  }

  function handleSelectDemoPrompt(demo: DemoPromptOption) {
    if (autoSubmitTimerRef.current) {
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
    setPromptText(demo.prompt);
    setGenError('');
  }

  function handleVoiceTranscript(transcript: string) {
    const clean = transcript.trim();
    if (!clean) return;
    setPromptText(clean);
    setGenError('');
    setVoiceError('');

    if (!previewMode && autoGenerateVoice) {
      if (autoSubmitTimerRef.current) clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = setTimeout(() => {
        autoSubmitTimerRef.current = null;
        void runGeneratePolicy(clean);
      }, 850);
    }
  }


  async function handleSubmitForReview() {
    if (!activeDraft || submittingReview) return;
    setSubmittingReview(true);
    setSavedNotice('');
    setGenError('');
    try {
      const res = await runDraftWorkflow(activeDraft.id, {
        institutionId: institution.id,
        action: 'submit',
        actorName: userName,
        actorRole: role,
      });
      onDraftUpdated(res.draft);
      setSavedNotice(`Submitted "${res.draft.title}" to Governance Review Queue.`);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Unable to submit draft for review.');
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleSaveClauseSection(index: number, heading: string, body: string) {
    if (!activeDraft) return;
    const nextSections = activeDraft.sections.map((sec, idx) =>
      idx === index ? { heading, body } : sec
    );
    const updated = await updatePolicyDraft(activeDraft.id, {
      institutionId: institution.id,
      title: activeDraft.title,
      sections: nextSections,
      completenessChecklist: activeDraft.completenessChecklist,
      updatedBy: `${userName} (${role})`,
      summary: `Updated Section ${String(index + 1).padStart(2, '0')} (${heading}).`,
    });
    onDraftUpdated(updated);
  }

  async function handleToggleChecklist(checklist: DraftChecklistItem[]) {
    if (!activeDraft) return;
    const updated = await updatePolicyDraft(activeDraft.id, {
      institutionId: institution.id,
      title: activeDraft.title,
      sections: activeDraft.sections,
      completenessChecklist: checklist,
      updatedBy: `${userName} (${role})`,
      summary: 'Updated governance completeness checklist.',
    });
    onDraftUpdated(updated);
  }

  const isListening = voicePhase === 'listening';
  const isThinking = voicePhase === 'thinking';
  const activeDemoPrompts =
    category === 'Auto' ? AUTO_DEMO_PROMPTS : CATEGORY_DEMO_PROMPTS[category] || [];
  const promptPlaceholder =
    category === 'Auto'
      ? 'Describe policy scope, mandates, or statutory act (e.g., DPDP Act 2023 privacy charter, Anti-Ragging hostel SOP)...'
      : CATEGORY_DEMO_PROMPTS[category]?.[0]?.prompt ||
        'Describe the policy requirements you want to generate...';

  return (
    <div className="space-y-8">
      {/* Prompt & Voice Policy Generator Hero */}
      <section className="rounded-xl border-2 border-[#14170D] bg-olive-panel p-6 md:p-8 shadow-offset-ink space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="inline-block rounded bg-[#14170D] px-2.5 py-0.5 font-mono text-[12.5px] font-semibold uppercase tracking-wider text-[#F2AE1C]">
              {institution.shortCode} · AI Institutional Policy Generator
            </p>
            <h1 className="font-display text-4xl sm:text-5xl text-[#14170D] tracking-wide uppercase">
              Generate Policy Draft
            </h1>
            <p className="text-[15px] font-medium leading-relaxed text-[#14170D]/90">
              Type or dictate the statutory rule, mandate, or institutional policy you want to
              create. PolicySphere drafts structured governance clauses ready for human review.
            </p>
          </div>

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

        {/* Category & Department Context Selectors */}
        <div className="grid gap-3 sm:grid-cols-2 max-w-2xl">
          <div className="space-y-1">
            <label
              htmlFor="generator-category-select"
              className="block font-mono text-[12px] font-bold uppercase tracking-wider text-[#14170D]"
            >
              Policy Category
            </label>
            <select
              id="generator-category-select"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value as PolicyCategory | 'Auto')}
              className="w-full rounded-lg border-2 border-[#14170D] bg-[#14170D] px-3.5 py-2.5 text-[14px] font-medium text-[#F5F2E9] focus:border-[#F2AE1C] focus:outline-none"
            >
              <option value="Auto">Auto-detect from prompt</option>
              {POLICY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="generator-dept-select"
              className="block font-mono text-[12px] font-bold uppercase tracking-wider text-[#14170D]"
            >
              Target Department
            </label>
            <select
              id="generator-dept-select"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full rounded-lg border-2 border-[#14170D] bg-[#14170D] px-3.5 py-2.5 text-[14px] font-medium text-[#F5F2E9] focus:border-[#F2AE1C] focus:outline-none"
            >
              <option value="Auto">Auto-assign department</option>
              {institution.departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category Demo Prompts */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-block rounded bg-[#14170D] px-2.5 py-0.5 font-mono text-[12px] font-semibold uppercase tracking-wider text-[#F2AE1C]">
              {category === 'Auto'
                ? 'Quick Demo Prompts'
                : `${category} Demo Prompts`}
            </span>
            {promptText.trim() && (
              <button
                type="button"
                onClick={() => setPromptText('')}
                className="font-mono text-[12px] font-bold text-[#14170D] hover:text-[#14170D]/75 underline underline-offset-4 cursor-pointer"
              >
                Clear prompt
              </button>
            )}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {activeDemoPrompts.map((demo) => {
              const isSelected = promptText.trim() === demo.prompt;
              return (
                <button
                  key={demo.label}
                  type="button"
                  onClick={() => handleSelectDemoPrompt(demo)}
                  className={`rounded-lg border-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#F2AE1C] bg-[#14170D] text-[#F5F2E9] ring-2 ring-[#14170D]'
                      : 'border-[#14170D] bg-[#14170D]/95 text-[#E6E1D3] hover:border-[#F2AE1C]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-[#F2AE1C]">
                      {demo.label}
                    </span>
                    <span className="font-mono text-[11px] text-[#D2CCB8] shrink-0">
                      {isSelected ? 'Loaded' : 'Use'}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-snug text-[#D2CCB8] line-clamp-2">
                    {demo.prompt}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* High-Contrast Text Box + Voice Input Bar */}
        <form
          onSubmit={handleGenerateSubmit}
          className="flex flex-col gap-2.5 rounded-xl border-2 border-[#14170D] bg-[#F5F2E9] p-2.5 shadow-offset-blue sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <label htmlFor="policy-generator-prompt" className="sr-only">
              Describe the policy you want to generate
            </label>
            <Sparkles
              className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#464239]"
              aria-hidden="true"
            />
            <input
              id="policy-generator-prompt"
              type="text"
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder={promptPlaceholder}
              className="w-full bg-transparent py-3 pr-4 pl-11 text-[16px] font-medium text-[#14170D] placeholder:text-[#5B564C] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
              disabled={generating || isThinking || requestingMic}
              aria-label={isListening ? 'Stop voice dictation' : 'Speak policy requirements'}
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
              disabled={generating}
              className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-6 py-3 text-[15px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>{generating ? 'Drafting Policy...' : 'Generate Draft'}</span>
            </button>
          </div>
        </form>

        {/* Collapsible Voice Studio */}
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
                      : 'Allow microphone permission to dictate policy requirements.'}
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
                        ? 'Transcribing Policy Prompt'
                        : voicePhase === 'done'
                          ? 'Transcript Ready in Text Box'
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
                    onClick={() => setAutoGenerateVoice((v) => !v)}
                    aria-pressed={autoGenerateVoice}
                    className="rounded-lg border border-[#475030] bg-[#242A19] px-2.5 py-1 text-[13px] font-medium text-[#F5F2E9] whitespace-nowrap cursor-pointer"
                  >
                    {autoGenerateVoice ? 'Auto-draft: On' : 'Auto-draft: Off'}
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
                phrase={SAMPLE_GENERATOR_VOICE_PHRASE}
                placeholder="Tap the key and speak your policy draft"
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

        {(genError || voiceError) && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border-2 border-[#C83A2E] bg-[#14170D] px-5 py-3.5 text-[15px] text-[#FDB4A6]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-[#C83A2E]" aria-hidden="true" />
            <span>{genError || voiceError}</span>
          </div>
        )}

        {genNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#14170D] px-5 py-3.5 text-[15px] text-[#FDE68A]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F2AE1C]" aria-hidden="true" />
            <span>{genNotice}</span>
          </div>
        )}
      </section>

      {/* Drafted Clauses & Structure (Frosted Dossier Folder Grid) */}
      {activeDraft && (
        <section aria-label="Active Draft Sections" className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <FileText className="h-5 w-5 text-[#14170D]" aria-hidden="true" />
                <h3 className="font-display text-3xl text-[#14170D] uppercase tracking-wide">
                  Drafted Clauses &amp; Structure
                </h3>
                <StatusBadge
                  label={activeDraft.status === 'Draft' ? 'AI Draft' : activeDraft.status}
                />
              </div>
              <p className="text-[15px] font-medium text-[#14170D]/90">
                Open any frosted clause folder to inspect the full clause, edit policy wording,
                review regulatory alignment, or submit for governance approval.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <span className="rounded-md bg-[#14170D] px-3 py-1 font-mono text-[12.5px] font-semibold text-[#F2AE1C] tabular-nums whitespace-nowrap">
                {activeDraft.currentVersion} · {activeDraft.category} · {activeDraft.department} ·{' '}
                {activeDraft.sections.length} clauses
              </span>
              {(activeDraft.status === 'Draft' ||
                activeDraft.status === 'Changes Requested') && (
                <button
                  type="button"
                  disabled={submittingReview}
                  onClick={() => void handleSubmitForReview()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-4 py-2 text-[13.5px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{submittingReview ? 'Submitting...' : 'Submit for Review'}</span>
                </button>
              )}
            </div>
          </div>

          {savedNotice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#14170D] px-5 py-3 text-[14.5px] text-[#FDE68A]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F2AE1C]" aria-hidden="true" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {activeDraft.sections.map((sec, idx) => (
              <FrostedDraftClauseCard
                key={`${sec.heading}_${idx}`}
                draft={activeDraft}
                section={sec}
                index={idx}
                onSelect={() => setActiveClauseIdx(idx)}
              />
            ))}
          </div>

          {activeDraft.regulatoryNotes.length > 0 && (
            <div className="rounded-xl border border-[#F2AE1C]/30 bg-[#14170D] p-5 space-y-2">
              <p className="font-mono text-[12.5px] font-bold uppercase tracking-wider text-[#F2AE1C]">
                Regulatory Alignment Notes
              </p>
              <ul className="space-y-1.5 text-[14px] leading-[1.6] text-[#FDE68A] list-disc pl-5">
                {activeDraft.regulatoryNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {activeDraft && activeClauseIdx !== null && (
        <DraftClauseFolderModal
          draft={activeDraft}
          clauseIndex={activeClauseIdx}
          institution={institution}
          onClose={() => setActiveClauseIdx(null)}
          onSelectClause={(idx) => setActiveClauseIdx(idx)}
          onSaveSection={handleSaveClauseSection}
          onToggleChecklist={handleToggleChecklist}
          onSubmitForReview={handleSubmitForReview}
        />
      )}
    </div>
  );
}

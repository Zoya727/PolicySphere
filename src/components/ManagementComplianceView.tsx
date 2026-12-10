import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  FileCheck2,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import {
  createComplianceTask,
  fetchComplianceOverview,
  runComplianceAnalysis,
  runDraftWorkflow,
  updateComplianceTask,
} from '../api/client';
import {
  evaluateUniversityStatutoryActs,
  type StatutoryActEvaluation,
} from '../lib/statutoryCompliance';
import {
  POLICY_CATEGORIES,
  type ComplianceAnalysis,
  type ComplianceConflict,
  type ComplianceTask,
  type Institution,
  type PolicyCategory,
  type PolicyDocument,
  type PolicyDraft,
  type UserRole,
} from '../types/policy';
import { StatusBadge } from './StatusBadge';
import { StatutoryActBreakdownModal } from './StatutoryActBreakdownModal';
import { FrostedStatutoryFolderCard } from './ui/frosted-statutory-folder-card';

interface ManagementComplianceViewProps {
  institution: Institution;
  role: UserRole;
  userName: string;
  documents: PolicyDocument[];
  drafts: PolicyDraft[];
  onDraftApproved: (draft: PolicyDraft, publishedDoc?: PolicyDocument) => void;
  onDocumentUpdated?: (doc: PolicyDocument) => void;
  onOpenDocument?: (docId: string) => void;
  onNavigateToUpload: () => void;
  onJumpToGenerator: (category: PolicyCategory) => void;
}

type QueueTab = 'all' | 'drafts' | 'conflicts' | 'tasks';

export function ManagementComplianceView({
  institution,
  role,
  userName,
  documents,
  drafts,
  onDraftApproved,
  onOpenDocument,
  onNavigateToUpload,
  onJumpToGenerator,
}: ManagementComplianceViewProps) {
  const [readinessScore, setReadinessScore] = useState(0);
  const [evidence, setEvidence] = useState<ComplianceAnalysis['verifiedEvidence'] | null>(null);
  const [tasks, setTasks] = useState<ComplianceTask[]>([]);
  const [aiAnalysis, setAiAnalysis] = useState<ComplianceAnalysis | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [workflowMsg, setWorkflowMsg] = useState('');
  const [selectedActId, setSelectedActId] = useState<string | null>(null);
  const [queueTab, setQueueTab] = useState<QueueTab>('all');
  const [showAddTaskForm, setShowAddTaskForm] = useState(false);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskCat, setTaskCat] = useState<PolicyCategory>('Data Privacy');
  const [taskDept, setTaskDept] = useState(institution.departments[0] || 'Academic Affairs');
  const [taskDue, setTaskDue] = useState('2027-01-31');

  const canApprove = role === 'Administrator' || role === 'Management';

  const docsSignature = useMemo(
    () =>
      documents
        .map((d) => `${d.id}:${d.status}:${d.version}:${d.reviewDueDate}:${d.category}`)
        .join('|'),
    [documents]
  );

  const draftsSignature = useMemo(
    () => drafts.map((d) => `${d.id}:${d.status}:${d.currentVersion}`).join('|'),
    [drafts]
  );

  async function loadOverview() {
    setSyncing(true);
    try {
      const res = await fetchComplianceOverview(institution.id);
      setReadinessScore(res.readinessScore);
      setEvidence(res.verifiedEvidence);
      setTasks(res.tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load compliance overview.');
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setAiAnalysis(null);
    setSelectedActId(null);
    setTaskDept(institution.departments[0] || 'Academic Affairs');

    (async () => {
      setSyncing(true);
      try {
        const res = await fetchComplianceOverview(institution.id);
        if (cancelled) return;
        setReadinessScore(res.readinessScore);
        setEvidence(res.verifiedEvidence);
        setTasks(res.tasks);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to sync compliance status.');
        }
      } finally {
        if (!cancelled) setSyncing(false);
      }

      try {
        const analysis = await runComplianceAnalysis(institution.id);
        if (cancelled) return;
        setAiAnalysis(analysis);
        setReadinessScore(analysis.readinessScore);
        setEvidence(analysis.verifiedEvidence);
      } catch {
        // Deterministic compliance overview remains authoritative if AI refresh is unavailable
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [institution.id, docsSignature, draftsSignature]);

  async function handleCreateConflictTask(conflict: ComplianceConflict) {
    const cat = conflict.categories[0] || 'Academic Integrity';
    const task = await createComplianceTask({
      institutionId: institution.id,
      title: `Resolve Drift: ${conflict.title}`,
      category: cat,
      assignedDepartment: institution.departments[0] || 'Academic Affairs',
      dueDate: '2027-01-15',
      priority: conflict.severity,
      sourceType: 'Verified Policy Evidence',
      evidenceNote: conflict.description,
    });
    setTasks((prev) => [task, ...prev]);
    setWorkflowMsg(`Created resolution task for "${conflict.title}".`);
  }

  async function handleCreateManualTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const task = await createComplianceTask({
      institutionId: institution.id,
      title: taskTitle.trim(),
      category: taskCat,
      assignedDepartment: taskDept,
      dueDate: taskDue,
      priority: 'High',
      sourceType: 'Verified Policy Evidence',
      evidenceNote: `Assigned by ${userName} (${role}).`,
    });
    setTasks((prev) => [task, ...prev]);
    setTaskTitle('');
    setShowAddTaskForm(false);
    setWorkflowMsg(`Assigned compliance task "${task.title}" to ${task.assignedDepartment}.`);
  }

  async function handleDraftDecision(
    draft: PolicyDraft,
    action: 'approve' | 'request_changes' | 'reject'
  ) {
    setError('');
    setWorkflowMsg('');
    try {
      const res = await runDraftWorkflow(draft.id, {
        institutionId: institution.id,
        action,
        actorName: userName,
        actorRole: role,
      });
      onDraftApproved(res.draft, res.publishedDocument);
      await loadOverview();
      setWorkflowMsg(
        action === 'approve'
          ? `Approved "${res.draft.title}" and published to Official Policy Register. Compliance updated.`
          : `Updated draft status to ${res.draft.status}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Draft approval action failed.');
    }
  }

  const conflicts = evidence?.conflicts || [];
  const activeDrafts = useMemo(
    () => drafts.filter((d) => d.status !== 'Approved / Official' && d.status !== 'Rejected'),
    [drafts]
  );
  const activeTasks = useMemo(() => tasks.filter((t) => t.status !== 'Completed'), [tasks]);
  const totalActiveQueue = activeDrafts.length + conflicts.length + activeTasks.length;

  const statutoryActs = useMemo(
    () =>
      evaluateUniversityStatutoryActs({
        institution,
        documents,
        drafts,
        verifiedEvidence: evidence,
        aiAnalysis,
      }),
    [institution, documents, drafts, evidence, aiAnalysis]
  );

  const selectedActIndex = useMemo(
    () => statutoryActs.findIndex((a) => a.id === selectedActId),
    [statutoryActs, selectedActId]
  );
  const selectedAct = selectedActIndex >= 0 ? statutoryActs[selectedActIndex] : null;

  const compliantCount = statutoryActs.filter((a) => a.status === 'Verified Policy').length;
  const reviewCount = statutoryActs.filter((a) => a.status === 'Needs Review').length;
  const actionNeededCount = statutoryActs.filter((a) => a.status === 'Missing').length;

  async function handleAssignStatutorySuggestion(
    suggestion: StatutoryActEvaluation['aiSuggestions'][number]
  ) {
    const task = await createComplianceTask({
      institutionId: institution.id,
      title: suggestion.title,
      category: suggestion.category,
      assignedDepartment: suggestion.assignedDepartment,
      dueDate: suggestion.recommendedDueDate,
      priority: suggestion.priority,
      sourceType: 'AI-Generated Recommendation',
      evidenceNote: suggestion.rationale,
    });
    setTasks((prev) => [task, ...prev]);
    setWorkflowMsg(
      `Assigned AI suggestion "${suggestion.title}" to ${suggestion.assignedDepartment}.`
    );
  }

  const showDrafts = queueTab === 'all' || queueTab === 'drafts';
  const showConflicts = queueTab === 'all' || queueTab === 'conflicts';
  const showTasks = queueTab === 'all' || queueTab === 'tasks';

  const visibleCount =
    (showDrafts ? activeDrafts.length : 0) +
    (showConflicts ? conflicts.length : 0) +
    (showTasks ? activeTasks.length : 0);

  const clampedScore = Math.max(0, Math.min(100, readinessScore));
  const ringRadius = 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - clampedScore / 100);
  const scoreStrokeColor = clampedScore >= 45 ? '#F2AE1C' : '#C83A2E';
  const filledSegments = Math.round(clampedScore / 10);

  return (
    <div className="space-y-8">
      {/* Top Visual Compliance Readiness Stage */}
      <section className="rounded-xl border-2 border-[#14170D] bg-olive-panel p-6 shadow-offset-ink">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center min-w-0 flex-1">
            {/* Graphic Radial Compliance Gauge */}
            <div className="cream-card shadow-offset-blue rounded-xl p-3.5 flex items-center gap-4 shrink-0 self-start sm:self-auto">
              <div className="relative h-[108px] w-[108px] shrink-0">
                <svg
                  viewBox="0 0 108 108"
                  className="h-full w-full -rotate-90"
                  role="img"
                  aria-label={`Compliance readiness ${clampedScore}%`}
                >
                  <circle
                    cx="54"
                    cy="54"
                    r={ringRadius}
                    fill="#F5F2E9"
                    stroke="#14170D"
                    strokeWidth="12"
                  />
                  <circle
                    cx="54"
                    cy="54"
                    r={ringRadius}
                    fill="none"
                    stroke="#E4DEC8"
                    strokeWidth="8"
                  />
                  <circle
                    cx="54"
                    cy="54"
                    r={ringRadius}
                    fill="none"
                    stroke={scoreStrokeColor}
                    strokeWidth="8"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    strokeLinecap="butt"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="font-display text-3xl leading-none text-[#14170D] tabular-nums">
                    {clampedScore}%
                  </span>
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#464239] mt-0.5">
                    Ready
                  </span>
                </div>
              </div>

              <div className="space-y-2 pr-1">
                <p className="font-mono text-[12px] font-bold uppercase tracking-wider text-[#464239]">
                  Readiness Meter
                </p>
                {/* 10-Block Segmented Graphic Bar */}
                <div
                  className="grid grid-cols-5 gap-1"
                  aria-hidden="true"
                >
                  {Array.from({ length: 10 }).map((_, idx) => {
                    const active = idx < filledSegments;
                    return (
                      <span
                        key={idx}
                        className={`h-3.5 w-4 rounded-[2px] border border-[#14170D] ${
                          active
                            ? clampedScore >= 45
                              ? 'bg-[#F2AE1C]'
                              : 'bg-[#C83A2E]'
                            : 'bg-white/80'
                        }`}
                      />
                    );
                  })}
                </div>
                <p className="font-mono text-[12px] font-bold text-[#14170D] tabular-nums">
                  {evidence?.publishedCount ?? 0} / 10 core policies
                </p>
              </div>
            </div>

            <div className="space-y-2.5 min-w-0 flex-1">
              <h1 className="font-display text-3xl sm:text-4xl text-[#14170D] uppercase tracking-wide">
                Compliance &amp; Statutory Grid
              </h1>

              {/* Proportional Statutory Act Status Strip */}
              <div className="space-y-2 max-w-md">
                <div className="flex h-3 w-full overflow-hidden rounded-md border border-[#14170D] bg-[#14170D]">
                  {compliantCount > 0 && (
                    <div
                      style={{ width: `${(compliantCount / Math.max(1, statutoryActs.length)) * 100}%` }}
                      className="bg-[#F2AE1C] border-r border-[#14170D]"
                    />
                  )}
                  {reviewCount > 0 && (
                    <div
                      style={{ width: `${(reviewCount / Math.max(1, statutoryActs.length)) * 100}%` }}
                      className="bg-[#F5F2E9] border-r border-[#14170D]"
                    />
                  )}
                  {actionNeededCount > 0 && (
                    <div
                      style={{
                        width: `${(actionNeededCount / Math.max(1, statutoryActs.length)) * 100}%`,
                      }}
                      className="bg-[#C83A2E]"
                    />
                  )}
                </div>
                <p className="inline-flex flex-wrap items-center gap-2 rounded-md bg-[#14170D] px-3 py-1 text-[13.5px] leading-[1.5]">
                  <span className="font-mono font-bold text-[#F2AE1C] tabular-nums">
                    {compliantCount} Compliant
                  </span>
                  <span className="text-[#D2CCB8]" aria-hidden="true">·</span>
                  <span className="font-mono font-bold text-[#F5F2E9] tabular-nums">
                    {reviewCount} Needs Review
                  </span>
                  <span className="text-[#D2CCB8]" aria-hidden="true">·</span>
                  <span className="font-mono font-bold text-[#FDB4A6] tabular-nums">
                    {actionNeededCount} Action Needed
                  </span>
                </p>
              </div>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2.5 lg:w-auto lg:shrink-0">
            <StatusBadge label={syncing ? 'Auto-Synced · Updating' : 'Auto-Synced · Live'} />
            <button
              type="button"
              onClick={onNavigateToUpload}
              className="rounded-lg border border-[#475030] bg-[#14170D] px-4 py-2.5 text-[14px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upload Policy
            </button>
            <a
              href={`/api/compliance/export?institutionId=${encodeURIComponent(institution.id)}`}
              download
              className="inline-flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-4 py-2.5 text-[14px] font-bold text-[#14170D] hover:bg-[#F8C446] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Report PDF</span>
            </a>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border-2 border-[#C83A2E] bg-[#14170D] px-5 py-3.5 text-[15px] text-[#FDB4A6]"
        >
          {error}
        </div>
      )}
      {workflowMsg && (
        <div className="rounded-lg border-2 border-[#14170D] bg-[#14170D] px-5 py-3.5 text-[15px] text-[#FDE68A]">
          {workflowMsg}
        </div>
      )}

      {/* 9-Card Statutory Act Quick Grid */}
      <section aria-label="9-Card Statutory Act Quick Grid" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl text-[#14170D] uppercase tracking-wide">
              9-Card Statutory Act Quick Grid
            </h2>
            <p className="text-[15px] font-medium text-[#14170D]/90">
              Live regulatory posture across core university mandates. Open any frosted dossier
              folder to inspect obligations, linked {institution.shortCode} policies, and AI
              remediation actions.
            </p>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {statutoryActs.map((act, idx) => (
            <FrostedStatutoryFolderCard
              key={act.id}
              act={act}
              index={idx}
              onSelect={() => setSelectedActId(act.id)}
            />
          ))}
        </div>
      </section>

      {/* Consolidated Automated Action & Approval Queue */}
      <section
        aria-label="Action & Approval Queue"
        className="rounded-xl border border-[#383F25] bg-[#14170D] p-6 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#383F25] pb-5">
          <div className="space-y-1">
            <h2 className="font-display text-3xl text-[#F5F2E9] uppercase tracking-wide">
              Action &amp; Approval Queue
            </h2>
            <p className="text-[15px] leading-[1.6] text-[#D2CCB8]">
              Draft sign-offs, policy drift conflicts, and open departmental remediation tasks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!canApprove && activeDrafts.length > 0 && (
              <span className="text-[13px] font-semibold text-[#F2AE1C]">
                Switch to Administrator or Management to publish drafts
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowAddTaskForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#475030] bg-[#242A19] px-4 py-2 text-[14px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{showAddTaskForm ? 'Close Form' : 'Assign Task'}</span>
            </button>
          </div>
        </div>

        {/* Queue Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `All Active (${totalActiveQueue})` },
              { id: 'drafts', label: `Draft Approvals (${activeDrafts.length})` },
              { id: 'conflicts', label: `Rule Conflicts (${conflicts.length})` },
              { id: 'tasks', label: `Open Tasks (${activeTasks.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setQueueTab(tab.id)}
              className={`rounded-lg px-3.5 py-2 text-[14px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                queueTab === tab.id
                  ? 'bg-[#F2AE1C] text-[#14170D]'
                  : 'border border-[#475030] bg-[#1D2214] text-[#E6E1D3] hover:border-[#F2AE1C]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {showAddTaskForm && (
          <form
            onSubmit={handleCreateManualTask}
            className="grid gap-3 rounded-lg border border-[#475030] bg-[#1D2214] p-5 md:grid-cols-5"
          >
            <input
              aria-label="New compliance task title"
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Assign departmental compliance task..."
              className="md:col-span-2 rounded-lg border border-[#475030] bg-[#14170D] px-3.5 py-2.5 text-[15px] text-[#F5F2E9] placeholder:text-[#9A9486] focus:border-[#F2AE1C] focus:outline-none"
            />
            <select
              aria-label="Task category"
              value={taskCat}
              onChange={(e) => setTaskCat(e.target.value as PolicyCategory)}
              className="rounded-lg border border-[#475030] bg-[#14170D] px-3.5 py-2.5 text-[14px] text-[#F5F2E9]"
            >
              {POLICY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Task assigned department"
              value={taskDept}
              onChange={(e) => setTaskDept(e.target.value)}
              className="rounded-lg border border-[#475030] bg-[#14170D] px-3.5 py-2.5 text-[14px] text-[#F5F2E9]"
            >
              {institution.departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                aria-label="Task due date"
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                className="flex-1 rounded-lg border border-[#475030] bg-[#14170D] px-3 py-2.5 font-mono text-[13px] text-[#F5F2E9]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#F2AE1C] px-4 py-2.5 text-[14px] font-bold text-[#14170D] hover:bg-[#F8C446] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {visibleCount === 0 ? (
          <div className="rounded-lg border border-dashed border-[#475030] bg-[#1D2214] p-8 text-center space-y-1.5">
            <p className="text-[17px] font-semibold text-[#F5F2E9]">
              No active items requiring action
            </p>
            <p className="text-[15px] text-[#D2CCB8]">
              All queues in this filter are clear for {institution.shortCode}.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#383F25]">
            {showDrafts &&
              activeDrafts.map((draft) => (
                <div
                  key={`draft_${draft.id}`}
                  className="py-5 first:pt-0 last:pb-0 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <FileCheck2 className="h-4 w-4 text-[#F2AE1C] shrink-0" aria-hidden="true" />
                      <h3 className="text-[17px] font-bold text-[#F5F2E9]">{draft.title}</h3>
                      <StatusBadge label={draft.status === 'Draft' ? 'AI Draft' : draft.status} />
                    </div>
                    <p className="text-[15px] leading-[1.6] text-[#E6E1D3] line-clamp-1">
                      {draft.sourcePrompt ||
                        draft.sections[0]?.body ||
                        'Generated draft policy awaiting human governance sign-off.'}
                    </p>
                    <p className="text-[13px] text-[#D2CCB8]">
                      Draft Sign-Off · {draft.category} · {draft.department} ·{' '}
                      <span className="font-mono">{draft.currentVersion}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!canApprove}
                      onClick={() => handleDraftDecision(draft, 'request_changes')}
                      className="rounded-lg border border-[#475030] bg-[#242A19] px-3.5 py-2 text-[13.5px] font-semibold text-[#E6E1D3] hover:border-[#F2AE1C] disabled:opacity-50 cursor-pointer"
                    >
                      Changes
                    </button>
                    <button
                      type="button"
                      disabled={!canApprove}
                      onClick={() => handleDraftDecision(draft, 'reject')}
                      className="rounded-lg border border-[#C83A2E]/45 bg-[#C83A2E]/15 px-3.5 py-2 text-[13.5px] font-semibold text-[#FDB4A6] hover:bg-[#C83A2E]/25 disabled:opacity-50 cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={!canApprove}
                      onClick={() => handleDraftDecision(draft, 'approve')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F2AE1C] px-4 py-2 text-[13.5px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Approve &amp; Publish</span>
                    </button>
                  </div>
                </div>
              ))}

            {showConflicts &&
              conflicts.map((conflict) => {
                const alreadyTasked = activeTasks.some(
                  (t) => t.title === `Resolve Drift: ${conflict.title}`
                );
                return (
                  <div
                    key={`conflict_${conflict.id}`}
                    className="py-5 first:pt-0 last:pb-0 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <ShieldAlert
                          className="h-4 w-4 text-[#C83A2E] shrink-0"
                          aria-hidden="true"
                        />
                        <h3 className="text-[17px] font-bold text-[#F5F2E9]">{conflict.title}</h3>
                        <StatusBadge label={conflict.severity} />
                      </div>
                      <p className="text-[15px] leading-[1.6] text-[#E6E1D3]">
                        {conflict.description}
                      </p>
                      <p className="text-[13px] text-[#D2CCB8]">
                        Policy Drift · {conflict.categories.join(' · ')}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={alreadyTasked}
                      onClick={() => handleCreateConflictTask(conflict)}
                      className="rounded-lg border border-[#475030] bg-[#242A19] px-3.5 py-2 text-[13.5px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {alreadyTasked ? 'Task Open' : '+ Create Task'}
                    </button>
                  </div>
                );
              })}

            {showTasks &&
              activeTasks.map((t) => (
                <div
                  key={`task_${t.id}`}
                  className="py-5 first:pt-0 last:pb-0 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1.5 min-w-0 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-[17px] font-bold text-[#F5F2E9]">{t.title}</h3>
                      <StatusBadge label={t.priority} />
                    </div>
                    <p className="text-[15px] leading-[1.6] text-[#D2CCB8]">{t.evidenceNote}</p>
                    <p className="text-[13px] text-[#D2CCB8]">
                      {t.assignedDepartment} · {t.category} ·{' '}
                      <span className="font-mono tabular-nums">Due {t.dueDate}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <select
                      aria-label={`Status for ${t.title}`}
                      value={t.status}
                      onChange={async (e) => {
                        const updated = await updateComplianceTask(t.id, {
                          institutionId: institution.id,
                          status: e.target.value as ComplianceTask['status'],
                        });
                        setTasks((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                      }}
                      className="rounded-lg border border-[#475030] bg-[#1D2214] px-3 py-2 text-[13.5px] text-[#F5F2E9]"
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>

                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await updateComplianceTask(t.id, {
                          institutionId: institution.id,
                          reminderTriggered: true,
                        });
                        setTasks((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[13.5px] font-semibold cursor-pointer ${
                        t.reminderTriggered
                          ? 'border-[#F2AE1C] bg-[#F2AE1C]/15 text-[#F2AE1C]'
                          : 'border-[#475030] bg-[#242A19] text-[#E6E1D3] hover:border-[#F2AE1C]'
                      }`}
                    >
                      <Bell className="h-4 w-4" aria-hidden="true" />
                      <span>{t.reminderTriggered ? 'Alert Sent' : 'Alert'}</span>
                    </button>
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>

      {selectedAct && (
        <StatutoryActBreakdownModal
          act={selectedAct}
          actIndex={selectedActIndex}
          totalActs={statutoryActs.length}
          institution={institution}
          onClose={() => setSelectedActId(null)}
          onStepAct={(delta) => {
            const nextIdx =
              (selectedActIndex + delta + statutoryActs.length) % statutoryActs.length;
            setSelectedActId(statutoryActs[nextIdx].id);
          }}
          onOpenDocument={onOpenDocument}
          onNavigateToUpload={onNavigateToUpload}
          onJumpToGenerator={onJumpToGenerator}
          onAssignAiSuggestion={handleAssignStatutorySuggestion}
        />
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  BookOpen,
  FolderOpen,
  Inbox,
  Landmark,
  Menu,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  escalateToFaculty,
  fetchDocuments,
  fetchDrafts,
  fetchInstitutions,
  fetchQueryLogs,
  fetchTickets,
  type InstitutionWithStats,
} from './api/client';
import { AskWorkspaceView } from './components/AskWorkspaceView';
import { DocumentViewerView } from './components/DocumentViewerView';
import { GovernanceStudioView } from './components/GovernanceStudioView';
import { QueueAuditWorkspaceView } from './components/QueueAuditWorkspaceView';
import { ShutterRollFolderShowcase } from './components/ui/shutter-roll-folders';
import {
  USER_ROLES,
  type Citation,
  type ClarificationTicket,
  type GovernanceTab,
  type Institution,
  type PolicyDocument,
  type PolicyDraft,
  type QueryLog,
  type UserRole,
  type ViewId,
} from './types/policy';

const ROLE_PERSONAS: Record<
  UserRole,
  { name: string; permissions: string; badgeClass: string }
> = {
  Student: {
    name: 'Aarav Sharma',
    permissions: 'Search · Citations · Escalate',
    badgeClass: 'bg-[#F5F2E9]/10 text-[#F5F2E9] border-[#F5F2E9]/25',
  },
  Faculty: {
    name: 'Dr. Sunita Rao',
    permissions: 'Search · Triage & Verify Queue',
    badgeClass: 'bg-[#F2AE1C]/15 text-[#FDE68A] border-[#F2AE1C]/40',
  },
  'Department Head': {
    name: 'Prof. Rohan Verma',
    permissions: 'Department Triage · Compliance Tasks',
    badgeClass: 'bg-[#F2AE1C]/15 text-[#FDE68A] border-[#F2AE1C]/40',
  },
  Administrator: {
    name: 'Meera Nair',
    permissions: 'Auto-Ingest · Title · Approve & Publish',
    badgeClass: 'bg-[#C83A2E]/15 text-[#FDB4A6] border-[#C83A2E]/45',
  },
  Management: {
    name: 'Dr. Vikram Patel',
    permissions: 'Full Governance · Approve & Export',
    badgeClass: 'bg-[#C83A2E]/15 text-[#FDB4A6] border-[#C83A2E]/45',
  },
};

const GOVERNANCE_TAB_LABELS: Record<GovernanceTab, string> = {
  generator: 'Policy Generator',
  compliance: 'Compliance & Rule Conflicts',
  uploads: 'Uploads & Workspace Settings',
};

export default function App() {
  const [institutions, setInstitutions] = useState<InstitutionWithStats[]>([]);
  const [activeInstId, setActiveInstId] = useState<string>('inst_itm_ft');
  const [activeRole, setActiveRole] = useState<UserRole>('Student');
  const [activeView, setActiveView] = useState<ViewId>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'ask';
    }
    return 'showcase';
  });
  const [governanceTab, setGovernanceTab] = useState<GovernanceTab>('generator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [documents, setDocuments] = useState<PolicyDocument[]>([]);
  const [queryLogs, setQueryLogs] = useState<QueryLog[]>([]);
  const [tickets, setTickets] = useState<ClarificationTicket[]>([]);
  const [drafts, setDrafts] = useState<PolicyDraft[]>([]);
  const [loadingTenant, setLoadingTenant] = useState(true);

  const [latestQueryLog, setLatestQueryLog] = useState<QueryLog | null>(null);
  const [targetCitation, setTargetCitation] = useState<Citation | null>(null);
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [queuedAskQuestion, setQueuedAskQuestion] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [loadError, setLoadError] = useState('');

  async function loadAllInstitutions(selectId?: string) {
    try {
      setLoadError('');
      const list = await fetchInstitutions();
      setInstitutions(list);
      if (selectId) {
        setActiveInstId(selectId);
      } else if (list.length > 0 && !list.some((i) => i.id === activeInstId)) {
        setActiveInstId(list[0].id);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach PolicySphere server.');
    }
  }

  async function loadTenantData(instId: string) {
    setLoadingTenant(true);
    try {
      setLoadError('');
      const [docs, logs, tkts, drfts] = await Promise.all([
        fetchDocuments(instId),
        fetchQueryLogs(instId),
        fetchTickets(instId),
        fetchDrafts(instId),
      ]);
      setDocuments(docs);
      setQueryLogs(logs);
      setTickets(tkts);
      setDrafts(drfts);
      setLatestQueryLog(logs[0] || null);
      setTargetCitation(null);
      setViewerDocId(docs[0]?.id || null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoadingTenant(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setActiveView('ask');
    }
    void loadAllInstitutions();
  }, []);

  useEffect(() => {
    if (activeInstId) {
      void loadTenantData(activeInstId);
    }
  }, [activeInstId]);

  const activeInst = institutions.find((i) => i.id === activeInstId) || institutions[0];
  const persona = ROLE_PERSONAS[activeRole];

  function notify(msg: string) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((curr) => (curr === msg ? '' : curr)), 4500);
  }

  function handleJumpToCitation(citation: Citation) {
    setTargetCitation(citation);
    setViewerDocId(citation.documentId);
    setActiveView('viewer');
    setMobileMenuOpen(false);
  }

  async function handleEscalateQuery(log: QueryLog) {
    if (!activeInst) return;
    const res = await escalateToFaculty({
      institutionId: activeInst.id,
      queryLogId: log.id,
      studentName: `${persona.name} (${activeRole})`,
      department: activeInst.departments[0] || 'Academic Affairs',
    });
    setTickets((prev) => {
      const exists = prev.some((t) => t.id === res.ticket.id);
      return exists ? prev : [res.ticket, ...prev];
    });
    setQueryLogs((prev) => prev.map((q) => (q.id === res.queryLog.id ? res.queryLog : q)));
    if (latestQueryLog?.id === res.queryLog.id) {
      setLatestQueryLog(res.queryLog);
    }
    notify('Question routed to Faculty Triage Queue.');
  }

  function handleRoleChange(nextRole: UserRole) {
    setActiveRole(nextRole);
  }

  const pendingTickets = tickets.filter((t) => t.status !== 'Verified & Replied').length;

  const navItems: Array<{
    id: ViewId;
    label: string;
    icon: typeof Search;
    badge?: number;
  }> = [
    { id: 'showcase', label: 'Overview', icon: FolderOpen },
    { id: 'ask', label: 'Ask', icon: Search },
    { id: 'viewer', label: 'Policy Reader', icon: BookOpen },
    { id: 'governance', label: 'Governance Studio', icon: Landmark },
    {
      id: 'triage',
      label: 'Faculty Triage Queue',
      icon: Inbox,
      badge: pendingTickets,
    },
  ];

  const activeViewLabel =
    activeView === 'governance'
      ? `Governance Studio / ${GOVERNANCE_TAB_LABELS[governanceTab]}`
      : navItems.find((n) => n.id === activeView)?.label || 'Ask';

  const fallbackInst: Institution = activeInst || {
    id: activeInstId,
    name: 'ITM Institute of Technology',
    shortCode: 'ITM-FT',
    type: 'Higher Education Institution',
    location: 'India',
    jurisdiction: 'UGC & AICTE Framework',
    setupMode: false,
    coursesOffered: [],
    institutionSize: 'Campus',
    studentPopulation: 2400,
    facultyStructure: 'Departmental',
    objectives: 'Grounded institutional policy access',
    regulatoryRequirements: ['UGC Regulations', 'DPDP Act 2023'],
    departments: ['Academic Affairs', 'Examinations', 'Student Welfare'],
    createdAt: '',
  };

  if (activeView === 'showcase') {
    return (
      <ShutterRollFolderShowcase
        institution={fallbackInst}
        documents={documents}
        drafts={drafts}
        onNavigateView={(view, govTab) => {
          if (govTab) setGovernanceTab(govTab);
          setActiveView(view);
          window.scrollTo({ top: 0 });
        }}
        onOpenDocument={(docId) => {
          setViewerDocId(docId);
          setTargetCitation(null);
          setActiveView('viewer');
          window.scrollTo({ top: 0 });
        }}
        onAskQuestion={(q) => {
          setQueuedAskQuestion(q);
          setActiveView('ask');
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#828B54] bg-halftone text-[#14170D] flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="flex items-center justify-between border-b border-[#383F25] bg-[#14170D] px-5 py-3.5 text-[#F5F2E9] lg:hidden">
        <button
          type="button"
          onClick={() => {
            setActiveView('ask');
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 font-display text-2xl tracking-wider uppercase text-[#F5F2E9] whitespace-nowrap cursor-pointer"
        >
          <ShieldCheck className="h-5 w-5 text-[#F2AE1C]" aria-hidden="true" />
          <span>PolicySphere</span>
        </button>
        <div className="flex items-center gap-2.5">
          <span className="rounded-md border border-[#F2AE1C]/45 bg-[#F2AE1C]/15 px-3 py-0.5 text-[13px] font-semibold text-[#FDE68A] whitespace-nowrap">
            {activeRole}
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="rounded-lg border border-white/15 p-2 text-[#F5F2E9] hover:bg-white/10"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Deep Black Left Rail */}
      <aside
        aria-label="Primary Workspace Navigation"
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } lg:flex w-full lg:w-76 shrink-0 flex-col bg-[#14170D] text-[#F5F2E9] border-b lg:border-b-0 lg:border-r border-[#383F25]`}
      >
        {/* Brand Identity */}
        <div className="hidden lg:flex items-center justify-between border-b border-[#383F25] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-[#F2AE1C] shrink-0" aria-hidden="true" />
            <span className="font-display text-2xl tracking-wider uppercase text-[#F5F2E9] whitespace-nowrap">
              PolicySphere
            </span>
          </div>
          <span className="font-mono text-[12px] font-semibold uppercase tracking-wider text-[#C83A2E] whitespace-nowrap">
            Compliance AI
          </span>
        </div>

        {/* Unified Top-Left Workspace & Role Switcher */}
        <div className="border-b border-white/10 p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="rail-institution-select"
              className="block text-[13px] font-medium text-[#D2CCB8]"
            >
              Institution Workspace
            </label>
            <select
              id="rail-institution-select"
              value={activeInstId}
              onChange={(e) => {
                setActiveInstId(e.target.value);
                setMobileMenuOpen(false);
              }}
              className="w-full rounded-lg border border-white/15 bg-[#1D2214] px-3 py-2 text-[14px] font-medium text-[#F5F2E9] focus:border-[#F2AE1C] focus:outline-none"
            >
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="rail-role-select"
              className="block text-[13px] font-medium text-[#D2CCB8]"
            >
              Active Role &amp; Persona
            </label>
            <select
              id="rail-role-select"
              value={activeRole}
              onChange={(e) => handleRoleChange(e.target.value as UserRole)}
              className="w-full rounded-lg border border-white/15 bg-[#1D2214] px-3 py-2 text-[14px] font-medium text-[#F5F2E9] focus:border-[#F2AE1C] focus:outline-none"
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r} — {ROLE_PERSONAS[r].name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-white/10 bg-[#2C331E]/80 px-3.5 py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-semibold text-[#F5F2E9] truncate">{persona.name}</span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-semibold whitespace-nowrap shrink-0 ${persona.badgeClass}`}
              >
                {activeRole}
              </span>
            </div>
            <div className="text-[13px] text-[#D2CCB8] truncate">{persona.permissions}</div>
          </div>
        </div>

        {/* Clean 4-Item Primary Navigation */}
        <nav className="flex-1 space-y-1.5 p-4 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-[15px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#F2AE1C] text-[#14170D] shadow-offset-ink'
                    : 'text-[#E6E1D3] hover:bg-white/10 hover:text-[#F5F2E9]'
                }`}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`rounded-md px-2.5 py-0.5 font-mono text-[13px] font-bold tabular-nums ${
                      isActive
                        ? 'bg-[#14170D] text-[#F2AE1C]'
                        : 'bg-[#C83A2E] text-[#F5F2E9]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#383F25] px-5 py-3.5 text-[13px] text-[#D2CCB8] flex items-center justify-between gap-2">
          <span className="truncate">{activeInst?.shortCode || 'TENANT'}</span>
          <span className="font-mono tabular-nums whitespace-nowrap">
            {documents.length} docs · {tickets.length} tickets
          </span>
        </div>
      </aside>

      {/* Main Black Halftone Canvas */}
      <div className="flex-1 flex flex-col min-w-0 bg-halftone">
        <header className="border-b border-[#383F25] bg-[#14170D]/95 px-6 py-4">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[15px] min-w-0">
              <span className="font-medium text-[#D2CCB8] truncate max-w-[200px] sm:max-w-[300px]">
                {activeInst?.name || 'PolicySphere'}
              </span>
              <span className="text-[#68724A] shrink-0" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#F5F2E9] truncate">{activeViewLabel}</span>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-[13px] text-[#D2CCB8]">
              <span className="whitespace-nowrap">{persona.permissions}</span>
              <span className="font-mono text-[#F2AE1C] whitespace-nowrap">· {activeRole}</span>
            </div>
          </div>
        </header>

        {toastMsg && (
          <div role="status" className="mx-auto mt-5 w-full max-w-6xl px-6 lg:px-8">
            <div className="rounded-lg border-2 border-[#14170D] bg-[#14170D] px-5 py-3 text-[15px] font-medium text-[#FDE68A] shadow-offset-amber">
              {toastMsg}
            </div>
          </div>
        )}

        <main className="flex-1 p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {loadError && (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#C83A2E] bg-[#14170D] px-5 py-4 text-[15px] text-[#FDB4A6]"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => {
                  void loadAllInstitutions();
                  if (activeInstId) void loadTenantData(activeInstId);
                }}
                className="rounded-lg bg-[#F2AE1C] px-3.5 py-1.5 text-[13px] font-bold text-[#14170D] hover:bg-[#F8C446] cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          )}
          {!activeInst || loadingTenant ? (
            <div className="rounded-xl border-2 border-[#14170D] bg-[#14170D] p-8 space-y-4">
              <div className="h-5 w-56 rounded bg-[#5E663C]/40" />
              <div className="h-24 w-full rounded bg-[#828B54]/20" />
            </div>
          ) : (
            <>
              {activeView === 'ask' && (
                <AskWorkspaceView
                  key={`ask_${activeInst.id}`}
                  institution={activeInst}
                  documents={documents}
                  role={activeRole}
                  userName={`${persona.name} (${activeRole})`}
                  onQueryCompleted={(log, autoTicket) => {
                    setLatestQueryLog(log);
                    setQueryLogs((prev) => {
                      const idx = prev.findIndex((p) => p.id === log.id);
                      if (idx >= 0) {
                        const copy = [...prev];
                        copy[idx] = log;
                        return copy;
                      }
                      return [log, ...prev];
                    });
                    if (autoTicket) {
                      setTickets((prev) => {
                        const exists = prev.some((t) => t.id === autoTicket.id);
                        return exists ? prev : [autoTicket, ...prev];
                      });
                    }
                  }}
                  onDocumentUploaded={(doc) => {
                    setDocuments((prev) => [doc, ...prev]);
                    loadAllInstitutions();
                    notify(`Indexed workbook "${doc.title}" into Policy Register.`);
                  }}
                  onOpenDocument={(docId) => {
                    setViewerDocId(docId);
                    setTargetCitation(null);
                    setActiveView('viewer');
                  }}
                  onJumpToCitation={handleJumpToCitation}
                  onEscalateQuery={handleEscalateQuery}
                  onOpenTriageQueue={() => setActiveView('triage')}
                  initialQuestion={queuedAskQuestion}
                  onInitialQuestionConsumed={() => setQueuedAskQuestion(null)}
                />
              )}

              {activeView === 'viewer' && (
                <DocumentViewerView
                  institution={activeInst}
                  documents={documents}
                  targetCitation={targetCitation}
                  selectedDocId={viewerDocId}
                  onSelectDoc={(id) => {
                    setViewerDocId(id);
                    setTargetCitation(null);
                  }}
                  onNavigateToUpload={() => {
                    setGovernanceTab('uploads');
                    setActiveView('governance');
                  }}
                />
              )}

              {activeView === 'governance' && (
                <GovernanceStudioView
                  activeTab={governanceTab}
                  onTabChange={setGovernanceTab}
                  institutions={institutions}
                  activeInstitution={activeInst}
                  role={activeRole}
                  userName={`${persona.name} (${activeRole})`}
                  documents={documents}
                  drafts={drafts}
                  onSelectWorkspace={(instId, role, view, govTab) => {
                    setActiveInstId(instId);
                    setActiveRole(role);
                    setActiveView(view);
                    if (govTab) {
                      setGovernanceTab(govTab);
                    }
                  }}
                  onInstitutionCreated={async (newId) => {
                    await loadAllInstitutions(newId);
                  }}
                  onInstitutionUpdated={() => loadAllInstitutions()}
                  onDocumentUploaded={(doc) => {
                    setDocuments((prev) => [doc, ...prev]);
                    loadAllInstitutions();
                    notify(`Ingested & auto-indexed "${doc.title}" (${doc.category}).`);
                  }}
                  onDocumentUpdated={(updatedDoc) => {
                    setDocuments((prev) =>
                      prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
                    );
                    notify(`Updated metadata for "${updatedDoc.title}".`);
                  }}
                  onDocumentDeleted={(docId) => {
                    setDocuments((prev) => prev.filter((d) => d.id !== docId));
                    loadAllInstitutions();
                  }}
                  onOpenDocument={(docId, citation) => {
                    setViewerDocId(docId);
                    setTargetCitation(citation || null);
                    setActiveView('viewer');
                  }}
                  onVerificationTicketCreated={async () => {
                    const [logs, tkts] = await Promise.all([
                      fetchQueryLogs(activeInst.id),
                      fetchTickets(activeInst.id),
                    ]);
                    setQueryLogs(logs);
                    setTickets(tkts);
                    await loadAllInstitutions();
                  }}
                  onDraftCreated={(created) => {
                    setDrafts((prev) => [created, ...prev]);
                    loadAllInstitutions();
                  }}
                  onDraftUpdated={(updated) => {
                    setDrafts((prev) =>
                      prev.map((d) => (d.id === updated.id ? updated : d))
                    );
                  }}
                  onDraftApproved={(updatedDraft, publishedDoc) => {
                    setDrafts((prev) =>
                      prev.map((d) => (d.id === updatedDraft.id ? updatedDraft : d))
                    );
                    if (publishedDoc) {
                      setDocuments((prev) => [publishedDoc, ...prev]);
                    }
                    loadAllInstitutions();
                  }}
                />
              )}

              {activeView === 'triage' && (
                <QueueAuditWorkspaceView
                  institution={activeInst}
                  role={activeRole}
                  userName={`${persona.name} (${activeRole})`}
                  tickets={tickets}
                  onTicketUpdated={(updated) => {
                    setTickets((prev) =>
                      prev.map((t) => (t.id === updated.id ? updated : t))
                    );
                    loadAllInstitutions();
                  }}
                  onJumpToCitation={handleJumpToCitation}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { ClipboardCheck, FileUp, Sparkles } from 'lucide-react';
import type { InstitutionWithStats } from '../api/client';
import type {
  Citation,
  GovernanceTab,
  Institution,
  PolicyCategory,
  PolicyDocument,
  PolicyDraft,
  UserRole,
  ViewId,
} from '../types/policy';
import { AdminSettingsView } from './AdminSettingsView';
import { ManagementComplianceView } from './ManagementComplianceView';
import { PolicyGeneratorView } from './PolicyGeneratorView';

interface GovernanceStudioViewProps {
  activeTab: GovernanceTab;
  onTabChange: (tab: GovernanceTab) => void;
  institutions: InstitutionWithStats[];
  activeInstitution: Institution;
  role: UserRole;
  userName: string;
  documents: PolicyDocument[];
  drafts: PolicyDraft[];
  onSelectWorkspace: (
    institutionId: string,
    role: UserRole,
    view: ViewId,
    govTab?: GovernanceTab
  ) => void;
  onInstitutionCreated: (newInstId: string) => Promise<void>;
  onInstitutionUpdated: (inst: Institution) => void;
  onDocumentUploaded: (doc: PolicyDocument) => void;
  onDocumentUpdated: (doc: PolicyDocument) => void;
  onDocumentDeleted: (docId: string) => void;
  onOpenDocument: (docId: string, citation?: Citation) => void;
  onDraftCreated: (draft: PolicyDraft) => void;
  onDraftUpdated: (draft: PolicyDraft) => void;
  onDraftApproved: (draft: PolicyDraft, publishedDoc?: PolicyDocument) => void;
  onVerificationTicketCreated?: () => void;
}

export function GovernanceStudioView({
  activeTab,
  onTabChange,
  institutions,
  activeInstitution,
  role,
  userName,
  documents,
  drafts,
  onSelectWorkspace,
  onInstitutionCreated,
  onInstitutionUpdated,
  onDocumentUploaded,
  onDocumentUpdated,
  onDocumentDeleted,
  onOpenDocument,
  onDraftCreated,
  onDraftUpdated,
  onDraftApproved,
}: GovernanceStudioViewProps) {
  const [generatorCategory, setGeneratorCategory] = useState<PolicyCategory | 'Auto'>('Auto');

  const tabs: Array<{
    id: GovernanceTab;
    label: string;
    icon: typeof Sparkles;
  }> = [
    { id: 'generator', label: 'Policy Generator', icon: Sparkles },
    { id: 'compliance', label: 'Compliance & Rule Conflicts', icon: ClipboardCheck },
    { id: 'uploads', label: 'Uploads & Workspace Settings', icon: FileUp },
  ];

  return (
    <div className="space-y-8">
      {/* Clean Architectural Underline Tab Bar */}
      <div className="border-b-2 border-[#14170D]/25">
        <div
          role="tablist"
          aria-label="Governance Studio Sections"
          className="-mb-0.5 flex flex-wrap items-center gap-4 sm:gap-6"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-[15px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded-t-lg ${
                  isActive
                    ? 'border-[#14170D] bg-[#14170D] text-[#F2AE1C]'
                    : 'border-transparent text-[#14170D]/80 hover:border-[#14170D] hover:text-[#14170D]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Sub-Tab Panel */}
      {activeTab === 'generator' && (
        <PolicyGeneratorView
          key={`gen_${activeInstitution.id}`}
          institution={activeInstitution}
          role={role}
          userName={userName}
          drafts={drafts}
          initialCategory={generatorCategory}
          onDraftCreated={onDraftCreated}
          onDraftUpdated={onDraftUpdated}
        />
      )}

      {activeTab === 'compliance' && (
        <ManagementComplianceView
          key={`comp_${activeInstitution.id}`}
          institution={activeInstitution}
          role={role}
          userName={userName}
          documents={documents}
          drafts={drafts}
          onDraftApproved={onDraftApproved}
          onDocumentUpdated={onDocumentUpdated}
          onOpenDocument={onOpenDocument}
          onNavigateToUpload={() => onTabChange('uploads')}
          onJumpToGenerator={(cat) => {
            setGeneratorCategory(cat);
            onTabChange('generator');
          }}
        />
      )}

      {activeTab === 'uploads' && (
        <AdminSettingsView
          key={`adm_${activeInstitution.id}`}
          institutions={institutions}
          institution={activeInstitution}
          role={role}
          userName={userName}
          documents={documents}
          onSelectWorkspace={onSelectWorkspace}
          onInstitutionCreated={onInstitutionCreated}
          onInstitutionUpdated={onInstitutionUpdated}
          onDocumentUploaded={onDocumentUploaded}
          onDocumentUpdated={onDocumentUpdated}
          onDocumentDeleted={onDocumentDeleted}
          onOpenDocument={onOpenDocument}
        />
      )}
    </div>
  );
}

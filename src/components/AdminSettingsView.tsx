import { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileUp,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  createInstitution,
  deletePolicyDocument,
  updateDocumentMetadata,
  uploadPolicyDocument,
  type InstitutionWithStats,
} from '../api/client';
import {
  POLICY_CATEGORIES,
  type GovernanceTab,
  type Institution,
  type PolicyCategory,
  type PolicyDocument,
  type UserRole,
  type ViewId,
} from '../types/policy';
import { StatusBadge } from './StatusBadge';

interface AdminSettingsViewProps {
  institutions: InstitutionWithStats[];
  institution: Institution;
  role: UserRole;
  userName: string;
  documents: PolicyDocument[];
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
  onOpenDocument: (docId: string) => void;
}

interface IngestionSummary {
  docTitle: string;
  pages: number;
  chunksIndexed: number;
  category: PolicyCategory;
  department: string;
  version: string;
  effectiveDate: string;
  reviewDueDate: string;
  confidenceNote: string;
  readinessScore?: number;
  autoCompletedCount?: number;
}

export function AdminSettingsView({
  institutions,
  institution,
  role,
  userName,
  documents,
  onSelectWorkspace,
  onInstitutionCreated,
  onDocumentUploaded,
  onDocumentUpdated,
  onDocumentDeleted,
  onOpenDocument,
}: AdminSettingsViewProps) {
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [showManualOverrides, setShowManualOverrides] = useState(false);
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Auto');
  const [category, setCategory] = useState<PolicyCategory | 'Auto'>('Auto');
  const [version, setVersion] = useState('Auto');
  const [effectiveDate, setEffectiveDate] = useState('Auto');
  const [reviewDueDate, setReviewDueDate] = useState('Auto');
  const [uploading, setUploading] = useState(false);
  const [ingestionResult, setIngestionResult] = useState<IngestionSummary | null>(null);
  const [uploadErr, setUploadErr] = useState('');

  // Workspace Creator State
  const [showCreateWs, setShowCreateWs] = useState(false);
  const [wsName, setWsName] = useState('');
  const [wsCode, setWsCode] = useState('');
  const [wsType, setWsType] = useState('Private University / Engineering College');
  const [wsLocation, setWsLocation] = useState('');
  const [wsJurisdiction, setWsJurisdiction] = useState('');
  const [wsCourses, setWsCourses] = useState('');
  const [wsPop, setWsPop] = useState('600');
  const [creatingWs, setCreatingWs] = useState(false);
  const [wsErr, setWsErr] = useState('');

  async function processFileUpload(selectedFile: File) {
    setUploadErr('');
    setIngestionResult(null);
    const ext = selectedFile.name.toLowerCase().split('.').pop() || '';
    if (!['pdf', 'docx', 'txt', 'xlsx', 'xls'].includes(ext)) {
      setUploadErr(`Unsupported file type ".${ext}". Please upload a .pdf, .docx, .txt, or .xlsx file.`);
      return;
    }

    setUploading(true);
    try {
      const bytes = await selectedFile.arrayBuffer();
      const bufferedFile = new File([bytes], selectedFile.name, {
        type: selectedFile.type || 'application/octet-stream',
      });
      const fd = new FormData();
      fd.append('file', bufferedFile);
      fd.append('institutionId', institution.id);
      fd.append('title', title.trim() || 'Auto');
      fd.append('department', department);
      fd.append('category', category);
      fd.append('version', version.trim() || 'Auto');
      fd.append('effectiveDate', effectiveDate || 'Auto');
      fd.append('reviewDueDate', reviewDueDate || 'Auto');
      fd.append('uploadedBy', `${userName} (${role})`);

      const res = await uploadPolicyDocument(fd);
      onDocumentUploaded(res.document);
      setIngestionResult({
        docTitle: res.document.title,
        pages: res.document.pages.length,
        chunksIndexed: res.chunksIndexed,
        category: res.document.category,
        department: res.document.department,
        version: res.document.version,
        effectiveDate: res.document.effectiveDate,
        reviewDueDate: res.document.reviewDueDate,
        confidenceNote: res.autoTagged?.confidenceNote || 'Indexed cleanly.',
        readinessScore: res.complianceOverview?.readinessScore,
        autoCompletedCount: res.complianceOverview?.autoCompletedCount,
      });
      setFile(null);
      setTitle('');
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setUploadErr('Select or drop a .pdf, .docx, .txt, or .xlsx file first.');
      return;
    }
    await processFileUpload(file);
  }

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!wsName.trim()) {
      setWsErr('Institution name is required.');
      return;
    }
    setWsErr('');
    setCreatingWs(true);
    try {
      const created = await createInstitution({
        name: wsName.trim(),
        shortCode: wsCode.trim(),
        type: wsType.trim(),
        location: wsLocation.trim() || 'India',
        jurisdiction: wsJurisdiction.trim() || 'UGC Higher Education Framework',
        coursesOffered: wsCourses
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        studentPopulation: Number(wsPop) || 500,
        setupMode: true,
      });
      await onInstitutionCreated(created.id);
      setShowCreateWs(false);
      setWsName('');
      setWsCode('');
      setWsLocation('');
      setWsJurisdiction('');
      setWsCourses('');
      onSelectWorkspace(created.id, 'Administrator', 'governance', 'generator');
    } catch (err) {
      setWsErr(err instanceof Error ? err.message : 'Failed to create workspace.');
    } finally {
      setCreatingWs(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* 1. Dropzone-First Automated Ingestion Pipeline */}
      <section className="rounded-xl border border-[#383F25] bg-[#14170D] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-[24px] font-bold leading-snug text-[#F5F2E9]">
              Automated Document Ingestion &amp; Indexing
            </h1>
            <p className="text-[15px] leading-[1.6] text-[#E6E1D3]">
              Drop a .pdf, .docx, .txt, or .xlsx file for{' '}
              <span className="font-semibold text-[#F5F2E9]">{institution.name}</span>. Pages,
              sections, category, department, effective date, and review due date are extracted
              automatically and compliance readiness recalculates on completion.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[13px] text-[#F2AE1C]">
            <Shield className="h-4 w-4" aria-hidden="true" />
            <span>Tenant: {institution.shortCode}</span>
          </span>
        </div>

        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) {
                setFile(dropped);
              }
            }}
            className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
              dragActive
                ? 'border-[#F2AE1C] bg-[#242A19]'
                : 'border-[#475030] bg-[#1D2214]'
            }`}
          >
            <FileUp className="mx-auto h-7 w-7 text-[#F2AE1C]" aria-hidden="true" />
            <p className="mt-2 text-[15px] font-medium text-[#F5F2E9]">
              {file ? `Ready to ingest: ${file.name}` : 'Drop institutional policy document here'}
            </p>
            <p className="mt-1 text-[13px] text-[#D2CCB8]">
              Supports .pdf, .docx, .txt, and .xlsx with automatic section &amp; page marker parsing
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <label
                htmlFor="policy-file-input"
                className="cursor-pointer rounded-lg border border-[#475030] bg-[#242A19] px-4 py-2 text-[14px] font-medium text-[#F5F2E9] hover:border-[#F2AE1C]"
              >
                <span>{file ? 'Change File' : 'Browse Files'}</span>
                <input
                  id="policy-file-input"
                  type="file"
                  accept=".pdf,.docx,.txt,.xlsx,.xls"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                  }}
                  className="sr-only"
                />
              </label>

              <button
                type="submit"
                disabled={uploading || !file}
                className="inline-flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-5 py-2 text-[14px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{uploading ? 'Extracting & Indexing...' : 'Auto-Ingest & Update Compliance'}</span>
              </button>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowManualOverrides((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#C5BFA8] hover:text-[#F5F2E9]"
            >
              {showManualOverrides ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Optional Manual Tag &amp; Date Overrides (Default: Auto-Detect All)</span>
            </button>

            {showManualOverrides && (
              <div className="mt-3 grid gap-4 rounded-lg border border-[#383F25] bg-[#242A19] p-5 md:grid-cols-3">
                <div>
                  <label htmlFor="doc-title-input" className="mb-1.5 block text-[13px] text-[#B5B09B]">
                    Document Title
                  </label>
                  <input
                    id="doc-title-input"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Auto-detect"
                    className="w-full rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                  />
                </div>
                <div>
                  <label htmlFor="doc-cat-select" className="mb-1.5 block text-[13px] text-[#B5B09B]">
                    Policy Category
                  </label>
                  <select
                    id="doc-cat-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PolicyCategory | 'Auto')}
                    className="w-full rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9]"
                  >
                    <option value="Auto">Auto-Detect Category</option>
                    {POLICY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="doc-dept-select" className="mb-1.5 block text-[13px] text-[#B5B09B]">
                    Department
                  </label>
                  <select
                    id="doc-dept-select"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9]"
                  >
                    <option value="Auto">Auto-Assign Department</option>
                    {institution.departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="doc-ver-input" className="mb-1.5 block text-[13px] text-[#B5B09B]">
                    Version
                  </label>
                  <input
                    id="doc-ver-input"
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="Auto"
                    className="w-full rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 font-mono text-[14px] text-[#F5F2E9]"
                  />
                </div>
                <div>
                  <label htmlFor="doc-eff-input" className="mb-1.5 block text-[13px] text-[#B5B09B]">
                    Effective Date (optional override)
                  </label>
                  <input
                    id="doc-eff-input"
                    type="date"
                    value={effectiveDate === 'Auto' ? '' : effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value || 'Auto')}
                    className="w-full rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 font-mono text-[14px] text-[#F5F2E9]"
                  />
                </div>
                <div>
                  <label htmlFor="doc-rev-input" className="mb-1.5 block text-[13px] text-[#B5B09B]">
                    Review Due Date (optional override)
                  </label>
                  <input
                    id="doc-rev-input"
                    type="date"
                    value={reviewDueDate === 'Auto' ? '' : reviewDueDate}
                    onChange={(e) => setReviewDueDate(e.target.value || 'Auto')}
                    className="w-full rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 font-mono text-[14px] text-[#F5F2E9]"
                  />
                </div>
              </div>
            )}
          </div>
        </form>

        {uploadErr && (
          <div role="alert" className="rounded-lg border border-[#C83A2E]/50 bg-[#C83A2E]/15 px-4 py-3 text-[15px] text-[#FDB4A6]">
            {uploadErr}
          </div>
        )}

        {ingestionResult && (
          <div
            data-testid="ingestion-summary"
            className="rounded-xl border border-[#F2AE1C]/45 bg-[#F2AE1C]/12 p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[#FDE68A]">
                <CheckCircle2 className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
                <span>Ingested &amp; Auto-Indexed: {ingestionResult.docTitle}</span>
              </div>
              {typeof ingestionResult.readinessScore === 'number' && (
                <span className="font-mono text-[13px] font-semibold text-[#F2AE1C]">
                  Compliance Readiness: {ingestionResult.readinessScore}%
                  {ingestionResult.autoCompletedCount
                    ? ` · ${ingestionResult.autoCompletedCount} gap task(s) auto-resolved`
                    : ''}
                </span>
              )}
            </div>
            <div className="grid gap-2 text-[14px] text-[#FDE68A] sm:grid-cols-3">
              <div>
                <span className="text-[#F2AE1C]">Auto-Category:</span>{' '}
                <span className="font-semibold">{ingestionResult.category}</span>
              </div>
              <div>
                <span className="text-[#F2AE1C]">Department:</span>{' '}
                <span className="font-semibold">{ingestionResult.department}</span>
              </div>
              <div>
                <span className="text-[#F2AE1C]">Version &amp; Index:</span>{' '}
                <span className="font-mono font-semibold">
                  {ingestionResult.version} · {ingestionResult.pages}p / {ingestionResult.chunksIndexed} chunks
                </span>
              </div>
              <div>
                <span className="text-[#F2AE1C]">Effective Date:</span>{' '}
                <span className="font-mono font-semibold">{ingestionResult.effectiveDate}</span>
              </div>
              <div>
                <span className="text-[#F2AE1C]">Next Review Due:</span>{' '}
                <span className="font-mono font-semibold">{ingestionResult.reviewDueDate}</span>
              </div>
              <div className="sm:col-span-3 text-[#F2AE1C]">{ingestionResult.confidenceNote}</div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Indexed Policy Register Table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[22px] font-bold text-[#14170D]">
              Indexed Policy Register ({documents.length})
            </h2>
            <p className="text-[14px] font-medium text-[#14170D]/90">
              Override any auto-detected category or department inline without re-uploading.
            </p>
          </div>
          <span className="rounded bg-[#14170D] px-2.5 py-0.5 font-mono text-[13px] font-semibold text-[#F2AE1C]">
            Scope: {institution.shortCode}
          </span>
        </div>

        {documents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#475030] bg-[#1D2214] p-8 text-center text-[15px] text-[#B5B09B]">
            No documents uploaded yet in {institution.name}.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#383F25] bg-[#1D2214]">
            <table className="w-full text-left text-[15px]">
              <thead className="border-b border-[#383F25] bg-[#242A19] text-[13px] font-semibold text-[#B5B09B]">
                <tr>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Category Tag</th>
                  <th className="px-4 py-3">Department Tag</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#383F25]">
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc.id)}
                        className="font-semibold text-[#F5F2E9] hover:underline text-left"
                      >
                        {doc.title}
                      </button>
                      <div className="text-[13px] text-[#B5B09B]">
                        {doc.fileName} · {doc.version} · {doc.pages.length} page(s)
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        aria-label={`Category override for ${doc.title}`}
                        value={doc.category}
                        onChange={async (e) => {
                          const updated = await updateDocumentMetadata(institution.id, doc.id, {
                            category: e.target.value as PolicyCategory,
                          });
                          onDocumentUpdated(updated);
                        }}
                        className="rounded-md border border-[#475030] bg-[#181C10] px-2.5 py-1.5 text-[13px] text-[#F5F2E9]"
                      >
                        {POLICY_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        aria-label={`Department override for ${doc.title}`}
                        value={doc.department}
                        onChange={async (e) => {
                          const updated = await updateDocumentMetadata(institution.id, doc.id, {
                            department: e.target.value,
                          });
                          onDocumentUpdated(updated);
                        }}
                        className="rounded-md border border-[#475030] bg-[#181C10] px-2.5 py-1.5 text-[13px] text-[#F5F2E9]"
                      >
                        {!institution.departments.includes(doc.department) && (
                          <option value={doc.department}>{doc.department}</option>
                        )}
                        {institution.departments.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[13px] text-[#C5BFA8] tabular-nums whitespace-nowrap">
                      <div>Eff: {doc.effectiveDate}</div>
                      <div>Rev: {doc.reviewDueDate}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={doc.status === 'Official / Published' ? 'Verified Policy' : doc.status}
                      />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePolicyDocument(institution.id, doc.id);
                          onDocumentDeleted(doc.id);
                        }}
                        aria-label={`Delete ${doc.title}`}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-[#FDB4A6] hover:bg-[#C83A2E]/15 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Multi-Tenant Workspaces */}
      <section className="border-t-2 border-[#14170D]/20 pt-8">
        {/* Tenant Directory & New Workspace Creator */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-bold text-[#14170D]">
                Institutional Workspaces ({institutions.length})
              </h2>
              <p className="text-[13px] font-medium text-[#14170D]/90">
                Switch isolated multi-tenant workspaces or provision a new campus.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateWs((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-3.5 py-2 text-[13px] font-bold text-[#14170D] hover:bg-[#F8C446] cursor-pointer"
            >
              {showCreateWs ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{showCreateWs ? 'Close' : 'New Workspace'}</span>
            </button>
          </div>

          {showCreateWs && (
            <form
              onSubmit={handleCreateWorkspace}
              className="rounded-xl border border-[#383F25] bg-[#14170D] p-5 space-y-4"
            >
              <h3 className="text-[17px] font-semibold text-[#F5F2E9]">
                Create Isolated Tenant Workspace
              </h3>
              {wsErr && (
                <div className="rounded-md border border-[#C83A2E]/45 bg-[#C83A2E]/15 px-3 py-2 text-[13px] text-[#FDB4A6]">
                  {wsErr}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  aria-label="New institution name"
                  type="text"
                  required
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  placeholder="Institution Name *"
                  className="rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                />
                <input
                  aria-label="New institution short code"
                  type="text"
                  value={wsCode}
                  onChange={(e) => setWsCode(e.target.value)}
                  placeholder="Short Code (e.g., HIDT)"
                  className="rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                />
                <input
                  aria-label="New institution type"
                  type="text"
                  value={wsType}
                  onChange={(e) => setWsType(e.target.value)}
                  placeholder="Institution Type"
                  className="rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                />
                <input
                  aria-label="New institution location"
                  type="text"
                  value={wsLocation}
                  onChange={(e) => setWsLocation(e.target.value)}
                  placeholder="City & State"
                  className="rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                />
                <input
                  aria-label="New institution jurisdiction"
                  type="text"
                  value={wsJurisdiction}
                  onChange={(e) => setWsJurisdiction(e.target.value)}
                  placeholder="Regulatory Jurisdiction"
                  className="rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                />
                <input
                  aria-label="Estimated student population"
                  type="number"
                  min={10}
                  value={wsPop}
                  onChange={(e) => setWsPop(e.target.value)}
                  placeholder="Students"
                  className="rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                />
                <input
                  aria-label="Courses offered"
                  type="text"
                  value={wsCourses}
                  onChange={(e) => setWsCourses(e.target.value)}
                  placeholder="Programmes (comma-separated)"
                  className="sm:col-span-2 rounded-lg border border-[#475030] bg-[#181C10] px-3 py-2 text-[14px] text-[#F5F2E9] placeholder:text-[#8C8772]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creatingWs}
                  className="rounded-lg bg-[#F5F2E9] px-4 py-2 text-[14px] font-semibold text-[#181C10] hover:bg-white disabled:opacity-50"
                >
                  {creatingWs ? 'Creating...' : 'Create & Open Generator'}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-[#383F25] rounded-xl border border-[#383F25] bg-[#1D2214]">
            {institutions.map((inst) => {
              const isCurrent = inst.id === institution.id;
              return (
                <div key={inst.id} className="p-5 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#B5B09B] shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-[16px] text-[#F5F2E9] truncate">
                        {inst.name}
                      </span>
                      {isCurrent && (
                        <span className="font-mono text-[13px] font-semibold uppercase text-[#F2AE1C]">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-[13px] text-[#B5B09B]">
                      <span className="font-mono">{inst.shortCode}</span> · {inst.location} ·{' '}
                      {inst.stats.documents} docs · {inst.stats.drafts} drafts
                    </div>
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectWorkspace(
                          inst.id,
                          inst.setupMode ? 'Administrator' : 'Student',
                          inst.setupMode ? 'governance' : 'ask',
                          inst.setupMode ? 'generator' : undefined
                        )
                      }
                      className="rounded-md border border-[#475030] bg-[#242A19] px-3.5 py-2 text-[13px] font-medium text-[#E6E1D3] hover:border-[#8C8772] shrink-0"
                    >
                      Switch
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

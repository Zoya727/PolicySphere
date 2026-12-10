<div align="center">
 
# 🏛️ PolicySphere
 
**Multi-Tenant Institutional Policy Search, Grounded Verification & Compliance Governance Platform**
 
</div>
 
PolicySphere enables colleges and universities to **centralize official institutional policies**, **answer student and faculty questions with exact verbatim citations**, **draft new policies with human-in-the-loop governance**, **audit statutory compliance**, and **escalate ambiguous or uncovered queries** to authorized faculty reviewers.
 
---
 
## 📑 Table of Contents
 
- [Key Capabilities](#-key-capabilities)
- [Role-Based Personas](#-role-based-personas)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [API Endpoints Overview](#-api-endpoints-overview)
 
---
 
## ✨ Key Capabilities
 
### 1. Grounded Policy Q&A & Clause Dossier (Ask)
 
- **Strict tenant-scoped retrieval** – Searches only within the active institution's *Official / Published* policy corpus (`server/retrieval.ts`). Zero cross-tenant leakage.
- **Verbatim citations & line-level attribution** – Every answer links to the source document title, section number, page number, line range, and exact verbatim quote.
- **4-part Clause Dossier & legality verification** – Each response is synthesized into:
  1. **Problem Clause** – the governing rule or threshold
  2. **Related Clause** – exceptions, condonations, disclosures, or appeals
  3. **Solution Pathway** – compliant steps to follow
  4. **Legality / Policy Verdict** – *Legal & Permitted*, *Conditional / Requires Approval*, *Illegal / Policy Violation*, or *No Exemption Available*, plus an **AI Action Suggestion** checklist
- **Zero-hallucination abstention & auto-escalation** – Queries with no matching institutional coverage return *"This information is not covered in the available institutional policy documents"* (Not Found). Ambiguous, discretionary, disciplinary, or uncovered queries automatically create a ticket in the Faculty Triage Queue.
- **Voice query input** – Record spoken policy questions in the browser via `GlyphMoundVoiceInput` and transcribe them using Gemini (`/api/voice/transcribe`).
- **Excel workbook compliance audit** – Attach `.xlsx` / `.xls` spreadsheets directly in Ask (`/api/search/analyze-excel`) to audit rows against active institutional policies, and optionally index the workbook into the policy register.
- **Resilient extractive fallback** – If `GEMINI_API_KEY` is not configured or an upstream AI request is rate-limited, `buildDeterministicExtractiveAnswer` provides deterministic, grounded extractive verification without breaking workflows.
 
### 2. Interactive Policy Reader
 
- Browse parsed `.pdf`, `.docx`, `.txt`, and `.xlsx` documents page by page with automatic section outlines and line numbering.
- Clicking any citation pill in **Ask** or the **Faculty Triage Queue** jumps straight to the cited document, page, and highlighted paragraph.
 
### 3. Governance Studio
 
#### AI Policy Generator
 
- **Guided intake & clarifying Q&A** – Analyzes the institution profile and regulatory context, then asks targeted clarifying questions before drafting.
- **One-click drafting** – Generates a complete, numbered policy draft from a plain-English prompt (Purpose & Scope, Definitions, Core Provisions, Procedures & Timelines, Exceptions & Appeals, Governance & Review), along with regulatory notes, assumptions, missing-info warnings, and a readiness checklist.
- **Versioned editing & human-in-the-loop approval** – Track revisions (v0.1 Draft, v0.2 Draft, …), submit for review, and enforce role-gated approval (**Administrator** or **Management** only) before publishing a draft into the live searchable corpus.
- **Exports** – Download any draft as a formatted `.docx` or `.pdf`.
 
#### Compliance & Rule Conflicts
 
- Computes an institutional **Readiness Score** across 10 mandatory policy categories: Admissions, Attendance, Examinations, Academic Integrity, Student Conduct, Grievance Redressal, Anti-Ragging, Faculty Management, Data Privacy, and Cybersecurity.
- Evaluates coverage against **statutory frameworks**: DPDP Act 2023, RTI Act 2005, UGC Regulations, AICTE Norms, POSH Act, and the UGC Anti-Ragging Mandate.
- Detects upcoming review deadlines, version drift, and cross-document rule conflicts, with AI-recommended remediation tasks and PDF compliance report exports.
- Includes a **5-scenario grounding verification suite** (`/api/governance/verify-scenarios`) and a downloadable **governance submission report** PDF (`/api/governance/submission-report`).
 
#### Uploads & Workspace Settings
 
- Create and configure isolated institution workspaces (institution profiles, departments, regulatory mandates, setup mode).
- Upload `.pdf`, `.docx`, `.txt`, or `.xlsx` policy documents with automatic metadata inference (title, category, department, version, effective/review dates).
 
### 4. Faculty Triage Queue & Audit Trail
 
- Review user-escalated and auto-flagged queries alongside the AI draft answer and retrieved policy excerpts.
- Record verified official replies through the workflow: **Pending Faculty Review → Escalated to Admin → Verified & Replied**.
- Export institutional query and resolution audit logs as `.csv` or `.json`.
 
### 5. Interactive Folder Showcase (Overview)
 
- Scroll-driven tabletop and lens showcase (`ShutterRollFolderShowcase`) presenting institutional policy folders, statutory act cards, and quick-launch entry points into the core workspaces.
 
---
 
## 👥 Role-Based Personas
 
Switch roles from the left workspace rail to test permissions and workflows.
 
| Role | Default Persona | Capabilities |
| --- | --- | --- |
| **Student** | Aarav Sharma | Policy search, exact citations, voice/Excel Q&A, escalate to faculty |
| **Faculty** | Dr. Sunita Rao | Policy search, triage & verify faculty clarification queue |
| **Department Head** | Prof. Rohan Verma | Department triage, compliance task tracking |
| **Administrator** | Meera Nair | Document upload & auto-indexing, metadata editing, draft approval & publishing |
| **Management** | Dr. Vikram Patel | Full governance oversight, draft approval, compliance & audit exports |
 
---
 
## 🛠️ Tech Stack
 
| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, GSAP, Motion |
| **Backend** | Node.js, Express 4 (`server.ts` serves API routes plus Vite middleware in development / `dist` in production) |
| **AI & Multimodal** | Google GenAI SDK (`@google/genai`) |
| **Document Parsing & Export** | `pdfjs-dist` (PDF), `mammoth` (DOCX), `xlsx` (Excel), `docx` (DOCX export), `jspdf` (PDF export), `multer` (file uploads) |
| **Persistence** | Local JSON store (`data/policysphere.json`), seeded on startup with multi-tenant institutional data (*ITM School of Future Tech* and *Apex New University*) |
 
---
 
## 📂 Project Structure
 
```text
.
├── server.ts                          # Express server, API routes, Vite/static serving
├── server/
│   ├── compliance.ts                  # Readiness scoring, coverage & conflict detection
│   ├── dossier.ts                     # 4-part Clause Dossier synthesis & normalization
│   ├── export.ts                      # PDF, DOCX, and CSV audit/report generators
│   ├── gemini.ts                      # Gemini Q&A, drafting, compliance, Excel & voice AI
│   ├── parser.ts                      # PDF, DOCX, TXT, XLSX extraction & chunking
│   ├── retrieval.ts                   # Multi-tenant chunk retrieval & quote verification
│   ├── store.ts                       # JSON database & multi-tenant seed data
│   └── policy_engine.test.ts          # Unit tests: parsing, isolation & compliance
├── src/
│   ├── App.tsx                        # Workspace shell, tenant & role switcher, routing
│   ├── api/
│   │   └── client.ts                  # Typed frontend API client
│   ├── components/
│   │   ├── AskWorkspaceView.tsx       # Policy Q&A, voice prompt, Excel audit, Clause Dossier
│   │   ├── DocumentViewerView.tsx     # Page/line-numbered Policy Reader
│   │   ├── GovernanceStudioView.tsx   # Tabbed Governance Studio container
│   │   ├── PolicyGeneratorView.tsx    # Guided & One-Click AI Policy Generator + workflow
│   │   ├── ManagementComplianceView.tsx # Readiness, statutory audit, tasks & verification suite
│   │   ├── AdminSettingsView.tsx      # Workspace switcher, setup & document ingestion
│   │   ├── QueueAuditWorkspaceView.tsx # Faculty Triage Queue & audit log exports
│   │   └── ui/                        # Interactive shutter-roll, voice mound & folder cards
│   ├── lib/
│   │   ├── dossierCards.ts            # Dossier card formatting helpers
│   │   ├── lineNumbers.ts             # Paragraph line-range computation
│   │   └── statutoryCompliance.ts     # Statutory act definitions & evaluation logic
│   └── types/
│       └── policy.ts                  # Shared TypeScript domain interfaces
├── data/
│   └── policysphere.json              # Persisted workspace database (auto-seeded)
├── .env.example                       # Environment variable template
├── package.json
└── vite.config.ts
```
 
---
 
## 🚀 Getting Started
 
### Prerequisites
 
- **Node.js 20+** (with npm)
- A **Gemini API key** – optional for basic deterministic extractive testing; **required** for live Gemini Q&A, policy drafting, voice transcription, and AI compliance recommendations.
 
### 1. Clone & Install Dependencies
 
```bash
git clone <your-repo-url>
cd <your-repo-folder>
npm install
```
 
### 2. Configure Environment Variables
 
Copy `.env.example` to `.env` and add your Gemini API key:
 
```bash
cp .env.example .env
```
 
```env
GEMINI_API_KEY="your_gemini_api_key_here"
PORT=3000
```
 
> ⚠️ Never commit your `.env` file. Make sure it is listed in `.gitignore`.
 
### 3. Run in Development
 
```bash
npm run dev
```
 
The full-stack Express + Vite application starts on **http://localhost:3000**.
 
> 💡 **Tip:** Append `?autostart=1` to the URL to open directly into the Ask workspace instead of the Overview showcase.
 
### 4. Build & Run for Production
 
```bash
npm run build
npm start
```
 
### 5. Type-Check & Tests
 
```bash
# TypeScript check
npm run lint
 
# Policy engine unit tests (parsing, tenant isolation, guardrails, compliance)
npx tsx --test server/policy_engine.test.ts
```
 
---
 
## 🔌 API Endpoints Overview
 
| Area | Endpoints |
| --- | --- |
| **Health** | `GET /api/health` |
| **Institutions** | `GET /api/institutions`, `POST /api/institutions`, `PATCH /api/institutions/:institutionId` |
| **Documents** | `GET /api/documents`, `POST /api/documents/upload`, `PATCH /api/documents/:documentId/metadata`, `PATCH /api/documents/:documentId/status`, `DELETE /api/documents/:documentId` |
| **Search, Excel & Voice** | `POST /api/search/ask`, `POST /api/search/analyze-excel`, `POST /api/voice/transcribe` |
| **Queries & Audit** | `GET /api/queries`, `POST /api/queries/:queryId/feedback`, `GET /api/audit/export` |
| **Faculty Queue** | `GET /api/tickets`, `POST /api/tickets/escalate`, `PATCH /api/tickets/:ticketId` |
| **Policy Generator** | `GET /api/drafts`, `POST /api/generator/analyze`, `POST /api/generator/draft`, `POST /api/generator/one-click`, `PATCH /api/drafts/:draftId`, `POST /api/drafts/:draftId/workflow`, `GET /api/drafts/:draftId/export` |
| **Compliance & Verification** | `GET /api/compliance/overview`, `POST /api/compliance/analyze`, `POST /api/compliance/tasks`, `PATCH /api/compliance/tasks/:taskId`, `GET /api/compliance/export`, `POST /api/governance/verify-scenarios`, `GET /api/governance/submission-report` |
 
---
 
<div align="center">
 
**PolicySphere** – grounded answers, governed policies, audit-ready compliance.
 
</div>
 

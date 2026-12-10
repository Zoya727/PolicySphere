import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  FileText,
  FolderOpen,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { GovernanceTab, Institution, PolicyDocument, PolicyDraft, ViewId } from '../../types/policy';

export interface ShutterRollFolderShowcaseProps {
  institution: Institution;
  documents: PolicyDocument[];
  drafts: PolicyDraft[];
  preloader?: boolean;
  onNavigateView: (view: ViewId, govTab?: GovernanceTab) => void;
  onOpenDocument: (docId: string) => void;
  onAskQuestion: (question: string) => void;
}

/* 5x6 bitmap font for digits 0-9 used in the dot-matrix shutter counter */
const DIGIT_5X6: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000'],
  '8': ['01110', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '01110'],
};

interface TabletopFolderSpec {
  id: string;
  code: string;
  title: string;
  category: string;
  meta: string;
  excerpt: string;
  tint: string;
  x: number; // % from left
  y: number; // % from top
  rot: number; // degrees
  depth: number; // pointer parallax multiplier
  isTarget?: boolean;
  docId?: string;
}

interface PolicyLens {
  id: string;
  leftWord: string;
  rightWord: string;
  kicker: string;
  title: string;
  sectionCode: string;
  quote: string;
  detail: string;
  tint: string;
  badgeText: string;
  ctaLabel: string;
  targetView: ViewId;
  govTab?: GovernanceTab;
}

const POLICY_LENSES: PolicyLens[] = [
  {
    id: 'citations',
    leftWord: 'EXACT',
    rightWord: 'CITATIONS',
    kicker: '01 · Verbatim Grounded Search',
    title: 'Academic Attendance & Leave Policy',
    sectionCode: 'Section 1.1 · Page 1 · Lines 14–19',
    quote:
      'All full-time undergraduate and postgraduate students must maintain a minimum of 75% aggregate attendance. Documented hospitalization permits medical condonation down to 65% upon Dean review.',
    detail: 'Zero hallucination · Strict abstention when no official rule exists',
    tint: '#F2AE1C',
    badgeText: 'Verified Source',
    ctaLabel: 'Open Ask Workspace',
    targetView: 'ask',
  },
  {
    id: 'audit',
    leftWord: 'STATUTORY',
    rightWord: 'AUDIT',
    kicker: '02 · Regulatory & Conflict Engine',
    title: 'DPDP Act 2023 & UGC Mandate Matrix',
    sectionCode: '9 Statutory Frameworks · Live Scan',
    quote:
      'Cross-checks published policy folders against DPDP Act 2023, RTI Act, UGC Regulations, AICTE Norms, POSH, and Anti-Ragging mandates to surface missing clauses and version drift.',
    detail: 'Auto-completes readiness checklists when verified policies are indexed',
    tint: '#C83A2E',
    badgeText: 'Gap & Drift Scan',
    ctaLabel: 'Open Compliance Studio',
    targetView: 'governance',
    govTab: 'compliance',
  },
  {
    id: 'drafts',
    leftWord: 'DRAFT',
    rightWord: 'STUDIO',
    kicker: '03 · Human-in-the-Loop Drafting',
    title: 'Structured Clause & Checklist Generator',
    sectionCode: 'v1.0 Draft · Category Templates',
    quote:
      'Generate structured institutional policies by category or voice dictation. Every clause renders inside an inspectable frosted folder with regulatory notes and mandatory Dean sign-off.',
    detail: 'Requires human approval before publishing into the official register',
    tint: '#F5F2E9',
    badgeText: 'Human Sign-Off',
    ctaLabel: 'Open Policy Generator',
    targetView: 'governance',
    govTab: 'generator',
  },
  {
    id: 'triage',
    leftWord: 'FACULTY',
    rightWord: 'TRIAGE',
    kicker: '04 · Escalation & Verified Replies',
    title: 'Faculty & Department Head Queue',
    sectionCode: 'Audit Trail · Verified Responses',
    quote:
      'Ambiguous or uncovered student questions automatically route into the Faculty Triage Queue with retrieved source chunks so faculty can issue binding, auditable clarifications.',
    detail: 'Full accountability across Student, Faculty, Admin, and Management',
    tint: '#F2AE1C',
    badgeText: 'Verified Reply',
    ctaLabel: 'Open Triage Queue',
    targetView: 'triage',
  },
];

const QUICK_ASK_TOPICS = [
  'Minimum attendance required for semester exams?',
  'Medical leave condonation rules below 75%?',
  'Late capstone project submission penalty?',
];

const DESK_POSITIONS: Array<{ x: number; y: number; rot: number; depth: number; tint: string }> = [
  { x: 9, y: 15, rot: -11, depth: 0.7, tint: '#F2AE1C' },
  { x: 26, y: 12, rot: 7, depth: 1.05, tint: '#F5F2E9' },
  { x: 74, y: 13, rot: -6, depth: 0.9, tint: '#C83A2E' },
  { x: 89, y: 20, rot: 12, depth: 1.2, tint: '#F2AE1C' },
  { x: 50, y: 47, rot: -2.5, depth: 0.45, tint: '#F2AE1C' }, // Center dive target
  { x: 11, y: 66, rot: 9, depth: 1.15, tint: '#C83A2E' },
  { x: 88, y: 63, rot: -9, depth: 1.0, tint: '#F5F2E9' },
  { x: 24, y: 80, rot: -7, depth: 0.8, tint: '#F2AE1C' },
  { x: 76, y: 79, rot: 8, depth: 1.1, tint: '#C83A2E' },
];

const FALLBACK_FOLDER_ITEMS: Array<{
  code: string;
  title: string;
  category: string;
  meta: string;
  excerpt: string;
}> = [
  {
    code: 'POL-01',
    title: 'Admissions & Seat Matrix',
    category: 'Admissions',
    meta: 'v2.1 · 6 pages',
    excerpt: 'Merit-based intake, reservation norms, and UGC fee refund timelines.',
  },
  {
    code: 'POL-02',
    title: 'Examination Regulations',
    category: 'Examinations',
    meta: 'v3.0 · 9 pages',
    excerpt: 'SGPA grading, blind evaluation, and re-evaluation appeal windows.',
  },
  {
    code: 'POL-03',
    title: 'DPDP Data Privacy Charter',
    category: 'Data Privacy',
    meta: 'v1.4 · 5 pages',
    excerpt: 'Student consent notices, under-18 verification, and 72h breach SOP.',
  },
  {
    code: 'POL-04',
    title: 'Anti-Ragging & Hostel SOP',
    category: 'Anti-Ragging',
    meta: 'v2.0 · 7 pages',
    excerpt: 'Zero-tolerance undertakings, 24x7 squad patrols, and inquiry rules.',
  },
  {
    code: 'POL-05',
    title: 'Attendance & Medical Leave',
    category: 'Attendance',
    meta: 'v2.4 · 4 pages',
    excerpt: '75% mandatory aggregate attendance with documented 10% condonation.',
  },
  {
    code: 'POL-06',
    title: 'Academic Integrity & AI Code',
    category: 'Academic Integrity',
    meta: 'v1.8 · 5 pages',
    excerpt: 'Permitted AI tool disclosure, similarity thresholds, and honor panels.',
  },
  {
    code: 'POL-07',
    title: 'Project Submissions Rubric',
    category: 'Project Submissions',
    meta: 'v1.5 · 4 pages',
    excerpt: 'Capstone milestone gates, late penalties, and student IP rules.',
  },
  {
    code: 'POL-08',
    title: 'Student Grievance Charter',
    category: 'Grievance Redressal',
    meta: 'v2.2 · 6 pages',
    excerpt: 'UGC SGRC 15-day resolution SLA and Ombudsperson appeal flow.',
  },
  {
    code: 'POL-09',
    title: 'Campus Cyber & CERT-In SOP',
    category: 'Cybersecurity',
    meta: 'v1.3 · 5 pages',
    excerpt: '6-hour incident reporting, MFA enforcement, and endpoint isolation.',
  },
];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/* Renders a tactile CSS/SVG Policy Folder (replaces photo prints from the reference template) */
function MiniPolicyFolder({
  folder,
  compact = false,
  onClick,
}: {
  folder: TabletopFolderSpec;
  compact?: boolean;
  onClick?: () => void;
}) {
  const isCrimson = folder.tint === '#C83A2E';
  const isCream = folder.tint === '#F5F2E9';
  const tabBg = isCrimson
    ? 'bg-[#C83A2E] text-[#F5F2E9]'
    : isCream
      ? 'bg-[#F5F2E9] text-[#14170D]'
      : 'bg-[#F2AE1C] text-[#14170D]';
  const borderCol = isCrimson
    ? 'border-[#C83A2E]/65'
    : isCream
      ? 'border-[#F5F2E9]/55'
      : 'border-[#F2AE1C]/65';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative block text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F2AE1C] cursor-pointer ${
        compact ? 'w-[144px] h-[182px]' : 'w-[172px] sm:w-[196px] h-[220px] sm:h-[246px]'
      }`}
      aria-label={`Open policy folder: ${folder.title}`}
    >
      {/* Top die-cut folder tab */}
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-t-md font-mono text-[9.5px] font-bold uppercase tracking-wider border border-b-0 border-[#14170D] ${tabBg}`}
      >
        {folder.code}
      </span>

      {/* Folder Body */}
      <div
        className={`relative h-[calc(100%-22px)] w-full rounded-b-lg rounded-tr-lg border ${borderCol} bg-[#14170D]/95 p-3.5 pl-5 shadow-[0_20px_45px_-16px_rgba(0,0,0,0.92)] backdrop-blur-md transition-transform duration-200 group-hover:-translate-y-1`}
      >
        {/* Brushed Metallic Spine */}
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-2.5 rounded-bl-lg"
          style={{
            background: isCrimson
              ? 'linear-gradient(180deg, #FDB4A6, #C83A2E 45%, #7A231B)'
              : isCream
                ? 'linear-gradient(180deg, #F5F2E9, #D2CCB8 50%, #7C776D)'
                : 'linear-gradient(180deg, #FEF3C7, #F2AE1C 45%, #B47B09)',
          }}
        />

        {/* Peeking Ruled Cream Sheet at top-right */}
        <span
          aria-hidden="true"
          className="absolute -top-2 right-3 left-6 h-3 rounded-t-sm border border-[#14170D]/40 bg-[#F5F2E9] transition-transform duration-200 group-hover:-translate-y-1"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, transparent 0 4px, rgba(20,23,13,0.12) 4px 5px)',
          }}
        />

        {/* Wire Paperclip Accent */}
        <svg
          viewBox="0 0 18 46"
          width={10}
          height={26}
          aria-hidden="true"
          className="absolute -top-2.5 right-4 drop-shadow"
        >
          <path
            d="M6 12v24a3 3 0 0 0 6 0V7a5 5 0 0 0-10 0v31a6.5 6.5 0 0 0 13 0V14"
            fill="none"
            stroke="#F5F2E9"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>

        {/* Cream Inner Dossier Preview Strip */}
        <div className="flex h-full flex-col justify-between">
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#D2CCB8] truncate">
              {folder.category}
            </div>
            <h3 className="font-display text-[19px] sm:text-[21px] leading-[1.08] uppercase tracking-wide text-[#F5F2E9] line-clamp-2">
              {folder.title}
            </h3>
            <div
              className="mt-2 rounded border border-[#14170D] bg-[#F5F2E9] p-2 text-[10.5px] leading-snug text-[#14170D] line-clamp-3"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(180deg, transparent 0 13px, rgba(20,23,13,0.06) 13px 14px)',
              }}
            >
              {folder.excerpt}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 border-t border-white/15 pt-2 text-[10.5px] font-mono text-[#D2CCB8]">
            <span className="truncate tabular-nums">{folder.meta}</span>
            <span className="inline-flex items-center gap-0.5 font-semibold text-[#F2AE1C] group-hover:text-[#F5F2E9] shrink-0">
              <span>Open</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

export function ShutterRollFolderShowcase({
  institution,
  documents,
  drafts,
  preloader = true,
  onNavigateView,
  onOpenDocument,
  onAskQuestion,
}: ShutterRollFolderShowcaseProps) {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [introPhase, setIntroPhase] = useState<'counting' | 'splitting' | 'done'>(() =>
    preloader ? 'counting' : 'done'
  );
  const [counterVal, setCounterVal] = useState(1);
  const [droppedIn, setDroppedIn] = useState(!preloader);
  const [activeLensIdx, setActiveLensIdx] = useState(0);
  const [tiltedQuestion, setTiltedQuestion] = useState('');

  const trackRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLDivElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const fullDossierRef = useRef<HTMLDivElement | null>(null);
  const readerWrapRef = useRef<HTMLDivElement | null>(null);
  const backdropGlowRef = useRef<HTMLDivElement | null>(null);
  const leftWordRef = useRef<HTMLDivElement | null>(null);
  const rightWordRef = useRef<HTMLDivElement | null>(null);
  const nightRiseRef = useRef<HTMLDivElement | null>(null);
  const ejectedFolderRef = useRef<HTMLDivElement | null>(null);
  const folderItemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const propSealRef = useRef<HTMLDivElement | null>(null);
  const propClipRef = useRef<HTMLDivElement | null>(null);
  const clusterHeadlineRef = useRef<HTMLHeadingElement | null>(null);

  const pointerRef = useRef({ mx: 0, my: 0, tx: 0, ty: 0 });
  const scrollScreensRef = useRef(0);

  // Build 9 tabletop policy folders from active institution's real documents + curated fallback fill
  const tabletopFolders = useMemo<TabletopFolderSpec[]>(() => {
    const items: TabletopFolderSpec[] = [];
    for (let i = 0; i < 9; i++) {
      const pos = DESK_POSITIONS[i];
      const doc = documents[i];
      if (doc) {
        const firstPara = doc.pages?.[0]?.paragraphs?.[0]?.text || '';
        items.push({
          id: doc.id,
          code: `DOC-${String(i + 1).padStart(2, '0')}`,
          title: doc.title,
          category: doc.category,
          meta: `${doc.version} · ${doc.pages.length}p`,
          excerpt:
            firstPara ||
            `${doc.department} · Effective ${doc.effectiveDate} · Review due ${doc.reviewDueDate}`,
          tint: pos.tint,
          x: pos.x,
          y: pos.y,
          rot: pos.rot,
          depth: pos.depth,
          isTarget: i === 4,
          docId: doc.id,
        });
      } else {
        const fb = FALLBACK_FOLDER_ITEMS[i];
        items.push({
          id: `fb_${i}`,
          code: fb.code,
          title: fb.title,
          category: fb.category,
          meta: fb.meta,
          excerpt: fb.excerpt,
          tint: pos.tint,
          x: pos.x,
          y: pos.y,
          rot: pos.rot,
          depth: pos.depth,
          isTarget: i === 4,
          docId: documents[0]?.id,
        });
      }
    }
    return items;
  }, [documents]);

  const targetFolder = tabletopFolders[4] || tabletopFolders[0];
  const clusterFolders = useMemo(() => {
    return [
      tabletopFolders[0],
      tabletopFolders[1],
      tabletopFolders[2],
      tabletopFolders[4],
    ].filter(Boolean);
  }, [tabletopFolders]);

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) {
        setIntroPhase('done');
        setDroppedIn(true);
        setCounterVal(36);
      }
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Dot-matrix counter 01 -> 36 + slit shutter split intro
  useEffect(() => {
    if (!preloader || reducedMotion || introPhase !== 'counting') return;
    const start = performance.now();
    const countDuration = 1050;
    let raf = 0;

    const tick = (now: number) => {
      const t = clamp01((now - start) / countDuration);
      const eased = 1 - Math.pow(1 - t, 2.4);
      const val = Math.max(1, Math.min(36, Math.round(1 + eased * 35)));
      setCounterVal(val);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setIntroPhase('splitting');
        setTimeout(() => {
          setDroppedIn(true);
        }, 120);
        setTimeout(() => {
          setIntroPhase('done');
        }, 580);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [introPhase, preloader, reducedMotion]);

  // Scroll + pointer parallax animation loop (compositor-only transforms/opacity/filter)
  useEffect(() => {
    let raf = 0;

    const updateFrame = () => {
      const track = trackRef.current;
      if (track) {
        const rect = track.getBoundingClientRect();
        const vh = window.innerHeight || 1;
        const maxScroll = Math.max(1, track.offsetHeight - vh);
        const scrolled = Math.max(0, Math.min(maxScroll, -rect.top));
        const totalScreens = 7.4;
        const s = (scrolled / maxScroll) * totalScreens;
        scrollScreensRef.current = s;

        // Smooth pointer drift interpolation
        const ptr = pointerRef.current;
        if (reducedMotion) {
          ptr.tx = 0;
          ptr.ty = 0;
        } else {
          ptr.tx += (ptr.mx - ptr.tx) * 0.12;
          ptr.ty += (ptr.my - ptr.ty) * 0.12;
        }

        // 1. Dive phase: s in [0.12 -> 1.80]
        const diveT = easeInOutCubic((s - 0.12) / 1.68);
        const rollAngle = Math.sin(diveT * Math.PI) * 10;
        const tableScale = lerp(1, 2.45, diveT);
        const tableOpacity = s < 1.88 ? 1 : clamp01(1 - (s - 1.88) / 0.2);

        if (tableRef.current) {
          tableRef.current.style.transform = reducedMotion
            ? `scale(${lerp(1, 1.4, diveT).toFixed(3)})`
            : `scale(${tableScale.toFixed(3)}) rotate(${rollAngle.toFixed(2)}deg)`;
          tableRef.current.style.opacity = tableOpacity.toFixed(3);
          tableRef.current.style.pointerEvents = s < 1.5 ? 'auto' : 'none';
        }

        // Non-target folders blur and drift with pointer
        folderItemRefs.current.forEach((el, idx) => {
          if (!el) return;
          const spec = tabletopFolders[idx];
          if (!spec) return;
          const dx = ptr.tx * 18 * spec.depth * (1 - diveT);
          const dy = ptr.ty * 14 * spec.depth * (1 - diveT);
          if (spec.isTarget) {
            const targetRot = lerp(spec.rot, 0, diveT);
            el.style.transform = `translate(-50%, -50%) translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${targetRot.toFixed(2)}deg)`;
            el.style.filter = 'none';
            el.style.opacity = '1';
          } else {
            const blurPx = diveT * 10;
            const fadeOut = clamp01(1 - diveT * 1.15);
            el.style.transform = `translate(-50%, -50%) translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${spec.rot}deg)`;
            el.style.filter = reducedMotion ? 'none' : `blur(${blurPx.toFixed(1)}px)`;
            el.style.opacity = fadeOut.toFixed(3);
          }
        });

        // Props drift & fade during dive
        const propFade = clamp01(1 - diveT * 1.35);
        if (propSealRef.current) {
          propSealRef.current.style.transform = `translate3d(${(ptr.tx * 22).toFixed(1)}px, ${(ptr.ty * 16).toFixed(1)}px, 0) rotate(-14deg)`;
          propSealRef.current.style.opacity = propFade.toFixed(3);
        }
        if (propClipRef.current) {
          propClipRef.current.style.transform = `translate3d(${(ptr.tx * -18).toFixed(1)}px, ${(ptr.ty * 14).toFixed(1)}px, 0) rotate(16deg)`;
          propClipRef.current.style.opacity = propFade.toFixed(3);
        }

        // Hero copy slides down-left and blurs during dive
        if (heroCopyRef.current) {
          const heroOut = clamp01((s - 0.1) / 0.85);
          heroCopyRef.current.style.transform = `translate3d(${(-heroOut * 52).toFixed(1)}px, ${(heroOut * 36).toFixed(1)}px, 0)`;
          heroCopyRef.current.style.opacity = (1 - heroOut).toFixed(3);
          heroCopyRef.current.style.filter = reducedMotion ? 'none' : `blur(${(heroOut * 8).toFixed(1)}px)`;
          heroCopyRef.current.style.pointerEvents = heroOut > 0.45 ? 'none' : 'auto';
        }

        // 2. Optical Flash around s = 1.82
        if (flashRef.current) {
          const flashDist = Math.abs(s - 1.84);
          const flashOp = flashDist < 0.24 ? (1 - flashDist / 0.24) * 0.65 : 0;
          flashRef.current.style.opacity = reducedMotion ? '0' : flashOp.toFixed(3);
        }

        // 3. Full-bleed Dossier Stage (s: 1.80 -> 2.30) & Fold into Reader Frame (2.30 -> 3.05)
        const foldT = easeInOutCubic((s - 2.3) / 0.75);
        if (fullDossierRef.current) {
          const showFull = s >= 1.75 && s < 2.65;
          const fullIn = easeOutCubic((s - 1.75) / 0.28);
          const fullOut = 1 - easeInOutCubic((s - 2.25) / 0.35);
          const fullScale = lerp(1.06, 0.92, foldT);
          fullDossierRef.current.style.opacity = showFull ? Math.min(fullIn, fullOut).toFixed(3) : '0';
          fullDossierRef.current.style.transform = `scale(${fullScale.toFixed(3)})`;
          fullDossierRef.current.style.pointerEvents = showFull && fullOut > 0.3 ? 'auto' : 'none';
        }

        // 4. Reader Frame Stage (s: 2.35 -> 7.4)
        const readerIn = easeOutCubic((s - 2.35) / 0.55);
        const ejectT = easeInOutCubic((s - 6.45) / 0.95);
        if (readerWrapRef.current) {
          const readerScale = lerp(1.22, 1, readerIn) * lerp(1, 0.92, ejectT);
          const readerY = lerp(24, 0, readerIn) - ejectT * 36;
          readerWrapRef.current.style.opacity = s >= 2.35 ? (readerIn * (1 - ejectT * 0.65)).toFixed(3) : '0';
          readerWrapRef.current.style.transform = `translate3d(0, ${readerY.toFixed(1)}px, 0) scale(${readerScale.toFixed(3)})`;
          readerWrapRef.current.style.pointerEvents = s >= 2.55 && ejectT < 0.7 ? 'auto' : 'none';
        }

        // Active lens index across s in [3.0 -> 6.4]
        const lensRaw = (s - 3.0) / 0.85;
        const nextLens = Math.max(0, Math.min(3, Math.floor(lensRaw + 0.35)));
        setActiveLensIdx((prev) => (prev === nextLens ? prev : nextLens));

        // Lens left & right words fly in from edges
        const inLenses = s >= 2.85 && s < 6.55;
        const lensLocal = clamp01(lensRaw - Math.floor(Math.max(0, lensRaw)));
        const edgeSlide =
          lensLocal < 0.18
            ? (1 - lensLocal / 0.18) * 32
            : lensLocal > 0.85
              ? ((lensLocal - 0.85) / 0.15) * -32
              : 0;
        const wordOpacity = inLenses
          ? Math.min(easeOutCubic((s - 2.85) / 0.3), 1 - easeInOutCubic((s - 6.2) / 0.35))
          : 0;

        if (leftWordRef.current) {
          leftWordRef.current.style.opacity = wordOpacity.toFixed(3);
          leftWordRef.current.style.transform = `translate3d(${(-edgeSlide).toFixed(1)}px, 0, 0)`;
        }
        if (rightWordRef.current) {
          rightWordRef.current.style.opacity = wordOpacity.toFixed(3);
          rightWordRef.current.style.transform = `translate3d(${edgeSlide.toFixed(1)}px, 0, 0)`;
        }

        // Backdrop radial glow crossfade
        if (backdropGlowRef.current) {
          backdropGlowRef.current.style.opacity = inLenses ? '0.85' : '0.4';
        }

        // 5. Eject & Torn Dark Sheet Rise (s: 6.45 -> 7.4)
        if (nightRiseRef.current) {
          nightRiseRef.current.style.transform = `translate3d(0, ${((1 - ejectT) * 105).toFixed(1)}%, 0)`;
          nightRiseRef.current.style.opacity = ejectT > 0.02 ? '1' : '0';
        }
        if (ejectedFolderRef.current) {
          const ex = lerp(0, 140, ejectT);
          const ey = lerp(40, -18, ejectT);
          const erot = lerp(0, 7, ejectT);
          ejectedFolderRef.current.style.opacity = ejectT > 0.08 ? clamp01(ejectT * 1.4).toFixed(3) : '0';
          ejectedFolderRef.current.style.transform = `translate3d(${ex.toFixed(1)}px, ${ey.toFixed(1)}px, 0) rotate(${erot.toFixed(2)}deg)`;
        }
      }

      // Scrubbed-from-blur headline in Shared Register band below reel
      if (clusterHeadlineRef.current) {
        const r = clusterHeadlineRef.current.getBoundingClientRect();
        const vh = window.innerHeight || 1;
        const visT = clamp01(1 - (r.top - vh * 0.45) / (vh * 0.55));
        const blur = reducedMotion ? 0 : (1 - visT) * 14;
        clusterHeadlineRef.current.style.filter = `blur(${blur.toFixed(1)}px)`;
        clusterHeadlineRef.current.style.opacity = (0.25 + visT * 0.75).toFixed(3);
      }

      raf = requestAnimationFrame(updateFrame);
    };

    raf = requestAnimationFrame(updateFrame);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion, tabletopFolders]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'mouse' || reducedMotion) return;
      const r = e.currentTarget.getBoundingClientRect();
      pointerRef.current.mx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      pointerRef.current.my = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    },
    [reducedMotion]
  );

  const handlePointerLeave = useCallback(() => {
    pointerRef.current.mx = 0;
    pointerRef.current.my = 0;
  }, []);

  const jumpToLens = useCallback(
    (nextIndex: number) => {
      const clamped = (nextIndex + POLICY_LENSES.length) % POLICY_LENSES.length;
      setActiveLensIdx(clamped);
      const track = trackRef.current;
      if (!track) return;
      const vh = window.innerHeight || 1;
      const maxScroll = Math.max(1, track.offsetHeight - vh);
      const targetScreens = 3.0 + clamped * 0.85 + 0.35;
      const targetTop = track.offsetTop + (targetScreens / 7.4) * maxScroll;
      window.scrollTo({
        top: targetTop,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    [reducedMotion]
  );

  const activeLens = POLICY_LENSES[activeLensIdx] || POLICY_LENSES[0];
  const formattedCount = String(counterVal).padStart(2, '0');
  const codeChars = (institution.shortCode || 'POL').slice(0, 6).toUpperCase().split('');

  function handleTiltedSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = tiltedQuestion.trim() || QUICK_ASK_TOPICS[0];
    onAskQuestion(q);
  }

  return (
    <div className="min-h-screen bg-[#828B54] text-[#14170D] overflow-x-clip">
      {/* Intro Slit-Shutter & 5x6 Dot Matrix Counter */}
      {introPhase !== 'done' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center pointer-events-auto"
          aria-live="polite"
          aria-label="Opening PolicySphere folder archive"
        >
          {/* Top & Bottom Slit Shutter Halves */}
          <div
            className={`absolute inset-x-0 top-0 h-1/2 bg-[#828B54] border-b-2 border-[#14170D] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              introPhase === 'splitting' ? '-translate-y-full' : 'translate-y-0'
            }`}
          />
          <div
            className={`absolute inset-x-0 bottom-0 h-1/2 bg-[#828B54] border-t-2 border-[#14170D] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              introPhase === 'splitting' ? 'translate-y-full' : 'translate-y-0'
            }`}
          />

          {/* 5x6 Dot Matrix Counter */}
          <div
            className={`relative z-10 flex flex-col items-center gap-5 rounded-2xl border-2 border-[#14170D] bg-[#14170D] px-8 py-6 shadow-offset-amber transition-all duration-300 ${
              introPhase === 'splitting' ? 'opacity-0 scale-95 blur-sm' : 'opacity-100 scale-100'
            }`}
          >
            <div className="flex items-center gap-4">
              {formattedCount.split('').map((digit, dIdx) => {
                const bitmap = DIGIT_5X6[digit] || DIGIT_5X6['0'];
                return (
                  <div
                    key={dIdx}
                    className="grid grid-cols-5 gap-1.5"
                    aria-hidden="true"
                  >
                    {bitmap.flatMap((row, rIdx) =>
                      row.split('').map((cell, cIdx) => {
                        const on = cell === '1';
                        return (
                          <span
                            key={`${rIdx}_${cIdx}`}
                            className={`h-2.5 w-2.5 rounded-full transition-colors duration-150 ${
                              on
                                ? 'bg-[#F2AE1C] shadow-[0_0_8px_rgba(242,174,28,0.55)]'
                                : 'bg-[#828B54]/35'
                            }`}
                          />
                        );
                      })
                    )}
                  </div>
                );
              })}
            </div>
            <div className="font-mono text-[12px] tracking-[0.22em] uppercase text-[#D2CCB8] tabular-nums">
              Loading Register · {formattedCount} / 36
            </div>
            <button
              type="button"
              onClick={() => {
                setIntroPhase('done');
                setDroppedIn(true);
              }}
              className="rounded-md border border-[#6E7748] bg-[#242A19] px-3.5 py-1.5 font-mono text-[11.5px] uppercase tracking-wider text-[#F5F2E9] hover:border-[#F2AE1C] cursor-pointer"
            >
              Skip Intro
            </button>
          </div>
        </div>
      )}

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 border-b border-[#383F25] bg-[#14170D]/92 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-5 sm:px-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })}
            className="font-display text-2xl tracking-wider uppercase text-[#F5F2E9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            PolicySphere
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 text-[14px] font-medium text-[#D2CCB8]"
          >
            <button
              type="button"
              onClick={() =>
                window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
              }
              className="text-[#F5F2E9] underline decoration-[#F2AE1C] underline-offset-8 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('ask')}
              className="hover:text-[#F5F2E9] hover:underline decoration-[#F2AE1C] underline-offset-8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ask
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('viewer')}
              className="hover:text-[#F5F2E9] hover:underline decoration-[#F2AE1C] underline-offset-8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Policy Reader
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('governance')}
              className="hover:text-[#F5F2E9] hover:underline decoration-[#F2AE1C] underline-offset-8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Governance
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('triage')}
              className="hover:text-[#F5F2E9] hover:underline decoration-[#F2AE1C] underline-offset-8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Triage
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigateView('ask')}
              className="rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-4 py-2 text-[13.5px] font-bold text-[#14170D] hover:bg-[#F8C446] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Enter Workspace
            </button>
          </div>
        </div>
      </header>

      {/* Scroll-Driven Pinned Reel (Tabletop Dive -> Reader Fold -> 4 Lenses -> Torn Sheet Eject) */}
      <div
        ref={trackRef}
        className="relative h-[740svh]"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <div className="sticky top-16 h-[calc(100svh-4rem)] w-full overflow-hidden bg-[#828B54] bg-olive-table">
          {/* Crossfading Lens Ambient Glow */}
          <div
            ref={backdropGlowRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-colors duration-500"
            style={{
              background: `radial-gradient(54% 48% at 50% 48%, color-mix(in srgb, ${activeLens.tint} 19%, transparent), transparent 72%)`,
            }}
          />

          {/* LAYER 1: Scattered Policy Folders Tabletop */}
          <div
            ref={tableRef}
            className="absolute inset-0 origin-center will-change-transform"
          >
            {/* Architectural Desk Props (Institutional Seal Press & Binder Clip Tray) */}
            <div
              ref={propSealRef}
              aria-hidden="true"
              className={`hidden sm:flex absolute left-[6%] top-[38%] z-10 h-28 w-28 flex-col items-center justify-center rounded-full border-2 border-[#C83A2E]/70 bg-[#14170D]/95 shadow-[0_24px_45px_-12px_rgba(0,0,0,0.9)] transition-all duration-700 ${
                droppedIn ? 'translate-y-0 scale-100' : '-translate-y-12 scale-90 opacity-0'
              }`}
            >
              <div className="flex h-20 w-20 flex-col items-center justify-center rounded-full border border-dashed border-[#F5F2E9]/45 text-center">
                <ShieldCheck className="h-5 w-5 text-[#C83A2E]" />
                <span className="mt-1 font-mono text-[8.5px] font-bold uppercase tracking-widest text-[#F5F2E9]">
                  Verified
                </span>
                <span className="font-mono text-[8px] text-[#F2AE1C]">
                  {institution.shortCode}
                </span>
              </div>
            </div>

            <div
              ref={propClipRef}
              aria-hidden="true"
              className={`hidden sm:flex absolute right-[6%] top-[41%] z-10 flex-col gap-2.5 transition-all duration-700 ${
                droppedIn ? 'translate-y-0 scale-100' : '-translate-y-12 scale-90 opacity-0'
              }`}
            >
              <div className="h-14 w-10 rounded-md border border-[#F2AE1C]/60 bg-[#14170D] p-1.5 shadow-lg flex flex-col justify-between">
                <span className="h-2 w-full rounded-sm bg-[#F2AE1C]" />
                <span className="font-mono text-[8px] text-center text-[#F5F2E9] uppercase">
                  UGC
                </span>
              </div>
              <div className="h-14 w-10 rounded-md border border-[#C83A2E]/60 bg-[#14170D] p-1.5 shadow-lg flex flex-col justify-between">
                <span className="h-2 w-full rounded-sm bg-[#C83A2E]" />
                <span className="font-mono text-[8px] text-center text-[#F5F2E9] uppercase">
                  DPDP
                </span>
              </div>
            </div>

            {/* 9 Scattered Policy Folders */}
            {tabletopFolders.map((folder, idx) => {
              const hiddenOnMobile = idx === 0 || idx === 3 || idx === 6 || idx === 8;
              return (
                <div
                  key={folder.id}
                  ref={(el) => {
                    folderItemRefs.current[idx] = el;
                  }}
                  style={{
                    left: `${folder.x}%`,
                    top: `${folder.y}%`,
                    zIndex: folder.isTarget ? 18 : 10 + (idx % 4),
                    transitionDelay: droppedIn ? `${idx * 42}ms` : '0ms',
                  }}
                  className={`absolute will-change-transform transition-opacity duration-500 ${
                    folder.isTarget ? 'max-sm:!top-[32%]' : ''
                  } ${
                    hiddenOnMobile ? 'hidden md:block' : 'block'
                  } ${droppedIn ? 'opacity-100' : 'opacity-0 -translate-y-8'}`}
                >
                  <MiniPolicyFolder
                    folder={folder}
                    compact={idx !== 4}
                    onClick={() => {
                      if (folder.docId) {
                        onOpenDocument(folder.docId);
                      } else {
                        onNavigateView('viewer');
                      }
                    }}
                  />
                </div>
              );
            })}

            {/* Hero Copy & Primary CTA Anchored Bottom-Left */}
            <div
              ref={heroCopyRef}
              className="absolute bottom-6 left-5 right-5 sm:bottom-10 sm:left-10 sm:right-auto z-30 max-w-xl rounded-xl border-2 border-[#14170D] bg-[#F5F2E9] p-5 sm:p-6 text-[#14170D] shadow-offset-blue will-change-transform"
            >
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] font-bold uppercase tracking-wider text-[#464239]">
                <span>{institution.shortCode}</span>
                <span aria-hidden="true">·</span>
                <span>{documents.length} Official Policy Folders</span>
              </div>
              <h1
                className="mt-1.5 font-display text-4xl sm:text-5xl uppercase tracking-wide text-[#14170D]"
                style={{ textWrap: 'balance' }}
              >
                Every Campus Policy. Inside One Folder.
              </h1>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#2C2A25]">
                Scroll to inspect exact clause citations, run statutory compliance audits, or enter
                the live workspace directly.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateView('ask')}
                  className="inline-flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-4 py-2.5 text-[14px] font-bold text-[#14170D] hover:bg-[#F8C446] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                  <span>Ask Policy AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateView('governance', 'generator')}
                  className="inline-flex items-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#14170D] px-4 py-2.5 text-[14px] font-bold text-[#F5F2E9] hover:bg-[#2C331E] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
                  <span>Draft Policy</span>
                </button>
              </div>
            </div>
          </div>

          {/* Optical Shutter Flash */}
          <div
            ref={flashRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 bg-[#F5F2E9] opacity-0"
          />

          {/* LAYER 2: Full-Bleed Opened Target Folder Dossier (between Dive and Fold) */}
          <div
            ref={fullDossierRef}
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-5 sm:p-10 opacity-0 will-change-transform"
          >
            <div className="w-full max-w-4xl rounded-xl border-2 border-[#F2AE1C]/70 bg-[#14170D]/96 p-6 sm:p-10 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.95)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#383F25] pb-4">
                <div className="font-mono text-[12px] font-semibold uppercase tracking-widest text-[#F2AE1C]">
                  {targetFolder?.code} · {targetFolder?.category}
                </div>
                <div className="font-mono text-[12px] text-[#D2CCB8] tabular-nums">
                  {targetFolder?.meta}
                </div>
              </div>
              <h2 className="mt-5 font-display text-3xl sm:text-5xl uppercase tracking-wide text-[#F5F2E9]">
                {targetFolder?.title}
              </h2>
              <div className="mt-5 rounded-lg border-2 border-[#14170D] bg-[#F5F2E9] p-5 sm:p-6 text-[#14170D] shadow-offset-blue">
                <p className="font-mono text-[11.5px] font-bold uppercase tracking-wider text-[#C83A2E]">
                  Verified Verbatim Excerpt
                </p>
                <p className="mt-2 text-[16px] sm:text-[18px] leading-relaxed font-medium text-[#14170D]">
                  {targetFolder?.excerpt}
                </p>
              </div>
            </div>
          </div>

          {/* LAYER 3: Folded PolicySphere Reader Device + 4 Governance Lenses */}
          <div
            ref={readerWrapRef}
            className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-4 opacity-0 will-change-transform"
          >
            <div className="relative flex w-full max-w-6xl items-center justify-center gap-6 lg:gap-10">
              {/* Left Split Typography */}
              <div
                ref={leftWordRef}
                className="hidden lg:flex flex-1 justify-end pr-2 text-right will-change-transform"
              >
                <span className="font-display text-5xl xl:text-6xl uppercase tracking-wider text-[#14170D]">
                  {activeLens.leftWord}
                </span>
              </div>

              {/* Center Reader Device Frame Holding the Active Policy Folder */}
              <div className="viewfinder-stage w-full max-w-[360px] sm:max-w-[390px] rounded-[26px] border-2 border-[#383F25] bg-[#14170D] p-3.5 shadow-[0_36px_90px_-18px_rgba(0,0,0,0.95)]">
                {/* Device Top Speaker / Status Bar */}
                <div className="flex items-center justify-between px-2 pb-2.5 font-mono text-[11px] text-[#D2CCB8]">
                  <span className="text-[#F2AE1C] font-semibold">
                    {institution.shortCode} · READER
                  </span>
                  <span className="tabular-nums">0{activeLensIdx + 1} / 04</span>
                </div>

                {/* Inner Folder Sheet Inside Reader Screen */}
                <div
                  className="relative rounded-2xl border-2 border-[#14170D] bg-[#F5F2E9] p-4 sm:p-5 text-[#14170D] transition-colors duration-300"
                  style={{
                    boxShadow: `inset 0 4px 0 ${activeLens.tint}`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#464239]">
                      {activeLens.kicker}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        activeLens.tint === '#C83A2E'
                          ? 'bg-[#C83A2E] text-[#F5F2E9]'
                          : 'bg-[#14170D] text-[#F2AE1C]'
                      }`}
                    >
                      {activeLens.badgeText}
                    </span>
                  </div>

                  {/* Mobile / Tablet Lens Words Inside Header */}
                  <div className="mt-2 flex items-center gap-2 lg:hidden font-display text-2xl uppercase tracking-wide text-[#14170D]">
                    <span>{activeLens.leftWord}</span>
                    <span className="text-[#C83A2E]">{activeLens.rightWord}</span>
                  </div>

                  <h3 className="mt-2 font-display text-2xl leading-tight uppercase tracking-wide text-[#14170D]">
                    {activeLens.title}
                  </h3>

                  <p className="mt-1 font-mono text-[11px] font-semibold text-[#464239]">
                    {activeLens.sectionCode}
                  </p>

                  <blockquote
                    className="mt-3 rounded-lg border border-[#14170D]/20 bg-white/85 p-3 text-[13.5px] leading-relaxed text-[#14170D]"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(180deg, transparent 0 18px, rgba(20,23,13,0.05) 18px 19px)',
                    }}
                  >
                    “{activeLens.quote}”
                  </blockquote>

                  <p className="mt-3 text-[12px] font-medium text-[#464239]">
                    {activeLens.detail}
                  </p>

                  <button
                    type="button"
                    onClick={() => onNavigateView(activeLens.targetView, activeLens.govTab)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-4 py-2.5 text-[13.5px] font-bold text-[#14170D] hover:bg-[#F8C446] transition-colors cursor-pointer"
                  >
                    <span>{activeLens.ctaLabel}</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Picker Arrows Under Reader Screen */}
                <div className="mt-3 flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => jumpToLens(activeLensIdx - 1)}
                    aria-label="Previous policy lens"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#475030] bg-[#242A19] text-[#F5F2E9] hover:border-[#F2AE1C] cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-1.5">
                    {POLICY_LENSES.map((lens, idx) => (
                      <button
                        key={lens.id}
                        type="button"
                        onClick={() => jumpToLens(idx)}
                        aria-label={`Select ${lens.leftWord} ${lens.rightWord}`}
                        className={`rounded px-2 py-1 font-mono text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                          idx === activeLensIdx
                            ? 'bg-[#F2AE1C] text-[#14170D]'
                            : 'border border-[#475030] bg-[#242A19] text-[#D2CCB8] hover:border-[#F2AE1C]'
                        }`}
                      >
                        0{idx + 1}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => jumpToLens(activeLensIdx + 1)}
                    aria-label="Next policy lens"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#475030] bg-[#242A19] text-[#F5F2E9] hover:border-[#F2AE1C] cursor-pointer"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Right Split Typography */}
              <div
                ref={rightWordRef}
                className="hidden lg:flex flex-1 justify-start pl-2 text-left will-change-transform"
              >
                <span
                  className="inline-block rounded-xl border-2 border-[#14170D] bg-[#14170D] px-4 py-1 font-display text-5xl xl:text-6xl uppercase tracking-wider shadow-offset-amber"
                  style={{ color: activeLens.tint }}
                >
                  {activeLens.rightWord}
                </span>
              </div>
            </div>
          </div>

          {/* LAYER 4: Torn Warm Sage Sheet Rising + Ejected Policy Folder */}
          <div
            ref={nightRiseRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[55%] opacity-0 will-change-transform"
          >
            {/* Jagged Torn Edge */}
            <svg
              viewBox="0 0 1440 44"
              preserveAspectRatio="none"
              className="block h-10 w-full"
            >
              <path
                d="M0,44 L0,22 L45,10 L95,28 L150,8 L210,25 L275,11 L340,30 L405,12 L475,26 L545,9 L620,28 L690,10 L765,24 L835,8 L910,27 L985,11 L1060,29 L1130,9 L1205,25 L1280,10 L1355,27 L1440,12 L1440,44 Z"
                fill="#828B54"
                stroke="#14170D"
                strokeWidth="2.5"
              />
            </svg>
            <div className="h-full w-full bg-[#828B54] bg-halftone" />
          </div>

          <div
            ref={ejectedFolderRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-10 left-1/2 z-30 -translate-x-1/2 opacity-0 will-change-transform"
          >
            {targetFolder && <MiniPolicyFolder folder={targetFolder} compact />}
          </div>
        </div>
      </div>

      {/* WARM SAGE REGISTER SECTION: Shared Policy Folder Cluster & Dot-Matrix Join Code */}
      <section className="relative z-10 border-t-2 border-[#14170D] bg-[#828B54] bg-halftone py-20 sm:py-28 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-16">
          <div className="space-y-4 max-w-3xl">
            <p className="inline-block rounded bg-[#14170D] px-2.5 py-0.5 font-mono text-[13px] font-semibold uppercase tracking-wider text-[#F2AE1C]">
              {institution.shortCode} · Shared Institutional Archive
            </p>
            <h2
              ref={clusterHeadlineRef}
              className="font-display text-4xl sm:text-6xl uppercase tracking-wide text-[#14170D]"
              style={{ textWrap: 'balance' }}
            >
              Verified Folders. Shared Across Every Department.
            </h2>
            <p className="text-[16px] font-medium leading-relaxed text-[#14170D]/90">
              Open any indexed policy folder below to inspect full pages and verbatim line numbers
              in the Policy Reader, or jump directly to Governance Studio to draft and approve new
              mandates.
            </p>
          </div>

          <div className="grid gap-10 lg:grid-cols-12 items-center">
            {/* Institutional Dot-Matrix Verification Code Card */}
            <div className="lg:col-span-5 rounded-xl border border-[#383F25] bg-[#14170D] p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[12px] font-semibold uppercase tracking-wider text-[#D2CCB8]">
                  Workspace Verification Matrix
                </span>
                <span className="font-mono text-[12px] font-bold text-[#F2AE1C] tabular-nums">
                  {institution.shortCode}
                </span>
              </div>

              {/* Decorative 2D Dot Matrix Pattern representing institutional join/register code */}
              <div
                aria-hidden="true"
                className="grid grid-cols-12 gap-2 rounded-lg border border-[#828B54]/45 bg-[#1D2214] p-4"
              >
                {Array.from({ length: 72 }, (_, idx) => {
                  const seed = ((idx * 17 + codeChars.length * 13) % 7) > 2;
                  const isRed = idx % 19 === 0;
                  return (
                    <span
                      key={idx}
                      className={`h-2.5 w-2.5 rounded-sm ${
                        isRed
                          ? 'bg-[#C83A2E]'
                          : seed
                            ? 'bg-[#F2AE1C]'
                            : 'bg-[#828B54]/30'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-[#383F25] pt-4 text-[14px]">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[#D2CCB8]">
                    Indexed Policies
                  </div>
                  <div className="mt-1 font-display text-3xl text-[#F5F2E9] tabular-nums">
                    {documents.length}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-wider text-[#D2CCB8]">
                    Active Drafts
                  </div>
                  <div className="mt-1 font-display text-3xl text-[#F2AE1C] tabular-nums">
                    {drafts.length}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateView('viewer')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#475030] bg-[#242A19] px-4 py-2.5 text-[14px] font-semibold text-[#F5F2E9] hover:border-[#F2AE1C] transition-colors cursor-pointer"
              >
                <FolderOpen className="h-4 w-4 text-[#F2AE1C]" aria-hidden="true" />
                <span>Browse All Policy Folders</span>
              </button>
            </div>

            {/* 4-Folder Shared Cluster */}
            <div className="lg:col-span-7 grid gap-6 sm:grid-cols-2">
              {clusterFolders.map((folder, idx) => (
                <div
                  key={folder.id}
                  className={`flex justify-center transition-transform duration-300 hover:scale-[1.02] ${
                    idx % 2 === 0 ? 'sm:-rotate-2' : 'sm:rotate-2'
                  }`}
                >
                  <MiniPolicyFolder
                    folder={folder}
                    onClick={() => {
                      if (folder.docId) {
                        onOpenDocument(folder.docId);
                      } else {
                        onNavigateView('viewer');
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECOND BLOCK: Tilted PolicySphere Ask & Draft Launch Form */}
      <section className="relative border-t border-[#383F25] bg-olive-table py-20 sm:py-28 px-5 sm:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="cream-card bg-halftone-cream shadow-offset-blue rounded-2xl p-6 sm:p-10 sm:-rotate-1 transition-transform hover:rotate-0 duration-300">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#14170D]/15 pb-4">
              <span className="font-mono text-[12px] font-bold uppercase tracking-wider text-[#C83A2E]">
                Direct Policy Launchpad · {institution.shortCode}
              </span>
              <span className="font-mono text-[12px] font-semibold text-[#464239]">
                Exact Page &amp; Line Grounding
              </span>
            </div>

            <h2
              className="mt-4 font-display text-3xl sm:text-5xl uppercase tracking-wide text-[#14170D]"
              style={{ textWrap: 'balance' }}
            >
              Ask Any Rule or Draft a New Policy
            </h2>
            <p className="mt-2 text-[15px] text-[#2C2A25]">
              Enter a campus question to search verified institutional folders with citations, or
              open the Policy Generator to draft new governance clauses.
            </p>

            <form onSubmit={handleTiltedSubmit} className="mt-6 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <label htmlFor="showcase-tilted-ask" className="sr-only">
                  Ask a policy question
                </label>
                <input
                  id="showcase-tilted-ask"
                  type="text"
                  value={tiltedQuestion}
                  onChange={(e) => setTiltedQuestion(e.target.value)}
                  placeholder="e.g., My attendance is 68% due to hospitalization—am I eligible for exams?"
                  className="flex-1 rounded-lg border-2 border-[#14170D] bg-white px-4 py-3 text-[15px] font-medium text-[#14170D] placeholder:text-[#5B564C] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-6 py-3 text-[15px] font-bold text-[#14170D] hover:bg-[#F8C446] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                  <span>Ask Policy AI</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {QUICK_ASK_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setTiltedQuestion(topic)}
                    className="rounded-md border border-[#14170D]/30 bg-white/80 px-3 py-1.5 text-[12.5px] font-semibold text-[#14170D] hover:border-[#14170D] hover:bg-white cursor-pointer"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </form>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#14170D]/15 pt-4 text-[13.5px]">
              <button
                type="button"
                onClick={() => onNavigateView('governance', 'generator')}
                className="inline-flex items-center gap-1.5 font-bold text-[#14170D] hover:text-[#C83A2E] cursor-pointer"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Open Policy Generator Studio</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateView('viewer')}
                className="inline-flex items-center gap-1.5 font-bold text-[#14170D] hover:text-[#C83A2E] cursor-pointer"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span>Inspect Full Policy Register</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Architectural Footer */}
      <footer className="border-t border-[#383F25] bg-[#14170D] px-5 sm:px-8 py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 text-[13.5px] text-[#D2CCB8]">
          <div className="flex items-center gap-3">
            <span className="font-display text-xl tracking-wider uppercase text-[#F5F2E9]">
              PolicySphere
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {institution.name} ({institution.shortCode})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => onNavigateView('ask')}
              className="hover:text-[#F5F2E9] cursor-pointer"
            >
              Ask
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('viewer')}
              className="hover:text-[#F5F2E9] cursor-pointer"
            >
              Policy Reader
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('governance')}
              className="hover:text-[#F5F2E9] cursor-pointer"
            >
              Governance Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigateView('triage')}
              className="hover:text-[#F5F2E9] cursor-pointer"
            >
              Faculty Triage
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default ShutterRollFolderShowcase;

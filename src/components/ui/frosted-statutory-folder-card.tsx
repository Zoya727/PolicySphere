import { useId, useRef, type CSSProperties, type PointerEvent } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { StatutoryActEvaluation } from '../../lib/statutoryCompliance';

interface FrostedStatutoryFolderCardProps {
  act: StatutoryActEvaluation;
  index: number;
  onSelect: () => void;
}

const NOISE_SVG =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 0'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>\")";

export function getStatutoryTint(status: StatutoryActEvaluation['status']): string {
  if (status === 'Verified Policy') return '#F2AE1C';
  if (status === 'Needs Review') return '#FBBF24';
  return '#EA6A5E';
}

export function getStatutoryFriendlyStatus(status: StatutoryActEvaluation['status']): string {
  if (status === 'Verified Policy') return 'Compliant';
  if (status === 'Needs Review') return 'Needs Review';
  return 'Action Needed';
}

export function FrostedStatutoryFolderCard({
  act,
  index,
  onSelect,
}: FrostedStatutoryFolderCardProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const tint = getStatutoryTint(act.status);
  const friendlyStatus = getStatutoryFriendlyStatus(act.status);
  const actNum = String(index + 1).padStart(2, '0');
  const codePrefix = act.code.split('·')[1]?.trim() || act.code.split('·')[0].trim();

  const isCompliant = act.status === 'Verified Policy';
  const isReview = act.status === 'Needs Review';

  const statusBadgeClass = isCompliant
    ? 'border-[#14170D] bg-[#F2AE1C] text-[#14170D]'
    : isReview
      ? 'border-[#14170D] bg-[#FDE68A] text-[#14170D]'
      : 'border-[#14170D] bg-[#C83A2E] text-[#F5F2E9]';

  function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
    if (e.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    el.style.setProperty('--fsf-lx', `${(50 + nx * 36).toFixed(1)}%`);
    el.style.setProperty('--fsf-ly', `${(36 + ny * 32).toFixed(1)}%`);
    el.style.setProperty('--fsf-rx', `${(-ny * 3.2).toFixed(2)}deg`);
    el.style.setProperty('--fsf-ry', `${(nx * 3.6).toFixed(2)}deg`);
  }

  function handlePointerLeave() {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--fsf-lx', '50%');
    el.style.setProperty('--fsf-ly', '34%');
    el.style.setProperty('--fsf-rx', '0deg');
    el.style.setProperty('--fsf-ry', '0deg');
  }

  const cardVars = {
    '--fsf-tint': tint,
    '--fsf-lx': '50%',
    '--fsf-ly': '34%',
    '--fsf-rx': '0deg',
    '--fsf-ry': '0deg',
  } as CSSProperties;

  return (
    <div className="relative pt-2.5 pr-3 h-full [perspective:1200px]">
      <button
        ref={cardRef}
        type="button"
        onClick={onSelect}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          ...cardVars,
          transform: 'rotateX(var(--fsf-rx)) rotateY(var(--fsf-ry))',
        }}
        className="group relative flex h-full w-full flex-col justify-between text-left transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F2AE1C] motion-reduce:transition-none cursor-pointer"
      >
        {/* Protruding Right Die-Cut Folder Tab */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-2.5 top-[44%] z-0 flex h-[64px] w-3.5 items-center justify-center rounded-r-md border border-l-0"
          style={{
            borderColor: 'color-mix(in srgb, var(--fsf-tint) 55%, rgba(255,255,255,0.22))',
            background:
              'linear-gradient(180deg, color-mix(in srgb, var(--fsf-tint) 56%, #12150B), color-mix(in srgb, var(--fsf-tint) 32%, #12150B))',
            boxShadow: 'inset -1px 0 0 color-mix(in srgb, var(--fsf-tint) 70%, #ffffff)',
          }}
        >
          <span className="rotate-90 font-mono text-[9px] font-bold tracking-widest text-[#F5F2E9]/90 tabular-nums">
            {actNum}
          </span>
        </span>

        {/* Back Folder Shell & Ambient Glow */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 rounded-[4px_12px_12px_4px]"
          style={{
            background:
              'linear-gradient(180deg, color-mix(in srgb, var(--fsf-tint) 36%, #161A0E), color-mix(in srgb, var(--fsf-tint) 14%, #12150B) 45%, color-mix(in srgb, var(--fsf-tint) 38%, #161A0E))',
            boxShadow:
              'inset 0 0 0 1px color-mix(in srgb, var(--fsf-tint) 42%, transparent), 0 18px 34px -18px rgba(0,0,0,0.85)',
          }}
        />

        {/* Peeking Interior Ruled Cream Documents (Lift on Hover) */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1.5 right-4 left-5 z-[1] h-6 rounded-t-[3px] border border-[#14170D]/20 bg-[#ECE5D5] shadow-sm transition-transform duration-300 ease-out -rotate-[1.2deg] group-hover:-translate-y-1.5 motion-reduce:transition-none"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 right-3 left-6 z-[2] h-7 rounded-t-[3px] border border-[#14170D]/25 bg-[#F5F2E9] shadow-sm transition-transform duration-300 ease-out rotate-[0.9deg] group-hover:-translate-y-2.5 motion-reduce:transition-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, transparent 0 6px, rgba(20,23,13,0.08) 6px 7px)',
          }}
        />

        {/* Translucent Frosted Plastic Front Cover */}
        <div
          className="relative z-[3] flex h-full w-full flex-col justify-between overflow-hidden rounded-[3px_12px_12px_3px] pl-7 pr-5 py-5 backdrop-blur-[7px]"
          style={{
            background:
              'linear-gradient(90deg, color-mix(in srgb, var(--fsf-tint) 26%, transparent), transparent 11%, transparent 92%, color-mix(in srgb, var(--fsf-tint) 22%, transparent)), linear-gradient(180deg, color-mix(in srgb, var(--fsf-tint) 34%, rgba(24,28,16,0.84)), color-mix(in srgb, var(--fsf-tint) 15%, rgba(20,23,13,0.94)) 24%, color-mix(in srgb, var(--fsf-tint) 10%, rgba(16,19,10,0.97)) 62%, color-mix(in srgb, var(--fsf-tint) 38%, rgba(22,26,14,0.88)))',
            boxShadow:
              'inset 0 0 0 1px color-mix(in srgb, var(--fsf-tint) 58%, transparent), inset 0 0 36px color-mix(in srgb, var(--fsf-tint) 16%, transparent), 0 14px 30px -16px rgba(0,0,0,0.85)',
          }}
        >
          {/* Halftone Noise Texture */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-[0.1] mix-blend-overlay"
            style={{ backgroundImage: NOISE_SVG }}
          />

          {/* Pointer-Reactive Plastic Sheen */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-80 transition-opacity duration-300 group-hover:opacity-100"
            style={{
              background:
                'radial-gradient(65% 55% at var(--fsf-lx) var(--fsf-ly), rgba(254,243,199,0.22), rgba(254,243,199,0.05) 48%, transparent 72%)',
            }}
          />

          {/* Brushed Metallic Left Spine */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-[14px] rounded-l-[3px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(245,242,233,0.9), rgba(230,225,211,0.58) 32%, rgba(245,242,233,0.72) 38%, rgba(197,191,168,0.48) 66%, rgba(230,225,211,0.56) 72%, rgba(140,135,114,0.34))',
              boxShadow: 'inset 1px 0 0 rgba(245,242,233,0.78)',
            }}
          />

          {/* Wire Paperclip at Top-Left */}
          <svg
            viewBox="0 0 24 94"
            width={13}
            height={50}
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 left-5 z-20 drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)]"
          >
            <defs>
              <linearGradient id={`${uid}pw`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#C5BFA8" />
                <stop offset=".35" stopColor="#F5F2E9" />
                <stop offset=".6" stopColor="#C5BFA8" />
                <stop offset="1" stopColor="#E6E1D3" />
              </linearGradient>
            </defs>
            <path
              d="M9 26V72a4.5 4.5 0 0 0 9 0V12a8 8 0 0 0-16 0V80a10 10 0 0 0 20 0V30"
              fill="none"
              stroke={`url(#${uid}pw)`}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </svg>

          {/* Cover Face Content */}
          <div className="relative z-10 space-y-2.5 pl-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-[#FDE68A] truncate tabular-nums">
                {actNum} · {codePrefix}
              </span>
              <span
                className={`rounded border px-2.5 py-0.5 text-[11.5px] font-bold tracking-wide whitespace-nowrap shrink-0 ${statusBadgeClass}`}
              >
                {friendlyStatus}
              </span>
            </div>

            <h3 className="font-display text-[25px] leading-[1.08] tracking-[0.06em] uppercase text-[#F5F2E9] pt-1">
              {act.shortTitle}
            </h3>

            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#C5BFA8] truncate">
              {act.responsibleCommittee}
            </p>

            <p className="text-[13.5px] leading-[1.55] text-[#FDE68A] line-clamp-2 pt-0.5">
              {act.summary}
            </p>
          </div>

          {/* Bottom Cover Bar */}
          <div className="relative z-10 mt-5 flex items-center justify-between gap-2 border-t border-white/15 pt-3 pl-2">
            <span className="font-mono text-[12px] font-medium tracking-wide text-[#FDE68A] tabular-nums">
              {act.linkedDocuments.length} linked doc · {act.matchedClauses.length} clauses
            </span>
            <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold uppercase tracking-[0.1em] text-[#F5F2E9] group-hover:text-[#F2AE1C] transition-colors whitespace-nowrap shrink-0">
              <span>Open File</span>
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
            </span>
          </div>
        </div>

        {/* Steel & Matte Black Binder Clip Gripping the Right Edge */}
        <svg
          viewBox="0 0 120 64"
          width={56}
          height={30}
          aria-hidden="true"
          className="pointer-events-none absolute -right-2.5 top-[38%] z-20 drop-shadow-[0_6px_8px_rgba(0,0,0,0.55)] transition-transform duration-300 ease-out group-hover:translate-x-1.5 group-hover:-rotate-3 motion-reduce:transition-none"
        >
          <defs>
            <linearGradient id={`${uid}bw`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F5F2E9" />
              <stop offset=".5" stopColor="#C5BFA8" />
              <stop offset="1" stopColor="#E6E1D3" />
            </linearGradient>
            <linearGradient id={`${uid}bb`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#383F25" />
              <stop offset=".35" stopColor="#14170D" />
              <stop offset="1" stopColor="#383F25" />
            </linearGradient>
          </defs>
          <path
            d="M80 15C60 19 46 27 31 23.5a9 9 0 1 0 0 17C46 37 60 45 80 49"
            fill="none"
            stroke={`url(#${uid}bw)`}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" fill={`url(#${uid}bb)`} />
          <path d="M76 5v54" stroke="#383F25" strokeWidth="1.4" />
        </svg>
      </button>
    </div>
  );
}

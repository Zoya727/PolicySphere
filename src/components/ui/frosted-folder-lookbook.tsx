'use client';

import * as React from 'react';

/* Frosted Folder Lookbook: a translucent plastic document folder on a dark table. It turns
   toward the pointer, a sheen crosses the plastic and the clips catch the light. Hovering
   lifts the prints inside. Opening it pulls the binder clip off, swings the cover round its
   spine until it lands, and slides the sheets out over the table; closing puts it all back. */

export type FolderSheet = {
  /** Optional portrait image URL. */
  image?: string;
  alt?: string;
  /** Small caps label, e.g. "Section 1.1 · p.1". */
  code?: string;
  title: string;
  detail?: string;
  /** Exact institutional policy clause quote rendered inside the dossier card. */
  clauseQuote?: string;
  /** Optional footer action label shown on policy clause cards. */
  actionLabel?: string;
  /** Optional status kicker shown at top of policy clause cards. */
  statusKicker?: string;
  /** Semantic tone for policy card accent. */
  tone?: 'problem' | 'related' | 'verified' | 'review' | 'missing';
  /** Prominent verdict pill shown inside Verification card (e.g. "Legal & Permitted"). */
  verdictBadge?: string;
};

export type FrostedFolderLookbookProps = {
  /** Cover title, set in spaced capitals. */
  title?: string;
  subtitle?: string;
  /** Third cover line, e.g. a place and a year. */
  line?: string;
  /** Small line at the bottom-left of the cover. */
  footer?: string;
  /** Liquid chrome wordmark at the bottom-right of the cover. Keep it short. */
  wordmark?: string;
  /** The sheets inside; the first four are used. */
  sheets?: FolderSheet[];
  openLabel?: string;
  closeLabel?: string;
  /** Plastic colour. */
  tint?: string;
  /** Sheet paper colour. */
  paper?: string;
  /** Stage colour. */
  background?: string;
  defaultOpen?: boolean;
  /** Optional controlled open state so callers can trigger spring open transitions. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Called when a user clicks an individual sheet card while the folder is open. */
  onSheetClick?: (sheet: FolderSheet, index: number) => void;
  /** Called when user clicks the footer action link inside an individual card. */
  onActionClick?: (sheet: FolderSheet, index: number) => void;
  /** Index of currently selected sheet card. */
  selectedIndex?: number;
  /** Allow Escape key inside component to close folder (disable when outer modal handles Escape). */
  closeOnEscape?: boolean;
  /** Optional hint label shown on closed folder while external AI analysis is still running. */
  loadingLabel?: string;
  height?: string;
  className?: string;
};

const DEFAULT_SHEETS: FolderSheet[] = [
  {
    code: 'Section 1.1 · p.1',
    title: 'Academic Attendance & Leave Policy',
    detail: 'Minimum Attendance Threshold',
    statusKicker: 'Verified Institutional Clause',
    tone: 'verified',
    clauseQuote:
      'All full-time undergraduate and postgraduate students must maintain a minimum of 75% aggregate attendance in lectures, tutorials, and practical laboratory sessions for each registered course.',
    actionLabel: 'Inspect in Reader',
  },
  {
    code: 'Section 2.1 · p.2',
    title: 'Academic Attendance & Leave Policy',
    detail: 'Medical Condonation & Leave',
    statusKicker: 'Exception Clause',
    tone: 'review',
    clauseQuote:
      'A student with attendance between 65% and 74.9% may apply for medical condonation on grounds of documented hospitalization within 5 working days of resuming classes.',
    actionLabel: 'Inspect in Reader',
  },
];

// #region geometry
const ASPECT = 0.75;
const SPINE = 0.07;
const HINT_H = 26;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/* Blank pages that stay in the folder: centre offset, size (fractions of the folder) and angle. */
const PAPER = [
  { dx: 0.05, dy: -0.04, w: 0.9, h: 0.955, r: -1.6 },
  { dx: 0.062, dy: 0.004, w: 0.94, h: 0.93, r: 1.1 },
  { dx: 0.055, dy: 0.036, w: 0.86, h: 0.96, r: -0.5 },
];
/* The sheets on top of them: sideways offset (of the folder width) and angle of each in the stack. */
const STACK = [
  { dx: -0.02, r: -2.2 },
  { dx: 0.025, r: 1.4 },
  { dx: -0.01, r: -0.8 },
  { dx: 0.015, r: 0.6 },
];
const SPREAD_R = [-2.4, 1.4, -1.2, 2.2];

function layoutFor(W: number, H: number, n: number) {
  const compact = W < 700;
  const printRatio = compact ? 1.52 : 1.62;
  const g = compact ? 14 : W < 1100 ? 28 : 40;
  const vp = compact ? 14 : 18;
  const cy = (H - vp - HINT_H) / 2;
  const areaH = cy * 2 - vp * 2;
  const fh = Math.max(
    140,
    Math.round(
      compact
        ? Math.min(areaH / 1.06, (W - g * 2) / 1.06 / ASPECT)
        : Math.min(areaH / 1.04, H * 0.86, (W / 2 - g) / 1.12 / ASPECT)
    )
  );
  const fw = Math.round(fh * ASPECT);
  const closed = { x: W / 2 - fw / 2, y: cy - fh / 2 };

  const cols = compact ? Math.min(2, Math.max(1, n)) : Math.max(1, n);
  const rows = Math.ceil(Math.max(1, n) / cols);
  const gap = Math.max(12, Math.round(fw * 0.055));
  const turn = Math.sin(((compact ? 1.5 : 2.5) * Math.PI) / 180) * (printRatio / 2);
  const maxCardW = n === 1 ? fw * 0.96 : n === 2 ? fw * 0.92 : n === 4 ? fw * 0.92 : fw * 0.86;
  const pw = Math.floor(
    Math.min(
      (W - g * 2 - gap * (cols - 1)) / (cols + turn * 2),
      maxCardW,
      compact
        ? ((areaH * 0.94 - gap * (rows - 1)) / rows) / printRatio
        : (areaH * 0.95) / printRatio
    )
  );
  const ph = Math.round(pw * printRatio);
  const cards = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols);
    cards.push({
      x: W / 2 + (c - (inRow - 1) / 2) * (pw + gap),
      y: cy + (r - (rows - 1) / 2) * (ph + gap),
      r: compact ? SPREAD_R[i % 4] * 0.45 : SPREAD_R[i % 4],
    });
  }

  const bcW = fw * (compact ? 0.22 : 0.25);
  const jaw = { x: closed.x + fw - (bcW * 8) / 120, y: closed.y + fh * 0.415 };
  const hintTop = H - vp - HINT_H;
  const lastCardRight = cards.length > 0 ? cards[cards.length - 1].x + pw * 0.5 : jaw.x + fw * 0.43;
  const hasDesktopSideMargin = !compact && lastCardRight + bcW * 1.15 < W;
  const rest = compact
    ? {
        x: Math.min(W - bcW * 0.52, W * 0.9),
        y: Math.min(H - bcW * 0.42, hintTop + HINT_H * 0.12),
        r: -16,
      }
    : hasDesktopSideMargin
      ? {
          x: lastCardRight + bcW * 0.56,
          y: closed.y + fh * 0.82,
          r: 18,
        }
      : {
          x: Math.min(W - bcW * 0.55, W * 0.93),
          y: Math.min(H - bcW * 0.42, hintTop + HINT_H * 0.14),
          r: 18,
        };
  const via = compact
    ? { x: jaw.x + bcW * 0.55, y: jaw.y + (rest.y - jaw.y) * 0.35 }
    : { x: jaw.x + (rest.x - jaw.x) * 0.85, y: jaw.y };

  return { W, H, compact, g, vp, cy, fw, fh, closed, pw, ph, gap, cards, n, bcW, jaw, rest, via };
}

type Layout = ReturnType<typeof layoutFor>;
type Motion = { cover: number; vc: number; clip: number; vk: number; prints: number[]; vp: number[] };

function restState(n: number, open: boolean): Motion {
  const v = open ? 1 : 0;
  return {
    cover: v,
    vc: 0,
    clip: v,
    vk: 0,
    prints: Array.from({ length: n }, () => v),
    vp: Array.from({ length: n }, () => 0),
  };
}

function step(S: Motion, open: boolean, ms: number) {
  const n = S.prints.length;
  let left = Math.min(ms, 100) / 1000;
  while (left > 1e-6) {
    const dt = Math.min(left, 0.008);
    left -= dt;
    const clipTo = open || S.cover > 0.02 ? 1 : 0;
    S.vk += ((clipTo - S.clip) * 110 - S.vk * 19) * dt;
    S.clip += S.vk * dt;

    let home = true;
    for (let i = 0; i < n; i++) if (S.prints[i] > 0.06) home = false;
    const coverTo = open ? (S.clip > 0.4 || S.cover > 0.001 ? 1.07 : -0.07) : home ? -0.07 : 1.07;
    S.vc += ((coverTo - S.cover) * 22 - S.vc * 5.4) * dt;
    S.cover += S.vc * dt;
    if (S.cover > 1) {
      S.cover = 1;
      S.vc = S.vc > 0.3 ? -S.vc * 0.3 : 0;
    } else if (S.cover < 0) {
      S.cover = 0;
      S.vc = S.vc < -0.3 ? -S.vc * 0.24 : 0;
    }

    for (let i = 0; i < n; i++) {
      const p = S.prints[i];
      const to = open
        ? (S.cover > 0.56 && (i === n - 1 || S.prints[i + 1] > 0.2)) || p > 0.02
          ? 1
          : 0
        : i === 0 || S.prints[i - 1] < 0.8 || p < 0.98
          ? 0
          : 1;
      S.vp[i] += ((to - p) * 90 - S.vp[i] * 15.5) * dt;
      S.prints[i] = p + S.vp[i] * dt;
    }
  }
  const goal = open ? 1 : 0;
  let still =
    Math.abs(S.clip - goal) < 0.002 && Math.abs(S.vk) < 0.02 && S.cover === goal && S.vc === 0;
  for (let i = 0; i < n; i++)
    if (Math.abs(S.prints[i] - goal) > 0.002 || Math.abs(S.vp[i]) > 0.02) still = false;
  if (still) {
    S.clip = goal;
    S.vk = 0;
    for (let i = 0; i < n; i++) {
      S.prints[i] = goal;
      S.vp[i] = 0;
    }
  }
  return still;
}

function pose(L: Layout, S: Motion, lift: number) {
  const angle = clamp01(S.cover) * 180;
  const cos = Math.cos((angle * Math.PI) / 180);
  const leftEdge = L.compact ? 0 : Math.min(0, SPINE * L.fw + (1 - SPINE) * L.fw * cos);
  const bx = L.W / 2 - (leftEdge + L.fw) / 2;
  const by = L.closed.y;
  const prints = [];
  for (let i = 0; i < L.n; i++) {
    const k = STACK[i % 4];
    const p = S.prints[i];
    const pc = clamp01(p);
    const hx = bx + L.fw * (0.535 + k.dx);
    const hy =
      by +
      L.fh * (0.04 + i * 0.012) +
      L.ph / 2 -
      lift * (1 - clamp01(S.cover * 6)) * (0.06 + 0.012 * i) * L.fh;
    const c = L.cards[i] || L.cards[0];
    const swing = Math.max(-5, Math.min(5, S.vp[i] * 1.5)) * (c.x < hx ? 1 : -1);
    prints.push({
      x: hx + (c.x - hx) * p,
      y: hy + (c.y - hy) * p,
      r: k.r + (c.r - k.r) * p + swing * Math.sin(pc * Math.PI),
      p,
    });
  }
  const u = Math.max(0, Math.min(1.02, S.clip));
  const jx = (1 - u) * (1 - u) * L.jaw.x + 2 * (1 - u) * u * L.via.x + u * u * L.rest.x;
  const jy = (1 - u) * (1 - u) * L.jaw.y + 2 * (1 - u) * u * L.via.y + u * u * L.rest.y;
  return {
    bx,
    by,
    angle,
    front: angle < 90,
    flash: Math.sin((angle * Math.PI) / 180) * 0.2,
    clip: { x: jx, y: jy, r: L.rest.r * u },
    prints,
  };
}
// #endregion

const NOISE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>\")";

const CSS =
  ".ffl-root{position:relative;overflow:hidden;width:100%;background:var(--ffl-bg);color:#F5F2E9;font-family:var(--font-sans,ui-sans-serif,system-ui,-apple-system,sans-serif);-webkit-font-smoothing:antialiased;isolation:isolate}" +
  ".ffl-root img{max-width:none}" +
  ".ffl-glow{position:absolute;inset:0;pointer-events:none;background:radial-gradient(52% 46% at 50% 47%,color-mix(in srgb,var(--ffl-tint) 14%,transparent),transparent 72%)}" +
  ".ffl-rig{position:absolute;inset:0;perspective:1900px}" +
  ".ffl-shell{position:absolute;left:0;top:0;perspective:2600px;cursor:pointer;-webkit-tap-highlight-color:transparent}" +
  ".ffl-back{position:absolute;inset:0;z-index:1;border-radius:3px 11px 11px 3px;background:linear-gradient(180deg,color-mix(in srgb,var(--ffl-tint) 38%,#161A0E),color-mix(in srgb,var(--ffl-tint) 16%,#161A0E) 34%,color-mix(in srgb,var(--ffl-tint) 10%,#12150B) 70%,color-mix(in srgb,var(--ffl-tint) 42%,#161A0E));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ffl-tint) 46%,transparent),0 40px 80px -30px rgba(0,0,0,.85)}" +
  ".ffl-tab{position:absolute;z-index:1;left:100%;top:52%;width:3.6%;height:25%;margin-left:-1px;border-radius:0 7px 7px 0;background:linear-gradient(180deg,color-mix(in srgb,var(--ffl-tint) 56%,#12150B),color-mix(in srgb,var(--ffl-tint) 32%,#12150B));box-shadow:inset -1px 0 0 color-mix(in srgb,var(--ffl-tint) 70%,#fff)}" +
  ".ffl-paper{position:absolute;z-index:1;border-radius:2px;background:linear-gradient(180deg,#E6E1D3,#E6E1D3);box-shadow:0 0 0 1px rgba(20,23,13,.14),0 6px 16px -8px rgba(0,0,0,.5)}" +
  ".ffl-ruled:after{content:'';position:absolute;inset:9% 11% 12%;background:repeating-linear-gradient(180deg,transparent 0 3.2%,rgba(56,63,37,.12) 3.2% 3.5%)}" +
  ".ffl-sheet{position:absolute;left:0;top:0;z-index:2}" +
  ".ffl-in{position:absolute;inset:0;display:flex;flex-direction:column;padding:var(--ffl-m);background:var(--ffl-paper);border-radius:4px;box-shadow:0 0 0 1px rgba(20,23,13,.18),0 10px 24px -10px rgba(0,0,0,.65);transition:transform .38s cubic-bezier(.2,.8,.2,1),box-shadow .38s;text-align:left}" +
  ".ffl-sheet-active .ffl-in{box-shadow:0 0 0 2px var(--ffl-tint),0 22px 42px -12px rgba(0,0,0,.8)}" +
  ".ffl-photo{position:relative;flex:1 1 0;min-height:0;overflow:hidden;background:#242A19;border-radius:2px}" +
  ".ffl-photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}" +
  ".ffl-clause-pane{position:relative;flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:space-between;gap:8px;padding:10px 11px;border-radius:3px;border:1px solid rgba(20,23,13,.15);background:#F5F2E9;color:#1D2214;overflow:hidden}" +
  ".ffl-clause-kicker{font-family:var(--font-mono,monospace);font-size:9px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#6B5108}" +
  ".ffl-clause-kicker-problem{color:#9a3412}" +
  ".ffl-clause-kicker-related{color:#6B5108}" +
  ".ffl-clause-kicker-review{color:#92400e}" +
  ".ffl-clause-kicker-missing{color:#9A291E}" +
  ".ffl-verdict-pill{display:inline-block;align-self:flex-start;padding:2px 7px;border-radius:4px;font-family:var(--font-sans,sans-serif);font-size:9.5px;font-weight:700;letter-spacing:.02em;line-height:1.3}" +
  ".ffl-verdict-verified{background:#FEF3C7;color:#6B5108;border:1px solid #F2AE1C}" +
  ".ffl-verdict-review{background:#fef3c7;color:#92400e;border:1px solid #fcd34d}" +
  ".ffl-verdict-missing{background:#FDE2DD;color:#9A291E;border:1px solid #E0867B}" +
  ".ffl-clause-quote{margin:0;font-family:var(--font-serif,Georgia,serif);font-size:var(--ffl-q);line-height:1.42;color:#1D2214;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--ffl-qlines,10)}" +
  ".ffl-clause-action{align-self:flex-start;padding:0;border:0;background:none;cursor:pointer;font-family:var(--font-sans,sans-serif);font-size:11px;font-weight:600;color:#14170D;text-decoration:underline;text-underline-offset:3px}" +
  ".ffl-clause-action:hover{color:#6B5108}" +
  ".ffl-cap{flex:none;display:grid;grid-template-columns:1fr auto;column-gap:8px;row-gap:3px;align-items:baseline;padding-top:var(--ffl-m);color:#242A19;font-size:var(--ffl-c);line-height:1.25}" +
  ".ffl-name{font-weight:600;letter-spacing:-.005em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
  ".ffl-code{font-size:.78em;letter-spacing:.12em;text-transform:uppercase;color:#475030;white-space:nowrap}" +
  ".ffl-det{grid-column:1 / -1;font-size:.86em;color:#475030;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
  ".ffl-open .ffl-sheet{cursor:pointer}" +
  ".ffl-open .ffl-sheet:hover .ffl-in{transform:translateY(-8px);box-shadow:0 0 0 1px rgba(20,23,13,.18),0 26px 44px -14px rgba(0,0,0,.78)}" +
  ".ffl-cover{position:absolute;z-index:3;top:0;bottom:0;right:0;border-radius:2px 11px 11px 2px;" +
  "background:linear-gradient(90deg,color-mix(in srgb,var(--ffl-tint) 30%,transparent),transparent 9%,transparent 93%,color-mix(in srgb,var(--ffl-tint) 26%,transparent))," +
  "linear-gradient(180deg,color-mix(in srgb,var(--ffl-tint) 42%,rgba(22,26,14,.65)),color-mix(in srgb,var(--ffl-tint) 18%,rgba(22,26,14,.94)) 18%,color-mix(in srgb,var(--ffl-tint) 12%,rgba(18,21,11,.97)) 56%,color-mix(in srgb,var(--ffl-tint) 18%,rgba(22,26,14,.94)) 80%,color-mix(in srgb,var(--ffl-tint) 50%,rgba(22,26,14,.72)));" +
  "-webkit-backdrop-filter:blur(7px) saturate(1.15);backdrop-filter:blur(7px) saturate(1.15);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ffl-tint) 62%,transparent),inset 0 0 46px color-mix(in srgb,var(--ffl-tint) 20%,transparent)}" +
  ".ffl-cover:before{content:'';position:absolute;inset:0;border-radius:inherit;background-image:" +
  'NOISE_URL' +
  ";opacity:.11;mix-blend-mode:overlay;pointer-events:none}" +
  ".ffl-sheen{position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(100deg,transparent 22%,rgba(254,243,199,var(--ffl-fl)) 50%,transparent 78%),radial-gradient(60% 46% at var(--ffl-lx) var(--ffl-ly),rgba(254,243,199,.24),rgba(254,243,199,.05) 46%,transparent 70%)}" +
  ".ffl-face{position:absolute;inset:0}" +
  ".ffl-head{position:absolute;left:13.5%;right:10%;top:28%;display:grid;row-gap:.8em;text-transform:uppercase;font-size:var(--ffl-s);letter-spacing:.24em;line-height:1.35;color:rgba(245,242,233,.88)}" +
  ".ffl-title{margin:0 0 .25em;font-size:var(--ffl-t);font-weight:500;letter-spacing:.18em;color:#F5F2E9}" +
  ".ffl-head p{margin:0;overflow:hidden;text-overflow:ellipsis}" +
  ".ffl-foot{position:absolute;left:13.5%;right:8%;bottom:4.2%;display:flex;align-items:center;justify-content:space-between;gap:6%}" +
  ".ffl-foot p{margin:0;flex:none;text-transform:uppercase;font-size:var(--ffl-s);letter-spacing:.26em;line-height:1;color:rgba(245,242,233,.8)}" +
  ".ffl-mark{flex:0 1 54%;min-width:0;height:auto;display:block;overflow:visible}" +
  ".ffl-spine{position:absolute;z-index:4;left:0;top:0;bottom:0;border-radius:3px 0 0 3px;pointer-events:none;background:linear-gradient(90deg,rgba(245,242,233,.92),rgba(230,225,211,.62) 30%,rgba(245,242,233,.74) 34%,rgba(197,191,168,.5) 63%,rgba(230,225,211,.6) 67%,rgba(140,135,114,.36));box-shadow:inset 1px 0 0 rgba(245,242,233,.8),-10px 0 26px -12px rgba(242,174,28,.35)}" +
  ".ffl-pclip{position:absolute;left:5.6%;overflow:visible;pointer-events:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.45))}" +
  ".ffl-bclip{position:absolute;z-index:9;left:0;top:0;overflow:visible;pointer-events:none;filter:drop-shadow(0 6px 8px rgba(0,0,0,.5))}" +
  ".ffl-hint{position:absolute;left:0;right:0;margin:0 auto;width:max-content;display:flex;align-items:center;gap:.9em;padding:0 14px;border:1px solid rgba(245,242,233,.22);background:#14170D;cursor:pointer;color:#F5F2E9;font:inherit;font-size:10px;line-height:1;letter-spacing:.28em;text-transform:uppercase;border-radius:999px;transition:color .25s,border-color .25s}" +
  ".ffl-hint:hover{color:#F2AE1C;border-color:#F2AE1C}" +
  ".ffl-hint:focus-visible{outline:1px solid color-mix(in srgb,var(--ffl-tint) 80%,#fff);outline-offset:2px}" +
  ".ffl-hint i{display:block;width:5px;height:5px;border-radius:50%;background:var(--ffl-tint);box-shadow:0 0 10px var(--ffl-tint)}" +
  "@media (max-width:640px){.ffl-clause-pane{padding:7px 8px;gap:5px}.ffl-clause-quote{line-height:1.34}.ffl-clause-kicker{font-size:8.5px}.ffl-verdict-pill{font-size:8.5px;padding:1.5px 5px}.ffl-clause-action{font-size:9.5px}}" +
  "@media (prefers-reduced-motion:reduce){.ffl-in,.ffl-hint{transition:none}.ffl-open .ffl-sheet:hover .ffl-in{transform:none}}";

const STYLE = CSS.replace('NOISE_URL', NOISE);

export function FrostedFolderLookbook({
  title = 'File 01',
  subtitle = 'Institutional Policy Dossier',
  line = 'Verified Register · 2026',
  footer = 'Grounded Clause',
  wordmark = 'Policy',
  sheets = DEFAULT_SHEETS,
  openLabel = 'Open file',
  closeLabel = 'Close file',
  tint = '#F2AE1C',
  paper = '#F5F2E9',
  background = '#828B54',
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  onSheetClick,
  onActionClick,
  selectedIndex,
  closeOnEscape = true,
  loadingLabel,
  height = '100svh',
  className,
}: FrostedFolderLookbookProps) {
  const list = React.useMemo(() => sheets.slice(0, 4), [sheets]);
  const n = list.length;
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const initialOpen = typeof controlledOpen === 'boolean' ? controlledOpen : defaultOpen;
  const [open, setOpen] = React.useState(initialOpen);
  const [L, setL] = React.useState(null as Layout | null);

  const rootRef = React.useRef(null as HTMLDivElement | null);
  const shellRef = React.useRef(null as HTMLDivElement | null);
  const coverRef = React.useRef(null as HTMLDivElement | null);
  const faceRef = React.useRef(null as HTMLDivElement | null);
  const bclipRef = React.useRef(null as SVGSVGElement | null);
  const sheetRefs = React.useRef([] as (HTMLDivElement | null)[]);
  const gradRef = React.useRef(null as SVGLinearGradientElement | null);
  const lightRef = React.useRef(null as SVGFEDistantLightElement | null);
  const glossRef = React.useRef(null as SVGRectElement | null);
  const m = React.useRef({
    L: null as Layout | null,
    S: restState(n, initialOpen),
    open: initialOpen,
    raf: 0,
    last: 0,
    reduced: false,
    mx: 0,
    my: 0,
    tx: 0,
    ty: 0,
    vx: 0,
    vy: 0,
    hover: 0,
    lift: 0,
    vl: 0,
  });

  const paint = React.useCallback(() => {
    const s = m.current;
    const lay = s.L;
    const shell = shellRef.current;
    const cover = coverRef.current;
    if (!lay || !shell || !cover) return;
    const P = pose(lay, s.S, s.lift);
    const amp = 10 - 7.5 * (P.angle / 180);
    shell.style.transformOrigin =
      (lay.W / 2 - P.bx).toFixed(1) + 'px ' + (lay.cy - P.by).toFixed(1) + 'px';
    shell.style.transform =
      'translate3d(' +
      P.bx.toFixed(2) +
      'px,' +
      P.by.toFixed(2) +
      'px,0) rotateX(' +
      (-s.ty * amp).toFixed(3) +
      'deg) rotateY(' +
      (s.tx * amp).toFixed(3) +
      'deg)';
    shell.style.setProperty('--ffl-lx', (50 + s.tx * 40).toFixed(1) + '%');
    shell.style.setProperty('--ffl-ly', (38 + s.ty * 34).toFixed(1) + '%');
    shell.style.setProperty('--ffl-fl', P.flash.toFixed(3));
    cover.style.transform = 'rotateY(' + (-P.angle).toFixed(2) + 'deg)';
    if (faceRef.current) faceRef.current.style.opacity = P.front ? '1' : '0';
    for (let i = 0; i < P.prints.length; i++) {
      const el = sheetRefs.current[i];
      if (!el) continue;
      const q = P.prints[i];
      const deep = (1 - Math.max(0, Math.min(1, q.p))) * lay.fw * 0.007 * (1 + i * 0.2);
      el.style.transform =
        'translate3d(' +
        (q.x - lay.pw / 2 - P.bx - s.tx * deep).toFixed(2) +
        'px,' +
        (q.y - lay.ph / 2 - P.by - s.ty * deep).toFixed(2) +
        'px,0) rotate(' +
        q.r.toFixed(3) +
        'deg)';
      el.style.zIndex = P.front ? '2' : '6';
    }
    const bc = bclipRef.current;
    if (bc)
      bc.style.transform =
        'translate3d(' +
        (P.clip.x - lay.jaw.x - (P.bx - lay.closed.x)).toFixed(2) +
        'px,' +
        (P.clip.y - lay.jaw.y).toFixed(2) +
        'px,0) rotate(' +
        P.clip.r.toFixed(2) +
        'deg)';
    if (gradRef.current)
      gradRef.current.setAttribute(
        'gradientTransform',
        'rotate(' + (18 + s.tx * 50 + s.ty * 24).toFixed(1) + ' .5 .5)'
      );
    if (lightRef.current) lightRef.current.setAttribute('azimuth', (235 + s.tx * 70).toFixed(1));
    if (glossRef.current) glossRef.current.setAttribute('x', (86 + s.tx * 9).toFixed(1));
  }, []);

  const kick = React.useCallback(() => {
    const s = m.current;
    if (s.raf) return;
    s.last = 0;
    const tick = () => {
      const now = performance.now();
      const dt = s.last ? Math.min(100, now - s.last) : 16;
      s.last = now;
      let still = true;
      if (s.reduced) {
        s.S = restState(s.S.prints.length, s.open);
        s.tx = s.ty = s.vx = s.vy = s.lift = s.vl = 0;
      } else {
        still = step(s.S, s.open, dt);
        let left = dt / 1000;
        while (left > 1e-6) {
          const h = Math.min(left, 0.008);
          left -= h;
          s.vx += ((s.mx - s.tx) * 70 - s.vx * 11.5) * h;
          s.tx += s.vx * h;
          s.vy += ((s.my - s.ty) * 70 - s.vy * 11.5) * h;
          s.ty += s.vy * h;
          s.vl += ((s.hover - s.lift) * 150 - s.vl * 14) * h;
          s.lift += s.vl * h;
        }
        if (
          Math.abs(s.mx - s.tx) > 0.002 ||
          Math.abs(s.my - s.ty) > 0.002 ||
          Math.abs(s.vx) > 0.01 ||
          Math.abs(s.vy) > 0.01
        )
          still = false;
        if (Math.abs(s.hover - s.lift) > 0.003 || Math.abs(s.vl) > 0.01) still = false;
      }
      paint();
      s.raf = still ? 0 : requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  }, [paint]);

  React.useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    m.current.reduced = mq.matches;
    const onMq = () => {
      m.current.reduced = mq.matches;
      kick();
    };
    mq.addEventListener('change', onMq);
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      if (r.width < 10 || r.height < 10) return;
      const lay = layoutFor(r.width, r.height, list.length);
      m.current.L = lay;
      if (m.current.S.prints.length !== list.length) {
        m.current.S = restState(list.length, m.current.open);
      }
      setL(lay);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      mq.removeEventListener('change', onMq);
      cancelAnimationFrame(m.current.raf);
      m.current.raf = 0;
    };
  }, [list.length, kick]);

  React.useLayoutEffect(() => {
    const el = rootRef.current;
    if (el && (!m.current.L || m.current.L.n !== list.length)) {
      const r = el.getBoundingClientRect();
      if (r.width >= 10 && r.height >= 10) {
        const lay = layoutFor(r.width, r.height, list.length);
        m.current.L = lay;
        if (m.current.S.prints.length !== list.length) {
          m.current.S = restState(list.length, m.current.open);
        }
        setL(lay);
      }
    }
    paint();
  }, [L, list.length, paint]);

  const toggle = React.useCallback(
    (next?: boolean) => {
      const s = m.current;
      const to = next === undefined ? !s.open : next;
      if (to && list.length === 0) return;
      if (to === s.open) return;
      s.open = to;
      if (to) s.hover = 0;
      setOpen(to);
      if (onOpenChange) onOpenChange(to);
      kick();
    },
    [kick, list.length, onOpenChange]
  );

  React.useEffect(() => {
    if (typeof controlledOpen === 'boolean' && controlledOpen !== m.current.open) {
      if (controlledOpen && list.length === 0) return;
      toggle(controlledOpen);
    }
  }, [controlledOpen, list.length, toggle]);

  React.useEffect(() => {
    if (!open || !closeOnEscape) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, closeOnEscape, toggle]);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = m.current;
    if (e.pointerType !== 'mouse' || s.reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    s.mx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    s.my = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    kick();
  };
  const onPointerLeave = () => {
    const s = m.current;
    s.mx = s.my = 0;
    s.hover = 0;
    kick();
  };
  const onHover = (v: number) => (e: React.PointerEvent) => {
    const s = m.current;
    if (e.pointerType !== 'mouse' || s.reduced) return;
    s.hover = s.open ? 0 : v;
    kick();
  };

  const fw = L ? L.fw : 0;
  const fh = L ? L.fh : 0;
  const pw = L ? L.pw : 0;
  const ph = L ? L.ph : 0;
  const qPx = L ? Math.max(10.8, Math.min(13.8, pw * 0.047)) : 11.5;
  const mPx = L ? Math.max(7, Math.round(pw * 0.045)) : 8;
  const approxHeaderFooter = L?.compact ? 114 : 138;
  const qLines = L
    ? Math.max(4, Math.min(16, Math.floor((ph - mPx * 2 - approxHeaderFooter) / (qPx * 1.42))))
    : 10;
  const vars = {
    '--ffl-bg': background,
    '--ffl-tint': tint,
    '--ffl-paper': paper,
    '--ffl-t': (L ? Math.max(11, Math.min(20, fw * 0.036)) : 12).toFixed(2) + 'px',
    '--ffl-s': (L ? Math.max(7.5, Math.min(11, fw * 0.02)) : 8).toFixed(2) + 'px',
    '--ffl-c': (L ? Math.max(10, Math.min(13, pw * 0.048)) : 11).toFixed(2) + 'px',
    '--ffl-q': qPx.toFixed(2) + 'px',
    '--ffl-m': mPx + 'px',
    '--ffl-qlines': String(qLines),
    '--ffl-lx': '50%',
    '--ffl-ly': '38%',
    '--ffl-fl': '0',
  } as React.CSSProperties;
  const pcH = fh * 0.17;
  const bcW = L ? L.bcW : 0;

  return (
    <div
      ref={rootRef}
      className={'ffl-root' + (open ? ' ffl-open' : '') + (className ? ' ' + className : '')}
      style={{ ...vars, height, minHeight: height === '100%' ? 0 : height }}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      <div className="ffl-glow" aria-hidden="true" />
      <div className="ffl-rig" style={{ visibility: L ? 'visible' : 'hidden' }}>
        <div
          ref={shellRef}
          className="ffl-shell"
          style={{ width: fw, height: fh }}
          onClick={() => toggle()}
          onPointerEnter={onHover(1)}
          onPointerLeave={onHover(0)}
        >
          <div className="ffl-back" aria-hidden="true" />
          {L && !L.compact ? <div className="ffl-tab" aria-hidden="true" /> : null}
          {PAPER.map((k, i) => (
            <div
              key={i}
              className={'ffl-paper' + (i === PAPER.length - 1 ? ' ffl-ruled' : '')}
              aria-hidden="true"
              style={{
                left: ((0.5 + k.dx - k.w / 2) * 100).toFixed(2) + '%',
                top: ((0.5 + k.dy - k.h / 2) * 100).toFixed(2) + '%',
                width: (k.w * 100).toFixed(2) + '%',
                height: (k.h * 100).toFixed(2) + '%',
                transform: 'rotate(' + k.r + 'deg)',
              }}
            />
          ))}
          {list.map((sh, i) => {
            const isSelected = selectedIndex === i;
            const kickerClass =
              sh.tone === 'problem'
                ? 'ffl-clause-kicker ffl-clause-kicker-problem'
                : sh.tone === 'related'
                  ? 'ffl-clause-kicker ffl-clause-kicker-related'
                  : sh.tone === 'review'
                    ? 'ffl-clause-kicker ffl-clause-kicker-review'
                    : sh.tone === 'missing'
                      ? 'ffl-clause-kicker ffl-clause-kicker-missing'
                      : 'ffl-clause-kicker';
            const verdictClass =
              sh.tone === 'verified'
                ? 'ffl-verdict-pill ffl-verdict-verified'
                : sh.tone === 'missing'
                  ? 'ffl-verdict-pill ffl-verdict-missing'
                  : 'ffl-verdict-pill ffl-verdict-review';
            return (
              <div
                key={i}
                ref={(el) => {
                  sheetRefs.current[i] = el;
                }}
                className={'ffl-sheet' + (isSelected ? ' ffl-sheet-active' : '')}
                style={{ width: pw, height: L ? L.ph : 0 }}
                role={onSheetClick && open ? 'button' : 'group'}
                tabIndex={onSheetClick && open ? 0 : undefined}
                aria-label={(sh.code ? sh.code + ': ' : '') + sh.title}
                aria-hidden={!open}
                onKeyDown={(e) => {
                  if (m.current.open && onSheetClick && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    e.stopPropagation();
                    onSheetClick(sh, i);
                  }
                }}
                onClick={(e) => {
                  if (m.current.open) {
                    e.stopPropagation();
                    onSheetClick?.(sh, i);
                  }
                }}
              >
                <div className="ffl-in">
                  {sh.clauseQuote || !sh.image ? (
                    <div className="ffl-clause-pane">
                      <div className="flex flex-col gap-1">
                        <span className={kickerClass}>
                          {sh.statusKicker || 'Exact Verbatim Clause'}
                        </span>
                        {sh.verdictBadge && <span className={verdictClass}>{sh.verdictBadge}</span>}
                      </div>
                      <blockquote className="ffl-clause-quote">
                        {sh.clauseQuote || sh.detail || sh.title}
                      </blockquote>
                      {sh.actionLabel && (
                        <button
                          type="button"
                          className="ffl-clause-action"
                          tabIndex={open ? 0 : -1}
                          onClick={(e) => {
                            if (m.current.open) {
                              e.stopPropagation();
                              if (onActionClick) {
                                onActionClick(sh, i);
                              } else {
                                onSheetClick?.(sh, i);
                              }
                            }
                          }}
                        >
                          {sh.actionLabel}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="ffl-photo">
                      <img
                        src={sh.image}
                        alt={sh.alt || sh.title}
                        width={502}
                        height={759}
                        decoding="async"
                        draggable={false}
                        style={{ maxWidth: 'none' }}
                      />
                    </div>
                  )}
                  <div className="ffl-cap">
                    <span className="ffl-name">{sh.title}</span>
                    {sh.code ? <span className="ffl-code">{sh.code}</span> : <span />}
                    {sh.detail ? <span className="ffl-det">{sh.detail}</span> : null}
                  </div>
                </div>
              </div>
            );
          })}
          <div
            ref={coverRef}
            className="ffl-cover"
            style={{ left: SPINE * 100 + '%', transformOrigin: '0 50%' }}
          >
            <div className="ffl-sheen" aria-hidden="true" />
            <div ref={faceRef} className="ffl-face">
              <div className="ffl-head">
                <h2 className="ffl-title">{title}</h2>
                {subtitle ? <p>{subtitle}</p> : null}
                {line ? <p>{line}</p> : null}
              </div>
              <div className="ffl-foot">
                {footer ? <p>{footer}</p> : <span />}
                {wordmark ? (
                  <svg className="ffl-mark" viewBox="0 0 300 84" role="img" aria-label={wordmark}>
                    <defs>
                      <linearGradient id={uid + 'c'} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#ffffff" />
                        <stop offset=".42" stopColor="#C5BFA8" />
                        <stop offset=".56" stopColor="#F5F2E9" />
                        <stop offset="1" stopColor="#C5BFA8" />
                      </linearGradient>
                      <filter
                        id={uid + 'f'}
                        x="-8%"
                        y="-30%"
                        width="116%"
                        height="160%"
                        colorInterpolationFilters="sRGB"
                      >
                        <feTurbulence
                          type="fractalNoise"
                          baseFrequency="0.016 0.03"
                          numOctaves="2"
                          seed="4"
                          result="n"
                        />
                        <feDisplacementMap
                          in="SourceGraphic"
                          in2="n"
                          scale="24"
                          xChannelSelector="R"
                          yChannelSelector="G"
                          result="d"
                        />
                        <feGaussianBlur in="d" stdDeviation="1.5" result="b" />
                        <feColorMatrix
                          in="b"
                          type="matrix"
                          values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6"
                          result="goo"
                        />
                        <feGaussianBlur in="goo" stdDeviation="1.6" result="h" />
                        <feSpecularLighting
                          in="h"
                          surfaceScale="4"
                          specularConstant="1.25"
                          specularExponent="18"
                          lightingColor="#ffffff"
                          result="s"
                        >
                          <feDistantLight ref={lightRef} azimuth="235" elevation="44" />
                        </feSpecularLighting>
                        <feComposite in="s" in2="goo" operator="in" result="sp" />
                        <feComposite
                          in="goo"
                          in2="sp"
                          operator="arithmetic"
                          k1="0"
                          k2="0.78"
                          k3="0.7"
                          k4="0"
                        />
                      </filter>
                    </defs>
                    <text
                      x="150"
                      y="60"
                      textAnchor="middle"
                      textLength="270"
                      lengthAdjust="spacingAndGlyphs"
                      fontFamily="'Arial Black','Helvetica Neue',Impact,system-ui,sans-serif"
                      fontWeight="900"
                      fontStyle="italic"
                      fontSize="60"
                      fill="none"
                      stroke={'url(#' + uid + 'c)'}
                      strokeWidth="4.6"
                      strokeLinejoin="round"
                      filter={'url(#' + uid + 'f)'}
                    >
                      {wordmark}
                    </text>
                  </svg>
                ) : null}
              </div>
              <svg
                className="ffl-pclip"
                viewBox="0 0 24 94"
                width={pcH * (24 / 94)}
                height={pcH}
                style={{ top: -pcH * 0.13 }}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    ref={gradRef}
                    id={uid + 'p'}
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="0"
                    gradientTransform="rotate(18 .5 .5)"
                  >
                    <stop offset="0" stopColor="#C5BFA8" />
                    <stop offset=".3" stopColor="#F5F2E9" />
                    <stop offset=".5" stopColor="#C5BFA8" />
                    <stop offset=".72" stopColor="#F5F2E9" />
                    <stop offset="1" stopColor="#C5BFA8" />
                  </linearGradient>
                </defs>
                <path
                  d="M9 26V72a4.5 4.5 0 0 0 9 0V12a8 8 0 0 0-16 0V80a10 10 0 0 0 20 0V30"
                  fill="none"
                  stroke={'url(#' + uid + 'p)'}
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
          <div className="ffl-spine" style={{ width: SPINE * 100 + '%' }} aria-hidden="true" />
          <svg
            ref={bclipRef}
            className="ffl-bclip"
            viewBox="0 0 120 64"
            width={bcW}
            height={bcW * (64 / 120)}
            style={{
              marginLeft: fw - bcW * (104 / 120),
              marginTop: fh * 0.415 - bcW * (32 / 120),
              transformOrigin: '80% 50%',
            }}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={uid + 'w'} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#F5F2E9" />
                <stop offset=".5" stopColor="#C5BFA8" />
                <stop offset="1" stopColor="#E6E1D3" />
              </linearGradient>
              <linearGradient id={uid + 'b'} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#383F25" />
                <stop offset=".35" stopColor="#14170D" />
                <stop offset="1" stopColor="#383F25" />
              </linearGradient>
              <linearGradient id={uid + 'g'} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
                <stop offset=".5" stopColor="#ffffff" stopOpacity=".5" />
                <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
              <clipPath id={uid + 'k'}>
                <path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" />
              </clipPath>
            </defs>
            <path
              d="M80 15C60 19 46 27 31 23.5a9 9 0 1 0 0 17C46 37 60 45 80 49"
              fill="none"
              stroke={'url(#' + uid + 'w)'}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path d="M76 5h30a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H76z" fill={'url(#' + uid + 'b)'} />
            <g clipPath={'url(#' + uid + 'k)'}>
              <rect ref={glossRef} x="86" y="5" width="9" height="54" fill={'url(#' + uid + 'g)'} />
            </g>
            <path d="M76 5v54" stroke="#383F25" strokeWidth="1.4" />
          </svg>
        </div>
      </div>
      <button
        type="button"
        className="ffl-hint"
        style={{ bottom: L ? L.vp : 18, height: HINT_H, opacity: list.length === 0 ? 0.72 : undefined }}
        aria-expanded={open}
        disabled={list.length === 0}
        onClick={() => toggle()}
      >
        <i aria-hidden="true" />
        {list.length === 0 ? loadingLabel || 'Analysing...' : open ? closeLabel : openLabel}
      </button>
    </div>
  );
}

export default FrostedFolderLookbook;

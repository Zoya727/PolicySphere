import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  HelpCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface StatusBadgeProps {
  label: string;
}

export function StatusBadge({ label }: StatusBadgeProps) {
  const lower = label.toLowerCase();

  // Light Blue — Compliant / Verified / Answered from Policy / Official / Approved
  if (
    lower === 'compliant' ||
    lower === 'verified' ||
    lower === 'answered from policy' ||
    lower.includes('verified match') ||
    lower.includes('verified abstention') ||
    lower.includes('verified policy') ||
    lower.includes('verified source') ||
    lower.includes('confirmed') ||
    lower.includes('official') ||
    lower.includes('approved') ||
    lower.includes('verified & replied') ||
    lower.includes('completed') ||
    lower === 'covered' ||
    lower === 'production' ||
    lower.includes('auto-synced')
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#F2AE1C] bg-[#14170D] px-3 py-1 text-[13px] font-semibold text-[#FDE68A] whitespace-nowrap shrink-0">
        <ShieldCheck className="h-3.5 w-3.5 text-[#F2AE1C] shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  // Red — Action Needed / Not in Policy / Missing / Not Found / High
  if (
    lower === 'action needed' ||
    lower === 'not in policy' ||
    lower.includes('missing') ||
    lower.includes('needs attention') ||
    lower.includes('not found') ||
    lower.includes('rejected') ||
    lower.includes('overdue') ||
    lower === 'high'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#C83A2E] bg-[#14170D] px-3 py-1 text-[13px] font-semibold text-[#FDB4A6] whitespace-nowrap shrink-0">
        <FileWarning className="h-3.5 w-3.5 text-[#C83A2E] shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }

  // Ivory — Sent for Faculty Review / Needs Review / AI Draft / Pending / Medium
  if (
    lower.includes('sent for faculty review') ||
    lower.includes('ai draft') ||
    lower.includes('draft') ||
    lower.includes('ai-generated') ||
    lower.includes('human review') ||
    lower.includes('needs human confirmation') ||
    lower.includes('pending') ||
    lower.includes('escalated') ||
    lower.includes('auto-flagged') ||
    lower.includes('changes requested') ||
    lower.includes('under review') ||
    lower.includes('needs review') ||
    lower.includes('in progress') ||
    lower.includes('review due') ||
    lower === 'medium'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#F5F2E9]/55 bg-[#14170D] px-3 py-1 text-[13px] font-semibold text-[#F5F2E9] whitespace-nowrap shrink-0">
        {lower.includes('ai') || lower.includes('draft') ? (
          <Sparkles className="h-3.5 w-3.5 text-[#F2AE1C] shrink-0" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5 text-[#C83A2E] shrink-0" aria-hidden="true" />
        )}
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#6E7748] bg-[#14170D] px-3 py-1 text-[13px] font-semibold text-[#E6E1D3] whitespace-nowrap shrink-0">
      {lower.includes('active') ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-[#F2AE1C] shrink-0" aria-hidden="true" />
      ) : (
        <HelpCircle className="h-3.5 w-3.5 text-[#D2CCB8]" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

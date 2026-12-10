import { useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, Flag, Inbox } from 'lucide-react';
import { updateTicket } from '../api/client';
import { formatLineRange } from '../lib/lineNumbers';
import type { Citation, ClarificationTicket, Institution, UserRole } from '../types/policy';

interface QueueAuditWorkspaceViewProps {
  institution: Institution;
  role: UserRole;
  userName: string;
  tickets: ClarificationTicket[];
  onTicketUpdated: (ticket: ClarificationTicket) => void;
  onJumpToCitation: (citation: Citation) => void;
}

function getFlagReason(ticket: ClarificationTicket): string {
  const lowerReason = (ticket.triageReason || '').toLowerCase();
  const lowerDraft = (ticket.aiDraftAnswer || '').toLowerCase();
  if (
    ticket.citations.length === 0 ||
    lowerReason.includes('not found') ||
    lowerReason.includes('not covered') ||
    lowerDraft.includes('not covered in the available institutional policy documents')
  ) {
    return 'Rule not found in uploaded policies';
  }
  return 'Exception requires faculty approval';
}

const TICKET_FILTER_TABS: Array<{
  value: 'All' | ClarificationTicket['status'];
  label: string;
}> = [
  { value: 'All', label: 'All' },
  { value: 'Pending Faculty Review', label: 'Pending Review' },
  { value: 'Escalated to Admin', label: 'Escalated' },
  { value: 'Verified & Replied', label: 'Resolved' },
];

export function QueueAuditWorkspaceView({
  institution,
  role,
  userName,
  tickets,
  onTicketUpdated,
  onJumpToCitation,
}: QueueAuditWorkspaceViewProps) {
  const [ticketFilter, setTicketFilter] = useState<'All' | ClarificationTicket['status']>('All');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState('');

  const filteredTickets = useMemo(
    () => tickets.filter((t) => (ticketFilter === 'All' ? true : t.status === ticketFilter)),
    [tickets, ticketFilter]
  );

  const canReview =
    role === 'Faculty' ||
    role === 'Department Head' ||
    role === 'Administrator' ||
    role === 'Management';

  async function handleTicketAction(
    ticket: ClarificationTicket,
    action: 'approve_reply' | 'escalate' | 'resolve'
  ) {
    setTicketError('');
    const customReply = (replyDrafts[ticket.id] ?? ticket.facultyReply ?? '').trim();

    let nextStatus: ClarificationTicket['status'] = 'Verified & Replied';
    let finalReply = customReply;

    if (action === 'escalate') {
      nextStatus = 'Escalated to Admin';
      finalReply =
        customReply ||
        `Escalated by ${userName} (${role}) for Administration & Academic Council ruling.`;
    } else if (action === 'approve_reply') {
      nextStatus = 'Verified & Replied';
      finalReply =
        customReply ||
        `Approved & confirmed by ${userName} (${role}) in accordance with ${institution.shortCode} policy guidelines.`;
    } else {
      nextStatus = 'Verified & Replied';
      finalReply =
        customReply || `Marked resolved by ${userName} (${role}) after institutional verification.`;
    }

    setSavingId(ticket.id);
    try {
      const updated = await updateTicket(ticket.id, {
        institutionId: institution.id,
        status: nextStatus,
        facultyReply: finalReply,
        reviewedBy: userName,
        reviewedRole: role,
      });
      onTicketUpdated(updated);
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Failed to update triage ticket.');
    } finally {
      setSavingId(null);
    }
  }

  const openCount = tickets.filter((t) => t.status !== 'Verified & Replied').length;

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <section className="rounded-xl border-2 border-[#14170D] bg-olive-panel p-6 shadow-offset-ink flex flex-wrap items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <p className="inline-block rounded bg-[#14170D] px-2.5 py-0.5 font-mono text-[12.5px] font-semibold uppercase tracking-wider text-[#F2AE1C]">
            {institution.shortCode} · {openCount} Open Review{openCount === 1 ? '' : 's'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl text-[#14170D] uppercase tracking-wide">
            Faculty Triage Queue
          </h1>
          <p className="text-[15px] font-medium leading-[1.6] text-[#14170D]/90">
            Review flagged campus exceptions or missing policy rules and resolve them with one-click
            faculty actions.
          </p>
        </div>
      </section>

      {/* Faculty Triage Queue Cards */}
      <section aria-label="Faculty Triage Queue" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Inbox className="h-5 w-5 text-[#14170D]" aria-hidden="true" />
            <h2 className="font-display text-3xl text-[#14170D] uppercase tracking-wide">
              Open &amp; Reviewed Cases ({filteredTickets.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {TICKET_FILTER_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setTicketFilter(tab.value)}
                className={`rounded-lg px-3.5 py-2 text-[13.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  ticketFilter === tab.value
                    ? 'bg-[#F2AE1C] text-[#14170D] border-2 border-[#14170D]'
                    : 'border border-[#14170D] bg-[#14170D] text-[#E6E1D3] hover:border-[#F2AE1C]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {!canReview && (
          <div className="rounded-lg border-2 border-[#14170D] bg-[#14170D] px-4 py-3 text-[14.5px] text-[#F5F2E9]">
            Viewing as <span className="font-bold text-[#F2AE1C]">Student</span>. Switch to{' '}
            <span className="font-bold">Faculty</span>,{' '}
            <span className="font-bold">Department Head</span>, or{' '}
            <span className="font-bold">Administrator</span> in the left rail to approve, escalate,
            or resolve tickets.
          </div>
        )}

        {ticketError && (
          <div
            role="alert"
            className="rounded-lg border-2 border-[#C83A2E] bg-[#14170D] px-4 py-3 text-[15px] text-[#FDB4A6]"
          >
            {ticketError}
          </div>
        )}

        {filteredTickets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#475030] bg-[#14170D] p-10 text-center space-y-2">
            <p className="text-[17px] font-semibold text-[#F5F2E9]">
              No tickets in this queue filter
            </p>
            <p className="text-[15px] text-[#D2CCB8]">
              Questions not covered in uploaded policies or exceptions needing faculty approval
              appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {filteredTickets.map((ticket) => {
              const flagReason = getFlagReason(ticket);
              const isResolved = ticket.status === 'Verified & Replied';
              const shadowClass = isResolved
                ? 'shadow-offset-blue'
                : flagReason.startsWith('Rule not found')
                  ? 'shadow-offset-crimson'
                  : 'shadow-offset-blue';

              return (
                <article
                  key={ticket.id}
                  data-testid={`ticket-row-${ticket.id}`}
                  className={`cream-card ${shadowClass} rounded-xl p-5 flex flex-col justify-between gap-4`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-[#14170D]">
                        {ticket.studentName}
                      </span>
                      <span
                        className={`rounded border border-[#14170D] px-2.5 py-0.5 text-[12.5px] font-bold whitespace-nowrap shrink-0 ${
                          isResolved
                            ? 'bg-[#F2AE1C] text-[#14170D]'
                            : ticket.status === 'Escalated to Admin'
                              ? 'bg-[#C83A2E] text-[#F5F2E9]'
                              : 'bg-[#14170D] text-[#F5F2E9]'
                        }`}
                      >
                        {isResolved
                          ? 'Resolved'
                          : ticket.status === 'Escalated to Admin'
                            ? 'Escalated'
                            : 'Pending Review'}
                      </span>
                    </div>

                    <h3 className="text-[17px] font-bold leading-snug text-[#14170D]">
                      {ticket.question}
                    </h3>

                    <div className="rounded-lg border border-[#14170D]/20 bg-white/80 px-3.5 py-2.5 text-[14px] font-semibold text-[#14170D]">
                      <span className="font-mono text-[12px] uppercase tracking-wider text-[#464239] block">
                        Flag Reason
                      </span>
                      <span>{flagReason}</span>
                    </div>

                    {ticket.citations[0] && (
                      <button
                        type="button"
                        onClick={() => onJumpToCitation(ticket.citations[0])}
                        className="inline-flex items-center gap-1.5 text-[13.5px] font-bold text-[#14170D] underline decoration-[#14170D]/40 underline-offset-4 hover:text-[#C83A2E] cursor-pointer"
                      >
                        <span>
                          View Related Source: {ticket.citations[0].documentTitle} · p.
                          {ticket.citations[0].pageNumber} ·{' '}
                          {formatLineRange(
                            ticket.citations[0].lineStart,
                            ticket.citations[0].lineEnd
                          )}
                        </span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    )}

                    <div>
                      <label
                        htmlFor={`triage-reply-${ticket.id}`}
                        className="mb-1 block text-[13px] font-bold text-[#464239]"
                      >
                        Official Reply / Decision Note
                      </label>
                      <textarea
                        id={`triage-reply-${ticket.id}`}
                        rows={2}
                        disabled={!canReview}
                        value={replyDrafts[ticket.id] ?? ticket.facultyReply}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [ticket.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional custom reply (leave blank for instant standard confirmation)..."
                        className="w-full rounded-lg border border-[#14170D]/25 bg-white px-3 py-2 text-[14.5px] text-[#14170D] placeholder:text-[#6E6550] focus:border-[#14170D] focus:outline-none disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#14170D]/15 pt-3">
                    <span className="font-mono text-[12.5px] text-[#464239] tabular-nums">
                      {new Date(ticket.createdAt).toLocaleDateString()} · {ticket.department}
                    </span>

                    {canReview && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={savingId === ticket.id}
                          onClick={() => void handleTicketAction(ticket, 'approve_reply')}
                          className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14170D] bg-[#F2AE1C] px-3 py-1.5 text-[13px] font-bold text-[#14170D] hover:bg-[#F8C446] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Approve &amp; Reply</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingId === ticket.id}
                          onClick={() => void handleTicketAction(ticket, 'escalate')}
                          className="inline-flex items-center gap-1 rounded-lg border-2 border-[#14170D] bg-[#C83A2E] px-3 py-1.5 text-[13px] font-bold text-[#F5F2E9] hover:bg-[#A82E24] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Escalate</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingId === ticket.id}
                          onClick={() => void handleTicketAction(ticket, 'resolve')}
                          className="rounded-lg border-2 border-[#14170D] bg-[#14170D] px-3 py-1.5 text-[13px] font-bold text-[#F5F2E9] hover:bg-[#2C331E] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { isTicket } from "@/components/requests/category";
import { DecisionPanel } from "@/components/requests/DecisionPanel";
import { allowedActionsFor, slaStatusFor, stageLabel, stageOf, stageTone, statusTone } from "@/components/requests/workflow";
import { WorkflowPanel } from "@/components/requests/WorkflowPanel";
import { Badge } from "@/components/ui/Badge";
import { DateText } from "@/components/ui/DateText";
import { DetailList } from "@/components/ui/DetailList";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { useAuth } from "@/providers/AuthProvider";
import type { IrrigationRequest, WorkflowEvent } from "@/types/domain";

export default function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const q = useItemQuery<IrrigationRequest & { scheme: { id: string; name: string; code: string } | null; events?: WorkflowEvent[] }>(
    `/irrigation-requests/${encodeURIComponent(id)}`,
    true,
    STALE_TIMES.list,
  );

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-48 w-full" />;

  const r = q.data;
  const ticket = isTicket(r);
  const stage = stageOf(r);
  const sla = slaStatusFor(r);
  const actions = allowedActionsFor(profile, r);

  const items: [string, React.ReactNode][] = [
    ["Type", <Badge key="k" tone={ticket ? "info" : "neutral"}>{ticket ? "Electricity ticket" : "Water request"}</Badge>],
    ["Stage", <Badge key="st" tone={stageTone(stage)}>{stageLabel(stage)}</Badge>],
    ["Farmer-visible status", <Badge key="s" tone={statusTone(r.status)}>{r.status}</Badge>],
    ["Scheme", r.scheme?.name ? `${r.scheme.name} (${r.scheme.code})` : "—"],
    ["District", r.location?.district],
  ];

  if (r.location?.village || r.location?.block || r.location?.address) {
    items.push(["Location", [r.location?.address, r.location?.village, r.location?.block].filter(Boolean).join(", ")]);
  }

  if (ticket) {
    items.push(["Issue type", r.crop_stage], ["Subject", r.crop_name], ["Description", r.appeal_details ?? r.notes]);
  } else {
    items.push(
      ["Crop stage", r.crop_stage],
      ["Requested duration", `${fmtNum(r.requested_hours)} h`],
      ["Estimated volume", `${fmtNum(r.estimated_volume_litres)} L`],
      ["Farmer notes", r.notes],
    );
  }

  items.push(["Urgency", r.urgency], ["Submitted", <DateText key="sub" iso={r.submitted_at} />]);
  if ((r.escalation_level ?? 0) > 0) items.push(["Escalation", `Level ${r.escalation_level}`]);
  items.push(["Reviewed by", r.officer_name], ["Reviewed at", <DateText key="rev" iso={r.reviewed_at} />]);
  if (!ticket) {
    items.push(["Allocated", r.allocated_hours === null ? "—" : `${fmtNum(r.allocated_hours)} h / ${fmtNum(r.allocated_volume_litres)} L`]);
  }
  items.push(["Decision remarks", r.decision_reason]);
  if (r.review_note) items.push(["Review note", r.review_note]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${ticket ? "Ticket" : "Request"} ${r.id}`}
        description={`${r.crop_name} · ${r.farmer_name}`}
        actions={
          <div className="flex items-center gap-3">
            <StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />
            <Link href="/irrigation-requests" className="text-sm font-medium text-brand hover:underline">
              ← Back to queue
            </Link>
          </div>
        }
      />

      {(sla.l1 || sla.l2) && (
        <div className="flex flex-wrap gap-3 rounded-xl border border-line bg-white px-4 py-3 text-xs">
          <span className="font-semibold text-ink">Open SLA timers:</span>
          {sla.l1 && (
            <span className={cn("font-medium", sla.l1.overdue ? "text-danger" : "text-muted")}>
              L1 (5 h → DM): {sla.l1.text}
            </span>
          )}
          {sla.l2 && (
            <span className={cn("font-medium", sla.l2.overdue ? "text-danger" : "text-muted")}>
              L2 (48 h → DM + Super Admin): {sla.l2.text}
            </span>
          )}
        </div>
      )}

      <div className="rounded-xl border border-line bg-white p-5">
        <DetailList items={items} />
      </div>

      <WorkflowPanel request={r} events={r.events ?? []} />
      {actions.canDecide && <DecisionPanel request={r} />}
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { CopyReference, EmptyState, ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES } from "@/hooks/useApi";
import { useSchemes } from "@/hooks/useSchemes";
import { apiFetch } from "@/lib/api-client";
import { isConflictError, mapApiError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { SavedScheduleSlot, SchedulerProposal, SchedulerSlot } from "@/types/domain";

const DAY_START = 6 * 60; // 06:00 = 360
const DAY_END = 22 * 60; // 22:00 = 1320
const DAY_SPAN = DAY_END - DAY_START; // 960 minutes
const HOURS = [6, 8, 10, 12, 14, 16, 18, 20, 22] as const;

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

const REASONS: Record<string, string> = {
  NO_PUMP_AVAILABLE: "No pump available",
  EXCEEDS_DAY_WINDOW: "Does not fit in 06:00–22:00 window",
  INVALID_HOURS: "No positive allocated hours",
};

function GanttTimeline({
  pumps,
  slots,
  pumpName,
}: {
  pumps: { id: string; name: string }[];
  slots: SchedulerSlot[];
  pumpName: (id: string) => string;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white p-4">
      <div className="min-w-[680px] space-y-3">
        <div className="grid grid-cols-[160px_1fr] items-end gap-3 border-b border-line pb-2 text-[11px] text-muted">
          <span className="font-semibold uppercase tracking-wide">Pump</span>
          <div className="relative h-5">
            {HOURS.map((h) => {
              const left = ((h * 60 - DAY_START) / DAY_SPAN) * 100;
              return (
                <span key={h} style={{ left: `${left}%` }} className="absolute -translate-x-1/2">
                  {String(h).padStart(2, "0")}:00
                </span>
              );
            })}
          </div>
        </div>

        {pumps.map((pump) => {
          const pumpSlots = slots.filter((s) => s.pumpId === pump.id);
          return (
            <div key={pump.id} className="grid grid-cols-[160px_1fr] items-center gap-3">
              <div className="truncate text-sm font-medium text-ink" title={pumpName(pump.id)}>
                {pumpName(pump.id)}
              </div>
              <div className="relative h-10 rounded-lg border border-line bg-surface">
                {HOURS.slice(1, -1).map((h) => {
                  const left = ((h * 60 - DAY_START) / DAY_SPAN) * 100;
                  return <span key={h} style={{ left: `${left}%` }} className="absolute inset-y-0 w-px bg-line" aria-hidden />;
                })}
                {pumpSlots.map((slot) => {
                  const clampedStart = Math.max(DAY_START, slot.startMinute);
                  const clampedEnd = Math.min(DAY_END, slot.endMinute);
                  const leftPct = ((clampedStart - DAY_START) / DAY_SPAN) * 100;
                  const widthPct = Math.max(2, ((clampedEnd - clampedStart) / DAY_SPAN) * 100);
                  return (
                    <Link
                      key={slot.requestId}
                      href={`/irrigation-requests/${encodeURIComponent(slot.requestId)}`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      title={`Request ${slot.requestId}: ${hhmm(slot.startMinute)}–${hhmm(slot.endMinute)} IST`}
                      className="absolute inset-y-1 flex items-center overflow-hidden rounded-md bg-brand px-2 text-xs font-medium text-white shadow-xs transition hover:bg-forest focus:outline-none focus-visible:ring-2 focus-visible:ring-navy"
                    >
                      <span className="truncate">
                        {slot.requestId} ({hhmm(slot.startMinute)}–{hhmm(slot.endMinute)})
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SchedulerContent() {
  const router = useRouter();
  const search = useSearchParams();
  const { profile } = useAuth();
  const qc = useQueryClient();
  const schemes = useSchemes();

  const schemeId = search.get("schemeId") ?? "";
  const date = search.get("date") ?? new Date().toISOString().slice(0, 10);
  const [notice, setNotice] = useState<string | null>(null);

  function updateQuery(patch: Record<string, string | undefined>) {
    const qs = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) qs.delete(k);
      else qs.set(k, v);
    }
    const s = qs.toString();
    router.replace(s ? `/scheduler?${s}` : "/scheduler");
    setNotice(null);
  }

  const base = `/scheduler/schemes/${encodeURIComponent(schemeId)}`;
  const proposal = useQuery({
    queryKey: [base, "proposal", date],
    enabled: Boolean(schemeId && date),
    staleTime: STALE_TIMES.list,
    queryFn: async () => (await apiFetch<SchedulerProposal>(`${base}/proposal?date=${date}`)).data,
  });
  const saved = useQuery({
    queryKey: [base, "schedule", date],
    enabled: Boolean(schemeId && date),
    staleTime: STALE_TIMES.list,
    queryFn: async () => (await apiFetch<SavedScheduleSlot[]>(`${base}/schedule?date=${date}`)).data,
  });

  const save = useMutation({
    mutationFn: async () =>
      (await apiFetch<{ saved: number; unscheduled: { requestId: string; reason: string }[] }>(`${base}/schedule`, {
        method: "POST",
        body: JSON.stringify({ date }),
      })).data,
    onSuccess: async (r) => {
      const msg = `Saved ${r.saved} pump slot(s) for ${date}.`;
      setNotice(msg);
      toast.success(msg);
      await qc.invalidateQueries({ queryKey: [base] });
    },
    onError: async (err) => {
      if (isConflictError(err)) {
        await qc.invalidateQueries({ queryKey: [base] });
      }
      toast.error(mapApiError(err).message);
    },
  });

  const p = proposal.data;
  const pumpName = (id: string) => p?.pumps.find((x) => x.id === id)?.name ?? id;
  const saveErr = save.error ? mapApiError(save.error) : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Smart Scheduler"
        description="Deterministic first-fit schedule placing approved water requests onto available pumps (06:00–22:00 IST) by urgency then submission time."
        actions={<StaleIndicator isFetching={proposal.isFetching || saved.isFetching} dataUpdatedAt={proposal.dataUpdatedAt} />}
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Scheme
          <Select label="Scheme" value={schemeId} onChange={(e) => updateQuery({ schemeId: e.target.value || undefined })}>
            <option value="">Select a scheme</option>
            {schemes.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        <Field label="Schedule date" type="date" value={date} onChange={(e) => updateQuery({ date: e.target.value || undefined })} />
      </div>

      {!schemeId && (
        <EmptyState
          title="Select a scheme"
          description="A proposal is computed from that scheme's approved water requests and available pumps."
        />
      )}

      {proposal.isLoading && schemeId && <Skeleton className="h-56 w-full" />}
      {proposal.error && <ErrorState error={proposal.error} onRetry={() => proposal.refetch()} />}

      {p && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {saved.data && saved.data.length > 0 ? (
                <Badge tone="success">Saved ({saved.data.length} slot(s) stored)</Badge>
              ) : (
                <Badge tone="info">Proposal — not saved</Badge>
              )}
              <span className="text-sm text-muted">
                {p.requests} approved water request(s) · {p.pumps.length} available pump(s)
              </span>
            </div>
            {can(profile, "schedules:write") && p.slots.length > 0 && (
              <Button disabled={save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? "Saving…" : "Save this schedule"}
              </Button>
            )}
          </div>

          {notice && (
            <p role="status" className="rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-sm text-success">
              {notice}
            </p>
          )}
          {saveErr && (
            <div role="alert" className="space-y-1 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
              <p>{saveErr.message}</p>
              {saveErr.showReference && saveErr.correlationId && <CopyReference correlationId={saveErr.correlationId} />}
            </div>
          )}

          {p.slots.length === 0 ? (
            <EmptyState
              title="Nothing to schedule"
              description="There are no approved water requests with allocated hours, or no pump is available."
            />
          ) : (
            <>
              <GanttTimeline pumps={p.pumps} slots={p.slots} pumpName={pumpName} />

              <div className="overflow-x-auto rounded-xl border border-line bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-surface text-xs uppercase text-muted">
                    <tr>
                      <th className="px-4 py-3">Pump</th>
                      <th className="px-4 py-3">Request</th>
                      <th className="px-4 py-3">Start (IST)</th>
                      <th className="px-4 py-3">End (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {p.slots.map((s) => (
                      <tr key={s.requestId}>
                        <td className="px-4 py-3 font-medium">{pumpName(s.pumpId)}</td>
                        <td className="px-4 py-3">
                          <Link href={`/irrigation-requests/${encodeURIComponent(s.requestId)}`} className="font-mono text-xs text-brand hover:underline">
                            {s.requestId}
                          </Link>
                        </td>
                        <td className="px-4 py-3">{hhmm(s.startMinute)}</td>
                        <td className="px-4 py-3">{hhmm(s.endMinute)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {p.unscheduled.length > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm">
              <p className="font-semibold text-[#8a5a0b] dark:text-warning">Unscheduled requests ({p.unscheduled.length})</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink">
                {p.unscheduled.map((u) => (
                  <li key={u.requestId}>
                    <Link href={`/irrigation-requests/${encodeURIComponent(u.requestId)}`} className="font-mono underline">
                      {u.requestId}
                    </Link>
                    : {REASONS[u.reason] ?? u.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {saved.data && saved.data.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-ink">Saved slots on {date}</h2>
              <GanttTimeline
                pumps={p.pumps}
                slots={saved.data.map((s) => ({
                  requestId: s.request_id,
                  pumpId: s.pump_id,
                  startMinute: s.start_minute,
                  endMinute: s.end_minute,
                }))}
                pumpName={pumpName}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default function SchedulerPage() {
  return (
    <Suspense fallback={null}>
      <SchedulerContent />
    </Suspense>
  );
}

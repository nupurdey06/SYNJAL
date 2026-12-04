"use client";

import { AlertTriangle, Check, Copy, FileQuestion, Inbox, Plug, RefreshCw, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { mapApiError } from "@/lib/errors";
import { Button } from "./Button";

function Panel({ icon: Icon, title, children, tone = "text-muted" }: { icon: LucideIcon; title: string; children?: React.ReactNode; tone?: string }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line bg-white px-6 py-10 text-center">
      <Icon size={28} className={tone} aria-hidden />
      <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function CopyReference({ correlationId }: { correlationId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-xs text-muted">
      <span>Reference:</span>
      <code className="font-mono text-ink">{correlationId}</code>
      <button
        type="button"
        aria-label="Copy reference ID"
        onClick={async () => {
          await navigator.clipboard?.writeText(correlationId).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }}
        className="rounded p-0.5 text-muted hover:text-forest focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {copied ? <Check size={12} className="text-success" aria-hidden /> : <Copy size={12} aria-hidden />}
      </button>
    </div>
  );
}

export const EmptyState = ({ title, description }: { title: string; description?: string }) => (
  <Panel icon={Inbox} title={title}>{description}</Panel>
);

export const NotFoundState = ({ title = "Not found", description = "The requested record does not exist or is outside your jurisdiction." }: { title?: string; description?: string }) => (
  <Panel icon={FileQuestion} title={title}>{description}</Panel>
);

export function ErrorState({
  message,
  error,
  correlationId,
  onRetry,
}: {
  message?: string;
  error?: unknown;
  correlationId?: string;
  onRetry?: () => void;
}) {
  const mapped = error ? mapApiError(error, message) : null;
  const text = mapped?.message ?? message ?? "Request failed";
  const refId = correlationId ?? (mapped?.showReference ? mapped.correlationId : undefined);
  if (mapped?.statusCode === 404) {
    return <NotFoundState />;
  }
  return (
    <div role="alert">
      <Panel icon={AlertTriangle} title="Something went wrong" tone="text-danger">
        <p>{text}</p>
        {refId && <div className="mt-3 flex justify-center"><CopyReference correlationId={refId} /></div>}
        {onRetry && <Button variant="secondary" className="mt-4" onClick={onRetry}>Try again</Button>}
      </Panel>
    </div>
  );
}

export function StaleIndicator({ isFetching, dataUpdatedAt }: { isFetching: boolean; dataUpdatedAt?: number }) {
  if (!isFetching && !dataUpdatedAt) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" aria-live="polite">
      <RefreshCw size={12} className={isFetching ? "animate-spin text-brand" : undefined} aria-hidden />
      {isFetching
        ? "Refreshing…"
        : dataUpdatedAt
          ? `Updated ${new Date(dataUpdatedAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false })} IST`
          : null}
    </span>
  );
}

/** For modules whose backend endpoint or integration does not exist yet. Never shows invented data. */
export const IntegrationPending = ({ title, description }: { title: string; description: string }) => (
  <Panel icon={Plug} title={title}>{description}</Panel>
);

export function FixtureBanner() {
  return (
    <p role="status" className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-medium text-[#8a5a0b] dark:text-warning">
      Development data: sample values for layout review only, not production figures.
    </p>
  );
}

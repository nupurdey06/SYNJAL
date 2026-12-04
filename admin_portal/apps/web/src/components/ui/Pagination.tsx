import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PageMeta } from "@/types/api";
import { Button } from "./Button";

export function Pagination({ meta, onPageChange }: { meta: PageMeta; onPageChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(meta.total / meta.limit));
  const from = meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.page * meta.limit, meta.total);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between pt-3 text-sm text-muted">
      <span>{from}–{to} of {meta.total}</span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" className="px-2.5 py-1.5" aria-label="Previous page" disabled={meta.page <= 1} onClick={() => onPageChange(meta.page - 1)}>
          <ChevronLeft size={16} aria-hidden />
        </Button>
        <span>Page {meta.page} of {pages}</span>
        <Button variant="secondary" className="px-2.5 py-1.5" aria-label="Next page" disabled={meta.page >= pages} onClick={() => onPageChange(meta.page + 1)}>
          <ChevronRight size={16} aria-hidden />
        </Button>
      </div>
    </nav>
  );
}

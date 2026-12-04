"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DistrictRollup } from "@/types/domain";

/** Plots the stored per-district counts as returned by the API. The table beside it carries the same numbers. */
export default function DistrictBarChart({ rows }: { rows: DistrictRollup[] }) {
  const data = rows.map((d) => ({
    name: d.name,
    "Open requests": d.openRequests,
    "Escalated L1": d.escalatedL1,
    "Escalated L2": d.escalatedL2,
  }));
  return (
    <div className="h-72 w-full" role="img" aria-label="Open and escalated requests per district">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--color-muted)" }} interval={0} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--color-muted)" }} />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--color-card)",
              borderColor: "var(--color-line)",
              color: "var(--color-ink)",
              borderRadius: "0.5rem",
              fontSize: "12px",
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar dataKey="Open requests" fill="var(--color-brand)" />
          <Bar dataKey="Escalated L1" fill="var(--color-warning)" />
          <Bar dataKey="Escalated L2" fill="var(--color-danger)" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Telemetry } from "@/types/domain";

/** Plots exactly the stored readings, oldest to newest. No smoothing, interpolation or gap filling. */
export default function TelemetryChart({ readings }: { readings: Telemetry[] }) {
  const data = [...readings].reverse().map((r) => ({
    time: new Date(r.timestamp).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }),
    "Power (kW)": r.power_kw,
    "Flow (L/s)": r.flow_rate_lps,
  }));
  return (
    <div className="h-72 w-full" role="img" aria-label="Pump power and flow rate over time">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
          <XAxis dataKey="time" tick={{ fontSize: 11, fill: "var(--color-muted)" }} minTickGap={32} />
          <YAxis tick={{ fontSize: 11, fill: "var(--color-muted)" }} />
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
          <Line type="monotone" dataKey="Power (kW)" stroke="var(--color-brand)" dot={false} strokeWidth={2} />
          <Line type="monotone" dataKey="Flow (L/s)" stroke="var(--color-info)" dot={false} strokeWidth={2} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

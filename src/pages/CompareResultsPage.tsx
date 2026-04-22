import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  BarChart3,
  Columns3,
  GitCompare,
  Layers,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { ColumnConfigurator } from "../components/config/ColumnConfigurator";
import type { ColumnConfigMap } from "../components/config/columnConfigTypes";
import type { CompareReport } from "../lib/compareApi";

type LocationState = {
  report?: CompareReport;
  error?: string;
};

export function CompareResultsPage() {
  const location = useLocation();
  const state = location.state as LocationState | null;
  const report = state?.report;
  const err = state?.error;

  const columns = useMemo(() => {
    if (!report) return [];
    if (report.schema?.common_columns?.length) return report.schema.common_columns;
    const driftCols = report.drift?.columns ? Object.keys(report.drift.columns) : [];
    return driftCols;
  }, [report]);

  const [selectedColumn, setSelectedColumn] = useState<string | null>(null);
  const [columnConfig, setColumnConfig] = useState<ColumnConfigMap>({});

  useEffect(() => {
    if (columns.length === 0) {
      setSelectedColumn(null);
      setColumnConfig({});
      return;
    }
    setColumnConfig((prev) => {
      const next: ColumnConfigMap = {};
      for (const c of columns) next[c] = prev[c] ?? { data_type: "String" };
      return next;
    });
    setSelectedColumn((prev) => (prev && columns.includes(prev) ? prev : columns[0] ?? null));
  }, [columns]);

  const driftChart = useMemo(() => {
    if (!report?.drift?.columns) return [];
    return Object.entries(report.drift.columns)
      .map(([name, v]) => ({
        name: name.length > 14 ? `${name.slice(0, 12)}…` : name,
        signal: typeof v.drift_signal === "number" ? v.drift_signal : 0,
      }))
      .sort((a, b) => b.signal - a.signal)
      .slice(0, 12);
  }, [report]);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div
        className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
      >
        <Link
          to="/compare"
          className="relative z-50 inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to compare
        </Link>

        {err ? (
          <div className="mt-10 rounded-2xl border border-red-500/30 bg-red-500/10 px-6 py-8 text-center backdrop-blur-md">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500/35 to-red-600/25">
              <GitCompare className="h-7 w-7 text-red-100" aria-hidden />
            </div>
            <h1 className="text-2xl font-bold text-white">Comparison failed</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[#E2E8F0]">{err}</p>
          </div>
        ) : !report ? (
          <div className="mt-10 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-10 text-center backdrop-blur-md">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E88E5] to-[#42A5F5] shadow-ds-glow">
              <Sparkles className="h-7 w-7 text-white" aria-hidden />
            </div>
            <h1 className="text-2xl font-bold text-white">No comparison loaded</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[#A0AEC0]">
              Run a comparison from the Compare page to see schema overlap, drift, and quality side-by-side.
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            <div className="text-center">
              <h1 className="text-[28px] font-bold tracking-tight text-white sm:text-[32px]">Compare results</h1>
              <p className="mt-2 text-[15px] text-[#A0AEC0]">
                Schema alignment, drift signals on shared columns, and adaptive quality for each source.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                icon={<GitCompare className="h-6 w-6" />}
                label="Quality A"
                value={String(Math.round(report.summary.quality_score_a))}
                sub="adaptive score"
              />
              <KpiCard
                icon={<GitCompare className="h-6 w-6" />}
                label="Quality B"
                value={String(Math.round(report.summary.quality_score_b))}
                sub="adaptive score"
              />
              <KpiCard
                icon={<TrendingUp className="h-6 w-6" />}
                label="Quality gap"
                value={String(report.summary.quality_gap)}
                sub="points"
              />
              <KpiCard
                icon={<BarChart3 className="h-6 w-6" />}
                label="Mean drift"
                value={report.summary.mean_drift_signal.toFixed(2)}
                sub="shared columns"
              />
            </div>

            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">
                <Columns3 className="h-5 w-5 text-[#42A5F5]" aria-hidden />
                Schema
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-white/[0.06] bg-black/20 p-4">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">Only in A</p>
                  <p className="mt-3 text-3xl font-bold text-white">{report.schema.only_in_a.length}</p>
                  <p className="mt-2 text-[13px] text-[#A0AEC0]">
                    {report.schema.only_in_a.length ? report.schema.only_in_a.slice(0, 5).join(", ") : "—"}
                    {report.schema.only_in_a.length > 5 ? "…" : ""}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-black/20 p-4">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">Only in B</p>
                  <p className="mt-3 text-3xl font-bold text-white">{report.schema.only_in_b.length}</p>
                  <p className="mt-2 text-[13px] text-[#A0AEC0]">
                    {report.schema.only_in_b.length ? report.schema.only_in_b.slice(0, 5).join(", ") : "—"}
                    {report.schema.only_in_b.length > 5 ? "…" : ""}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-black/20 p-4">
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">Common columns</p>
                  <p className="mt-3 text-3xl font-bold text-emerald-300">{report.schema.counts.common}</p>
                  <p className="mt-2 text-[13px] text-[#A0AEC0]">
                    {report.schema.common_columns.length
                      ? `${report.schema.common_columns.slice(0, 4).join(", ")}${
                          report.schema.common_columns.length > 4 ? "…" : ""
                        }`
                      : "—"}
                  </p>
                </div>
              </div>
            </section>

            {columns.length ? (
              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="mb-1 text-lg font-semibold text-white">Column configuration</h2>
                <p className="text-[13px] text-[#A0AEC0]">Configure data types for the compared (shared) columns.</p>
                <ColumnConfigurator
                  columns={columns}
                  selectedColumn={selectedColumn}
                  onSelectColumn={setSelectedColumn}
                  columnConfig={columnConfig}
                  onChangeColumnConfig={setColumnConfig}
                />
              </section>
            ) : null}

            {driftChart.length > 0 ? (
              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">
                  <Layers className="h-5 w-5 text-[#42A5F5]" aria-hidden />
                  Drift signal (top columns)
                </h2>
                <div className="h-[320px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={driftChart} margin={{ top: 8, right: 8, left: 0, bottom: 24 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="name" tick={{ fill: "#A0AEC0", fontSize: 11 }} interval={0} angle={-25} textAnchor="end" height={60} />
                      <YAxis tick={{ fill: "#A0AEC0", fontSize: 11 }} domain={[0, "auto"]} />
                      <Tooltip
                        contentStyle={{
                          background: "rgba(15,31,51,0.95)",
                          border: "1px solid rgba(255,255,255,0.1)",
                          borderRadius: "12px",
                        }}
                        labelStyle={{ color: "#A0AEC0" }}
                      />
                      <Bar dataKey="signal" fill="url(#barGrad)" radius={[6, 6, 0, 0]} />
                      <defs>
                        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#42A5F5" />
                          <stop offset="100%" stopColor="#1E88E5" />
                        </linearGradient>
                      </defs>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            ) : null}

            {report.insights.length > 0 ? (
              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">
                  <Sparkles className="h-5 w-5 text-[#42A5F5]" aria-hidden />
                  Insights
                </h2>
                <ul className="space-y-3 text-[15px] leading-relaxed text-[#E2E8F0]">
                  {report.insights.map((line, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#42A5F5]" aria-hidden />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="grid gap-6 lg:grid-cols-2">
              <QualitySideCard title="Source A" report={report.quality_a} />
              <QualitySideCard title="Source B" report={report.quality_b} />
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 shadow-ds-card backdrop-blur-[10px]">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E88E5]/35 to-[#42A5F5]/25 text-[#E3F2FD]">
          {icon}
        </div>
        <div>
          <p className="text-[12px] font-medium uppercase tracking-wide text-[#A0AEC0]">{label}</p>
          <p className="text-2xl font-bold text-white">{value}</p>
          {sub ? <p className="text-[12px] text-[#A0AEC0]">{sub}</p> : null}
        </div>
      </div>
    </div>
  );
}

function QualitySideCard({ title, report }: { title: string; report: CompareReport["quality_a"] }) {
  const score = report?.score?.quality_score ?? report?.summary?.quality_score;
  if (!report) return null;
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      <p className="mt-2 text-[13px] text-[#A0AEC0]">
        Rows {report.summary?.rows ?? "—"} · Columns {report.summary?.columns ?? "—"} · Score{" "}
        {score != null ? Math.round(Number(score)) : "—"}
      </p>
      {report.summary?.sample_note ? (
        <p className="mt-2 text-[12px] text-amber-200/90">{report.summary.sample_note}</p>
      ) : null}
      {report.insights?.length ? (
        <ul className="mt-4 space-y-2 text-[14px] text-[#E2E8F0]">
          {report.insights.slice(0, 5).map((line, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-[#42A5F5]" aria-hidden>
                •
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

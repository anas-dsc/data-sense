import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, BarChart3, Database, Sparkles, Table2, TrendingUp } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { TableDataPreview } from "../components/analyze/TableDataPreview";
import { ColumnConfigurator } from "../components/config/ColumnConfigurator";
import type { ColumnConfigMap } from "../components/config/columnConfigTypes";
import type { QualityReport } from "../lib/qualityApi";

export function AnalyzeResultsPage() {
  const location = useLocation();
  const state = location.state as {
    fileName?: string;
    source?: string;
    database?: string;
    table?: string;
    columns?: string[];
    rowCount?: number;
    report?: QualityReport;
  } | null;

  const report = state?.report;
  const summary = report?.summary;
  const score = report?.score?.quality_score ?? summary?.quality_score;

  const columns = useMemo(() => {
    if (report?.sample_preview?.columns?.length) return report.sample_preview.columns;
    if (state?.columns?.length) return state.columns;
    return [];
  }, [report?.sample_preview?.columns, state?.columns]);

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

  const missingBars = report?.metrics
    ? Object.entries((report.metrics as { completeness?: { per_column?: Record<string, { missing_pct?: number }> } }).completeness?.per_column ?? {})
        .map(([name, v]) => ({ name, pct: v.missing_pct ?? 0 }))
        .sort((a, b) => b.pct - a.pct)
        .slice(0, 8)
    : [];

  const outlierBars = report?.metrics
    ? Object.entries((report.metrics as { validity?: { per_column?: Record<string, { outlier_ratio?: number }> } }).validity?.per_column ?? {})
        .map(([name, v]) => ({ name, ratio: (v.outlier_ratio ?? 0) * 100 }))
        .sort((a, b) => b.ratio - a.ratio)
        .slice(0, 8)
    : [];

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div
        className="relative z-10 mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
      >
        <Link
          to="/analyze"
          className="relative z-50 inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to analysis
        </Link>

        {!report ? (
          <div className="mt-10 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-10 text-center backdrop-blur-md">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E88E5] to-[#42A5F5] shadow-ds-glow">
              <Sparkles className="h-7 w-7 text-white" aria-hidden />
            </div>
            <h1 className="text-2xl font-bold text-white">Analysis queued</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-[#A0AEC0]">
              {state?.source === "upload" && state.fileName
                ? `Processing "${state.fileName}" — run Process & Analyze from the Analyze page to generate the adaptive quality report.`
                : state?.source === "database" && state.database
                  ? state.table
                    ? `Ready to analyze table "${state.table}" on ${state.database}${
                        state.rowCount != null ? ` (${state.rowCount} preview rows)` : ""
                      }.`
                    : `Connecting to ${state.database} — quality report generation will run here.`
                  : "Your data source was received. Use Process & Analyze to run the zero-config quality engine."}
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            <div className="text-center">
              <h1 className="text-[28px] font-bold tracking-tight text-white sm:text-[32px]">Adaptive Quality Assessment</h1>
              <p className="mt-2 text-[15px] text-[#A0AEC0]">
                Statistical profiling, unsupervised anomalies, and adaptive scoring — no manual rules.
              </p>
              {summary?.sample_note ? (
                <p className="mt-2 text-[13px] text-amber-200/90">{summary.sample_note}</p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <KpiCard icon={<Table2 className="h-6 w-6" />} label="Rows analyzed" value={String(summary?.rows ?? "—")} />
              <KpiCard icon={<Database className="h-6 w-6" />} label="Columns" value={String(summary?.columns ?? "—")} />
              <KpiCard
                icon={<TrendingUp className="h-6 w-6" />}
                label="Quality score"
                value={score != null ? `${Math.round(score)}` : "—"}
                sub="0–100 adaptive"
              />
            </div>

            {report.sample_preview?.rows?.length ? (
              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">
                  <BarChart3 className="h-5 w-5 text-[#42A5F5]" aria-hidden />
                  Data preview
                </h2>
                <TableDataPreview columns={report.sample_preview.columns} rows={report.sample_preview.rows} />
              </section>
            ) : null}

            {columns.length ? (
              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="mb-1 text-lg font-semibold text-white">Column configuration</h2>
                <p className="text-[13px] text-[#A0AEC0]">Select a column and choose its data type.</p>
                <ColumnConfigurator
                  columns={columns}
                  selectedColumn={selectedColumn}
                  onSelectColumn={setSelectedColumn}
                  columnConfig={columnConfig}
                  onChangeColumnConfig={setColumnConfig}
                />
              </section>
            ) : null}

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-[10px]">
                <h2 className="mb-4 text-lg font-semibold text-white">Missing values (top columns)</h2>
                <div className="space-y-3">
                  {missingBars.length === 0 ? (
                    <p className="text-sm text-[#A0AEC0]">No column-level missing data in metrics.</p>
                  ) : (
                    missingBars.map(({ name, pct }) => (
                      <div key={name}>
                        <div className="mb-1 flex justify-between text-[13px] text-[#A0AEC0]">
                          <span className="truncate font-medium text-white/90">{name}</span>
                          <span>{pct.toFixed(2)}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500/80 to-red-500/70"
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, pct)}%` }}
                            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-[10px]">
                <h2 className="mb-4 text-lg font-semibold text-white">Outlier share (numeric columns)</h2>
                <div className="space-y-3">
                  {outlierBars.length === 0 ? (
                    <p className="text-sm text-[#A0AEC0]">No outlier ratios computed for this sample.</p>
                  ) : (
                    outlierBars.map(({ name, ratio }) => (
                      <div key={name}>
                        <div className="mb-1 flex justify-between text-[13px] text-[#A0AEC0]">
                          <span className="truncate font-medium text-white/90">{name}</span>
                          <span>{ratio.toFixed(2)}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-[#1E88E5]/90 to-[#42A5F5]/80"
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, ratio)}%` }}
                            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-[10px]">
              <h2 className="mb-4 text-lg font-semibold text-white">Insights</h2>
              <ul className="space-y-3 text-[15px] leading-relaxed text-[#E2E8F0]">
                {(report.insights ?? []).map((line, i) => (
                  <li key={i} className="flex gap-3 border-l-2 border-[#42A5F5]/40 pl-4">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#42A5F5]" aria-hidden />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>

            {report.anomalies && report.anomalies.length > 0 ? (
              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 backdrop-blur-[10px]">
                <h2 className="mb-2 text-lg font-semibold text-white">Flagged anomalous rows (sample)</h2>
                <p className="mb-4 text-[13px] text-[#A0AEC0]">
                  From Isolation Forest on encoded features — indices are relative to the analyzed sample.
                </p>
                <ul className="max-h-48 overflow-y-auto text-[13px] text-[#A0AEC0]">
                  {report.anomalies.slice(0, 20).map((a) => (
                    <li key={a.row_index} className="border-b border-white/[0.04] py-2 font-mono text-[12px]">
                      Row {a.row_index}: {JSON.stringify(a.preview).slice(0, 200)}
                      {JSON.stringify(a.preview).length > 200 ? "…" : ""}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="flex justify-center pb-8">
              <Link
                to="/dashboard"
                className="rounded-full border border-white/[0.12] bg-white/[0.06] px-8 py-3 text-[15px] font-semibold text-white transition hover:bg-white/[0.1]"
              >
                Back to dashboard
              </Link>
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
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 shadow-inner backdrop-blur-md">
      <div className="flex items-center gap-3 text-[#42A5F5]">{icon}</div>
      <p className="mt-3 text-[12px] font-medium uppercase tracking-wider text-[#A0AEC0]">{label}</p>
      <p className="mt-1 text-3xl font-bold text-white">{value}</p>
      {sub ? <p className="mt-1 text-[12px] text-[#A0AEC0]">{sub}</p> : null}
    </div>
  );
}

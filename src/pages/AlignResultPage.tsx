import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import * as XLSX from "xlsx";
import { ArrowLeft, Download, Eye, FileText, Sparkles, X } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { TableDataPreview } from "../components/analyze/TableDataPreview";
import type { ApplySyncResult, DatasetAFileType } from "../lib/alignmentApi";

type LocationState = {
  result: ApplySyncResult;
  simulated?: boolean;
  applied?: boolean;
  dataset_a_file_type?: DatasetAFileType;
};

function toCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    const needs = /[",\r\n]/.test(s);
    const out = s.replace(/"/g, '""');
    return needs ? `"${out}"` : out;
  };
  const header = columns.map(esc).join(",");
  const body = rows.map((r) => columns.map((c) => esc(r[c])).join(",")).join("\n");
  return `${header}\n${body}\n`;
}

function cellForSheet(v: unknown): string | number | boolean {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "boolean") return v;
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function downloadText(filename: string, contents: string, mime: string) {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadDatasetAUpdated(columns: string[], rows: Record<string, unknown>[], format: DatasetAFileType) {
  if (format === "csv") {
    downloadText("dataset-a-updated.csv", toCsv(columns, rows), "text/csv;charset=utf-8");
    return;
  }
  const aoa: (string | number | boolean)[][] = [columns];
  for (const r of rows) {
    aoa.push(columns.map((c) => cellForSheet(r[c])));
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Dataset A");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dataset-a-updated.xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AlignResultPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const result = state?.result;
  const simulated = Boolean(state?.simulated);
  const applied = Boolean(state?.applied);
  const datasetAFileType: DatasetAFileType = state?.dataset_a_file_type ?? "csv";
  const [previewOpen, setPreviewOpen] = useState(false);
  const [rowAddedToast, setRowAddedToast] = useState(false);

  useEffect(() => {
    if (!result || result.result.added_rows <= 0) return;
    setRowAddedToast(true);
    const t = window.setTimeout(() => setRowAddedToast(false), 2600);
    return () => window.clearTimeout(t);
  }, [result]);

  if (!result) {
    navigate("/compare", { replace: true });
    return null;
  }

  const effective = result;
  const cols = effective.dataset_a.columns;
  const rows = effective.dataset_a.rows;

  const downloadLabel =
    datasetAFileType === "xlsx"
      ? "Download updated Dataset A (Excel)"
      : "Download updated Dataset A (CSV)";

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div
        className="relative z-10 mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
      >
        <Link
          to="/compare"
          replace
          className="relative z-50 inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to compare
        </Link>

        <div className="mt-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1E88E5] to-[#42A5F5] shadow-ds-glow">
            <Sparkles className="h-7 w-7 text-white" />
          </div>
          <h1 className="mt-5 text-[28px] font-bold tracking-tight text-white sm:text-[32px]">
            {simulated ? "Simulation result" : "Sync complete"}
          </h1>
          <p className="mt-2 text-[15px] text-[#A0AEC0]">
            {simulated
              ? "This preview shows what Dataset A would look like after applying your selected changes."
              : "Dataset A was updated based on your selections."}
          </p>
        </div>
        {!simulated && applied ? (
          <div className="mt-6 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-6 py-4 text-center text-[14px] text-emerald-100 backdrop-blur-md">
            ✅ Changes applied successfully
          </div>
        ) : null}

        {rowAddedToast ? (
          <div
            role="status"
            className="pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-emerald-400/25 bg-[#0b1628]/95 px-5 py-2.5 text-[13px] font-medium text-emerald-100 shadow-lg backdrop-blur-md"
          >
            Row added successfully
          </div>
        ) : null}

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-7">
          <Stat label="Rows updated" value={String(effective.result.updated_rows)} />
          <Stat label="Values changed" value={String(effective.result.changed_values)} />
          <Stat label="Rows added" value={String(effective.result.added_rows)} />
          <Stat label="Rows removed" value={String(effective.result.rows_removed ?? 0)} />
          <Stat label="Types converted" value={String(effective.result.types_changed ?? 0)} />
          <Stat label="Columns added" value={String(effective.result.columns_added ?? 0)} />
          <Stat label="Columns renamed" value={String(effective.result.columns_renamed ?? 0)} />
        </div>

        <section className="mt-8 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
          <h2 className="text-lg font-semibold text-white">Export</h2>
          <p className="mt-1 text-[13px] text-[#A0AEC0]">
            Download the updated Dataset A ({datasetAFileType === "xlsx" ? "Excel" : "CSV"}) and the change log.
          </p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] px-6 py-3 text-[14px] font-semibold text-white/90 hover:bg-white/[0.06]"
            >
              <Eye className="h-4 w-4" aria-hidden />
              Preview updated dataset
            </button>
            <button
              type="button"
              onClick={() => downloadDatasetAUpdated(cols, rows, datasetAFileType)}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] px-6 py-3 text-[14px] font-semibold text-white shadow-[0_8px_32px_-6px_rgba(30,136,229,0.55)] transition hover:scale-[1.02] hover:brightness-110"
            >
              <Download className="h-4 w-4" aria-hidden />
              {downloadLabel}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText(
                  "alignment-change-log.json",
                  JSON.stringify(
                    { flat: effective.change_log, structured: effective.change_log_structured ?? null },
                    null,
                    2
                  ),
                  "application/json"
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.03] px-6 py-3 text-[14px] font-semibold text-white/90 hover:bg-white/[0.06]"
            >
              <FileText className="h-4 w-4" aria-hidden />
              Export change log (JSON)
            </button>
          </div>
        </section>

        {previewOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-10">
            <div className="w-full max-w-6xl overflow-hidden rounded-2xl border border-white/[0.10] bg-[#0b1628] shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">Updated Dataset A (preview)</p>
                  <p className="mt-1 text-[13px] text-[#A0AEC0]">Read-only. Showing the first rows available in the preview.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="rounded-lg border border-white/[0.10] bg-white/[0.03] p-2 text-white/90 hover:bg-white/[0.06]"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <div className="p-5">
                {(() => {
                  let beforeRows: Record<string, unknown>[] | null = null;
                  let beforeCols: string[] | null = null;
                  if (effective.before_dataset_a) {
                    beforeCols = effective.before_dataset_a.columns;
                    beforeRows = effective.before_dataset_a.rows;
                  }
                  return beforeRows && beforeCols ? (
                    <div className="grid gap-4 lg:grid-cols-2">
                      <section>
                        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">Before</p>
                        <TableDataPreview columns={beforeCols} rows={beforeRows.slice(0, 100)} />
                      </section>
                      <section>
                        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">After</p>
                        <TableDataPreview columns={cols} rows={rows.slice(0, 100)} />
                      </section>
                    </div>
                  ) : (
                    <TableDataPreview columns={cols} rows={rows.slice(0, 100)} />
                  );
                })()}
              </div>
            </div>
          </div>
        ) : null}
      </motion.div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 shadow-ds-card backdrop-blur-[10px]">
      <p className="text-[12px] font-medium uppercase tracking-wide text-[#A0AEC0]">{label}</p>
      <p className="mt-2 text-3xl font-bold text-white">{value}</p>
    </div>
  );
}

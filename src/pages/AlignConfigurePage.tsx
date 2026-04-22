import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Plus, Sparkles } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { TableDataPreview } from "../components/analyze/TableDataPreview";
import type { AlignConfig, AlignSidePayload, ColumnMapping, KeyMappingPart } from "../lib/alignmentApi";
import { runAlignmentCompare } from "../lib/alignmentApi";
import { ApiError } from "../lib/apiClient";
import { fetchTableData } from "../lib/dbApi";
import { previewUpload } from "../lib/qualityApi";

type LocationState = {
  sideA: AlignSidePayload;
  sideB: AlignSidePayload;
};

type Preview = { columns: string[]; rows: Record<string, unknown>[]; row_count: number };

function emptyKeyPart(): KeyMappingPart {
  return { a_columns: [], b_columns: [] };
}

function emptyColMap(): ColumnMapping {
  return { a_column: "", b_column: "" };
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.10] bg-white/[0.02] px-3 py-2">
      <span className="text-[14px] font-medium text-white/90">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[#42A5F5]"
      />
    </label>
  );
}

export function AlignConfigurePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const sideA = state?.sideA;
  const sideB = state?.sideB;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewA, setPreviewA] = useState<Preview | null>(null);
  const [previewB, setPreviewB] = useState<Preview | null>(null);

  const [keyParts, setKeyParts] = useState<KeyMappingPart[]>([emptyKeyPart()]);
  const [colMaps, setColMaps] = useState<ColumnMapping[]>([]);

  const [scopeStructure, setScopeStructure] = useState(true);
  const [scopeRows, setScopeRows] = useState(true);
  const [scopeValues, setScopeValues] = useState(true);

  const [compareLoading, setCompareLoading] = useState(false);

  useEffect(() => {
    if (!sideA || !sideB) {
      navigate("/compare", { replace: true });
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const loadSide = async (s: AlignSidePayload): Promise<Preview> => {
          if (s.mode === "upload") return await previewUpload(s.file);
          return await fetchTableData(s.connection, s.table);
        };
        const [a, b] = await Promise.all([loadSide(sideA), loadSide(sideB)]);
        if (cancelled) return;
        setPreviewA(a);
        setPreviewB(b);

        const common = a.columns.filter((c) => b.columns.includes(c));
        setColMaps(common.slice(0, 20).map((c) => ({ a_column: c, b_column: c })));
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : "Could not load dataset previews.";
        if (!cancelled) setError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, sideA, sideB]);

  const columnsA = previewA?.columns ?? [];
  const columnsB = previewB?.columns ?? [];

  const keyMappingValid = useMemo(() => {
    if (!keyParts.length) return false;
    return keyParts.every((p) => p.a_columns.length > 0 && p.b_columns.length > 0);
  }, [keyParts]);

  const cleanedColMaps = useMemo(() => colMaps.filter((m) => m.a_column.trim() && m.b_column.trim()), [colMaps]);

  /** Fixed product behavior (not user-configurable): A follows B, full sync rules, preview before apply. */
  const config: AlignConfig = useMemo(
    () => ({
      key_mapping: keyParts,
      column_mapping: cleanedColMaps.length ? cleanedColMaps : undefined,
      scope: { structure: scopeStructure, row_existence: scopeRows, values: scopeValues, full_alignment: true },
      sync_direction: "A_MATCH_B",
      sync_rules: {
        update_different_values: true,
        fill_missing_values: true,
        add_missing_rows: true,
        ignore_extra_rows: true,
      },
      control_mode: "SUGGEST_ONLY",
    }),
    [keyParts, cleanedColMaps, scopeStructure, scopeRows, scopeValues]
  );

  if (!sideA || !sideB) return null;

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
          replace
          className="relative z-50 inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to sources
        </Link>

        <div className="mt-8 text-center">
          <h1 className="text-[28px] font-bold tracking-tight text-white sm:text-[32px]">Configure alignment</h1>
          <p className="mt-2 text-[15px] text-[#A0AEC0]">
            Define how rows are matched (mandatory) and which columns are compared (optional).
          </p>
          <p className="mt-2 text-[13px] text-[#A0AEC0]/90">Step 1 of 3 · Next: preview differences</p>
        </div>

        {error ? (
          <div className="mt-10 rounded-2xl border border-red-500/30 bg-red-500/10 px-6 py-8 text-center backdrop-blur-md">
            <h2 className="text-xl font-bold text-white">Could not load previews</h2>
            <p className="mt-2 text-[15px] text-[#E2E8F0]">{error}</p>
          </div>
        ) : loading ? (
          <div className="mt-10 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-10 text-center text-[#A0AEC0] backdrop-blur-md">
            Loading dataset previews…
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="text-lg font-semibold text-white">Your Dataset (A)</h2>
                <p className="mt-1 text-[13px] text-[#A0AEC0]">
                  Columns {previewA?.columns.length ?? "—"} · Total rows {previewA?.row_count ?? "—"}
                </p>
                {previewA ? (
                  <div className="mt-4">
                    <TableDataPreview columns={previewA.columns} rows={previewA.rows.slice(0, 10)} />
                  </div>
                ) : null}
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="text-lg font-semibold text-white">Reference Dataset (B)</h2>
                <p className="mt-1 text-[13px] text-[#A0AEC0]">
                  Columns {previewB?.columns.length ?? "—"} · Total rows {previewB?.row_count ?? "—"}
                </p>
                {previewB ? (
                  <div className="mt-4">
                    <TableDataPreview columns={previewB.columns} rows={previewB.rows.slice(0, 10)} />
                  </div>
                ) : null}
              </div>
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-white">Key column mapping (required)</h2>
                  <p className="mt-1 text-[13px] text-[#A0AEC0]">
                    Matching uses only this mapping. Values are compared as-is (no normalization).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setKeyParts((p) => [...p, emptyKeyPart()])}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.10] bg-white/[0.03] px-4 py-2 text-[13px] font-medium text-white/90 hover:bg-white/[0.06]"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  Add key part
                </button>
              </div>

              <div className="mt-5 space-y-3">
                {keyParts.map((p, i) => (
                  <div key={i} className="grid gap-3 rounded-xl border border-white/[0.08] bg-black/15 p-4 sm:grid-cols-[1fr_auto_1fr]">
                    <div>
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">Dataset A column</p>
                      <select
                        value={p.a_columns[0] ?? ""}
                        onChange={(e) =>
                          setKeyParts((prev) =>
                            prev.map((x, idx) => (idx === i ? { ...x, a_columns: e.target.value ? [e.target.value] : [] } : x))
                          )
                        }
                        className="mt-2 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[14px] text-white outline-none focus:border-[#42A5F5]/70"
                      >
                        <option value="">Select…</option>
                        {columnsA.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="hidden items-end justify-center sm:flex">
                      <span className="rounded-full border border-white/[0.12] bg-white/[0.03] px-3 py-1 text-[12px] text-[#A0AEC0]">
                        →
                      </span>
                    </div>
                    <div>
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-[#A0AEC0]">Dataset B column</p>
                      <select
                        value={p.b_columns[0] ?? ""}
                        onChange={(e) =>
                          setKeyParts((prev) =>
                            prev.map((x, idx) => (idx === i ? { ...x, b_columns: e.target.value ? [e.target.value] : [] } : x))
                          )
                        }
                        className="mt-2 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[14px] text-white outline-none focus:border-[#42A5F5]/70"
                      >
                        <option value="">Select…</option>
                        {columnsB.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              {!keyMappingValid ? (
                <p className="mt-3 text-[13px] text-amber-200/90">
                  Key mapping is mandatory. Select at least one A→B key mapping to proceed.
                </p>
              ) : null}
              <p className="mt-2 text-[12px] text-[#A0AEC0]">
                Optional advanced: Add multiple key parts to create a composite key.
              </p>
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-white">Column mapping (value comparison)</h2>
                  <p className="mt-1 text-[13px] text-[#A0AEC0]">Only mapped columns are compared for cell-level diffs.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const common = columnsA.filter((c) => columnsB.includes(c));
                      setColMaps(common.slice(0, 50).map((c) => ({ a_column: c, b_column: c })));
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.10] bg-white/[0.03] px-4 py-2 text-[13px] font-medium text-white/90 hover:bg-white/[0.06]"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden />
                    Auto-map exact names
                  </button>
                  <button
                    type="button"
                    onClick={() => setColMaps((m) => [...m, emptyColMap()])}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.10] bg-white/[0.03] px-4 py-2 text-[13px] font-medium text-white/90 hover:bg-white/[0.06]"
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                    Add mapping
                  </button>
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {colMaps.length === 0 ? (
                  <p className="rounded-xl border border-white/[0.08] bg-black/15 p-4 text-[13px] text-[#A0AEC0]">
                    No column mappings yet. If you leave this empty, the system compares only columns with the same exact
                    name.
                  </p>
                ) : null}
                {colMaps.map((m, i) => (
                  <div key={i} className="grid gap-3 rounded-xl border border-white/[0.08] bg-black/15 p-4 sm:grid-cols-[1fr_auto_1fr]">
                    <select
                      value={m.a_column}
                      onChange={(e) => setColMaps((prev) => prev.map((x, idx) => (idx === i ? { ...x, a_column: e.target.value } : x)))}
                      className="w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[14px] text-white outline-none focus:border-[#42A5F5]/70"
                    >
                      <option value="">A column…</option>
                      {columnsA.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <div className="hidden items-center justify-center sm:flex">
                      <span className="rounded-full border border-white/[0.12] bg-white/[0.03] px-3 py-1 text-[12px] text-[#A0AEC0]">
                        →
                      </span>
                    </div>
                    <select
                      value={m.b_column}
                      onChange={(e) => setColMaps((prev) => prev.map((x, idx) => (idx === i ? { ...x, b_column: e.target.value } : x)))}
                      className="w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[14px] text-white outline-none focus:border-[#42A5F5]/70"
                    >
                      <option value="">B column…</option>
                      {columnsB.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="text-lg font-semibold text-white">Comparison scope</h2>
                <div className="mt-4 space-y-2">
                  <ToggleRow label="Compare structure (columns)" checked={scopeStructure} onChange={setScopeStructure} />
                  <ToggleRow label="Compare row existence" checked={scopeRows} onChange={setScopeRows} />
                  <ToggleRow label="Compare values (cell-level)" checked={scopeValues} onChange={setScopeValues} />
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
                <h2 className="text-lg font-semibold text-white">Alignment mode</h2>
                <p className="mt-3 text-[15px] font-medium text-white/95">Match Dataset A to Dataset B</p>
                <p className="mt-2 text-[13px] leading-relaxed text-[#A0AEC0]">
                  Dataset A is aligned to the reference B. Updates, filling missing values, and adding missing rows follow this
                  direction; extra rows in A are not copied to B. Nothing is applied until you confirm on the preview step.
                </p>
              </div>
            </section>

            <div className="flex flex-col items-center gap-3 border-t border-white/[0.08] pt-6 sm:flex-row sm:justify-between">
              <div className="text-[13px] text-[#A0AEC0]">
                {keyMappingValid ? (
                  <span className="inline-flex items-center gap-2 text-emerald-300">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/15">✓</span>
                    Key mapping ready
                  </span>
                ) : (
                  <span>Key mapping required to proceed</span>
                )}
              </div>
              <button
                type="button"
                disabled={!keyMappingValid || compareLoading}
                onClick={async () => {
                  if (!keyMappingValid) return;
                  setCompareLoading(true);
                  setError(null);
                  try {
                    const report = await runAlignmentCompare(sideA, sideB, config);
                    navigate("/compare/sync/preview", {
                      state: {
                        sideA,
                        sideB,
                        config,
                        report,
                        previewSessionId: crypto.randomUUID(),
                      },
                    });
                  } catch (e) {
                    setError(e instanceof ApiError ? e.message : "Comparison failed.");
                  } finally {
                    setCompareLoading(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] px-8 py-3.5 text-[16px] font-semibold text-white shadow-[0_8px_32px_-6px_rgba(30,136,229,0.55)] transition hover:scale-[1.02] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {compareLoading ? "Preparing preview…" : "Preview differences"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}


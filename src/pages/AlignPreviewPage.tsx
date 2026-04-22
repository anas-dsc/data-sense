import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle2, Columns2, GitCompare, Layers, ListChecks, PlusCircle, X } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import type { AlignConfig, AlignSidePayload, AlignmentDiffReport, ApplyActions, ApplySyncResult } from "../lib/alignmentApi";
import { applyAlignmentSync, getDatasetAFileType, runAlignmentCompare } from "../lib/alignmentApi";

type ModifiedRow = AlignmentDiffReport["modified"][number];
import { ApiError } from "../lib/apiClient";

type LocationState = {
  sideA: AlignSidePayload;
  sideB: AlignSidePayload;
  config: AlignConfig;
  report: AlignmentDiffReport;
  /** New id per "Preview differences" run — isolates sessions when navigating to the same route. */
  previewSessionId?: string;
};


type CellDiffEntry = ModifiedRow["diffs"][number];

function displayValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function inlineStringDiff(a: string, b: string): { aMid: string; bMid: string } {
  const max = Math.min(a.length, b.length);
  let start = 0;
  while (start < max && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  return { aMid: a.slice(start, a.length - end), bMid: b.slice(start, b.length - end) };
}

function InlineDiff({ a, b }: { a: unknown; b: unknown }) {
  const bStr = typeof b === "string" ? b : null;
  const aStr = typeof a === "string" ? a : null;
  if (!aStr || !bStr) return <span>{displayValue(b)}</span>;
  const d = inlineStringDiff(aStr, bStr);
  if (!d.bMid) return <span>{bStr}</span>;
  return (
    <span className="block">
      <span className="block truncate">{bStr}</span>
      <span className="mt-1 block truncate text-[11px] text-emerald-200/90">
        + <span className="rounded bg-emerald-500/15 px-1 py-0.5 font-mono">{d.bMid}</span>
      </span>
    </span>
  );
}

/**
 * Normalize API semantic / pandas dtype strings to compact labels shown in the matching table.
 * Allowed: int64 | str | float64 | datetime64 | —
 */
function formatTypeLabel(raw: string | undefined): string {
  if (raw === undefined || raw === null || String(raw).trim() === "") return "—";
  const t = String(raw).toLowerCase().trim();
  if (t === "integer") return "int64";
  if (t === "float") return "float64";
  if (t === "datetime") return "datetime64";
  if (t === "string") return "str";
  if (t === "empty") return "—";
  if (t.startsWith("datetime64")) return "datetime64";
  if (t === "int64" || t === "int32" || t === "int16" || t === "int8") return "int64";
  if (t.includes("int") && !t.includes("float") && !t.includes("point")) return "int64";
  if (t === "float64" || t === "float32") return "float64";
  if (t === "object" || t === "str" || t.startsWith("string")) return "str";
  if (t === "bool" || t === "boolean") return "str";
  return raw;
}

function typeMismatchHint(aType: string | undefined, bType: string | undefined): string {
  const a = (aType ?? "").toLowerCase();
  const b = (bType ?? "").toLowerCase();
  if (a === b) return "Types match.";
  if ((a === "integer" || a === "float") && (b === "string" || b === "empty")) {
    return "Numeric content on A vs text on B: use Fix (row-level) or fix the source files.";
  }
  if ((b === "integer" || b === "float") && (a === "string" || a === "empty")) {
    return "Text on A vs numeric content on B: use Fix (row-level) or adjust the source so both sides match.";
  }
  if (a === "datetime" && b !== "datetime") {
    return "Date/time-like values on A vs a different pattern on B: use Fix (row-level) or correct the sources.";
  }
  if (b === "datetime" && a !== "datetime") {
    return "B looks like dates/times while A does not: use Fix (row-level) or correct formatting in the files.";
  }
  if ((a === "integer" && b === "float") || (a === "float" && b === "integer")) {
    return "Whole numbers vs decimals detected: Fix (row-level) can cast A toward B’s numeric form (working copy only).";
  }
  return "Detected types differ: use Fix (row-level) for A, or change the source files so both columns match.";
}

/** Build a CSV upload from apply result so compare/apply use the in-memory working copy of A (original file unchanged). */
function datasetAToCsvFile(columns: string[], rows: Record<string, unknown>[], filename = "dataset-a-working.csv"): File {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) {
      const s = v.toISOString();
      if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    }
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const header = columns.map(esc).join(",");
  const body = rows.map((row) => columns.map((c) => esc(row[c])).join(","));
  const csv = [header, ...body].join("\r\n");
  return new File([csv], filename, { type: "text/csv" });
}

function severityStyles(classification: CellDiffEntry["classification"]): { row: string; badge: string; label: string } {
  if (classification === "SAFE") {
    return {
      row: "border-l-2 border-l-emerald-400/70 bg-emerald-500/[0.06]",
      badge: "border-emerald-400/30 bg-emerald-500/15 text-emerald-100",
      label: "Safe",
    };
  }
  if (classification === "REVIEW_NEEDED") {
    return {
      row: "border-l-2 border-l-amber-400/70 bg-amber-500/[0.06]",
      badge: "border-amber-400/30 bg-amber-500/15 text-amber-100",
      label: "Review",
    };
  }
  return {
    row: "border-l-2 border-l-red-400/70 bg-red-500/[0.06]",
    badge: "border-red-400/30 bg-red-500/15 text-red-100",
    label: "Conflict",
  };
}

export function AlignPreviewPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  /** After in-memory type fix, A is replaced by a CSV built from apply result (upload mode only for this session). */
  const [sideAWorking, setSideAWorking] = useState<AlignSidePayload | null>(null);
  /** Baseline snapshot of Dataset A at the moment we entered this page (before any in-session fixes). */
  const [baselineBeforeA, setBaselineBeforeA] = useState<ApplySyncResult["before_dataset_a"] | null>(null);
  const sideA = sideAWorking ?? state?.sideA;
  const sideB = state?.sideB;
  const [typeFixLoading, setTypeFixLoading] = useState(false);
  const [liveConfig, setLiveConfig] = useState<AlignConfig | null>(state?.config ?? null);
  const [liveReport, setLiveReport] = useState<AlignmentDiffReport | null>(state?.report ?? null);
  const config = liveConfig;
  const report = liveReport;

  const typeMismatchAColumns = useMemo(
    () => new Set((report?.structure_issues?.type_mismatches ?? []).map((m) => m.a_column)),
    [report]
  );

  /** Column selected for the Review panel (value differences). */
  const [reviewColumn, setReviewColumn] = useState<string | null>(null);
  /** Highlighted row in Review table (keyboard ↑↓). */
  const [reviewHighlightKey, setReviewHighlightKey] = useState<unknown>(null);

  const [applyModifiedKeys, setApplyModifiedKeys] = useState<unknown[]>([]);
  const [addMissingKeys, setAddMissingKeys] = useState<unknown[]>([]);
  const [applyCells, setApplyCells] = useState<{ key: unknown; a_column: string }[]>([]);
  const [applyLoading, setApplyLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [sessionColumnsRenamed, setSessionColumnsRenamed] = useState(0);
  const [sessionRowsRemoved, setSessionRowsRemoved] = useState(0);
  const [sessionRowsAdded, setSessionRowsAdded] = useState(0);
  const [sessionRowsUpdated, setSessionRowsUpdated] = useState(0);
  const [sessionValuesChanged, setSessionValuesChanged] = useState(0);
  const [sessionTypesConverted, setSessionTypesConverted] = useState(0);
  const [sessionColumnsAdded, setSessionColumnsAdded] = useState(0);
  const [sessionRenameEntries, setSessionRenameEntries] = useState<{ a_column: string; b_column: string }[]>([]);
  const [aligningValueColumns, setAligningValueColumns] = useState<Set<string>>(() => new Set());
  const [valueDiffBaselineCounts, setValueDiffBaselineCounts] = useState<Record<string, number> | null>(null);
  const [showValueDiffPreview, setShowValueDiffPreview] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const missingKeys = report?.missing_keys_in_a ?? [];
  const extraKeys = report?.extra_keys_in_a ?? [];
  const zeroMatch = (report?.summary?.matched_rows ?? 0) === 0;

  const diffsByColumn = useMemo(() => {
    const map = new Map<string, { key: unknown; diff: CellDiffEntry }[]>();
    for (const m of report?.modified ?? []) {
      for (const d of m.diffs) {
        const arr = map.get(d.a_column) ?? [];
        arr.push({ key: m.key, diff: d });
        map.set(d.a_column, arr);
      }
    }
    return map;
  }, [report]);

  const reviewRows = useMemo(() => {
    if (!reviewColumn) return [];
    return diffsByColumn.get(reviewColumn) ?? [];
  }, [diffsByColumn, reviewColumn]);

  useEffect(() => {
    if (!reviewColumn) {
      setReviewHighlightKey(null);
      return;
    }
    const first = reviewRows[0]?.key;
    setReviewHighlightKey(first ?? null);
  }, [reviewColumn, reviewRows]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmOpen) {
          e.preventDefault();
          setConfirmOpen(false);
          return;
        }
      }

      if (e.key === "Enter" && confirmOpen) {
        e.preventDefault();
        const confirmButton = document.querySelector<HTMLButtonElement>("button[data-align-confirm='true']");
        confirmButton?.click();
        return;
      }

      if (reviewColumn && !confirmOpen) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const list = reviewRows.map((r) => r.key);
          if (!list.length) return;
          const curIdx =
            reviewHighlightKey == null ? -1 : list.findIndex((k) => JSON.stringify(k) === JSON.stringify(reviewHighlightKey));
          const nextIdx =
            e.key === "ArrowDown"
              ? Math.min(list.length - 1, curIdx < 0 ? 0 : curIdx + 1)
              : Math.max(0, curIdx < 0 ? 0 : curIdx - 1);
          setReviewHighlightKey(list[nextIdx] ?? null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen, reviewRows, reviewColumn, reviewHighlightKey]);

  const columnCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of report?.modified ?? []) {
      for (const d of m.diffs) {
        counts[d.a_column] = (counts[d.a_column] ?? 0) + 1;
      }
    }
    return counts;
  }, [report]);

  // Capture a stable "baseline" of which columns had value diffs on first render.
  useEffect(() => {
    if (valueDiffBaselineCounts) return;
    setValueDiffBaselineCounts(columnCounts);
  }, [columnCounts, valueDiffBaselineCounts]);

  const valueDiffColumnsStable = useMemo(() => {
    const base = valueDiffBaselineCounts ?? {};
    const all = new Set<string>([...Object.keys(base), ...Object.keys(columnCounts)]);
    const rows = [...all].map((col) => ({
      col,
      baseline: base[col] ?? 0,
      current: columnCounts[col] ?? 0,
    }));
    // Stable UX: sort by baseline desc, then current desc, then name.
    rows.sort((a, b) => b.baseline - a.baseline || b.current - a.current || a.col.localeCompare(b.col));
    return rows;
  }, [columnCounts, valueDiffBaselineCounts]);

  const canApply = Boolean(report && config && sideA && sideB);

  /** Distinct A columns the user chose via cell/row picks (preview actions only — not inferred from the report). */
  const selectedAlignColumnCount = useMemo(() => {
    if (!report) return 0;
    const granular = applyCells.length > 0 || applyModifiedKeys.length > 0;
    if (!granular) return 0;
    const s = new Set<string>();
    for (const c of applyCells) s.add(c.a_column);
    const perRow = new Set(applyModifiedKeys.map((k) => JSON.stringify(k)));
    for (const m of report.modified) {
      if (perRow.has(JSON.stringify(m.key))) {
        for (const d of m.diffs) s.add(d.a_column);
      }
    }
    return s.size;
  }, [report, applyCells, applyModifiedKeys]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    const s = location.state as LocationState | null;
    if (!s?.sideA || !s?.sideB || !s?.config || !s?.report) {
      navigate("/compare", { replace: true });
    }
  }, [location.key, navigate]);

  // Capture a true "before any changes" snapshot once per session.
  useEffect(() => {
    const s = location.state as LocationState | null;
    if (!s?.sideA || !s?.sideB || !s?.config) return;
    if (baselineBeforeA) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await applyAlignmentSync(s.sideA, s.sideB, s.config, { apply_modified_keys: [], add_missing_keys: [] });
        if (cancelled) return;
        if (res.before_dataset_a) setBaselineBeforeA(res.before_dataset_a);
      } catch {
        // ignore baseline capture failures; preview will fall back to per-apply before_dataset_a
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [baselineBeforeA, location.state]);

  if (!sideA || !sideB || !config || !report) {
    return null;
  }

  const noDifferences =
    report.summary.modified_rows === 0 &&
    report.summary.missing_rows_in_a === 0 &&
    report.summary.extra_rows_in_a === 0 &&
    (report.summary.column_name_mismatches ?? 0) === 0;

  const structureIssues = report.structure_issues;
  const typeMismatches = structureIssues?.type_mismatches ?? [];
  const hasStructureBlockingIssues = typeMismatches.length > 0;

  const hasGranularSelection = applyCells.length > 0 || applyModifiedKeys.length > 0;
  /** Preview / Apply enabled only from explicit user picks — not from type mismatch or full-sync heuristics. */
  const hasUserSelectionForApply = noDifferences || hasGranularSelection || addMissingKeys.length > 0;

  const finishApplyAndRecompare = async (applyResult: ApplySyncResult, successToast: string) => {
    const { columns, rows } = applyResult.dataset_a;
    const file = datasetAToCsvFile(columns, rows);
    const nextA: AlignSidePayload = { mode: "upload", file, file_type: getDatasetAFileType(sideA!) };
    setSideAWorking(nextA);
    const newReport = await runAlignmentCompare(nextA, sideB!, config!);
    setLiveReport(newReport);
    const w = applyResult.warnings;
    setToastMessage(w?.length ? `${successToast} ${w.join(" ")}` : successToast);
  };

  const accumulateSessionMetrics = (applyResult: ApplySyncResult) => {
    const r = applyResult.result ?? ({} as ApplySyncResult["result"]);
    setSessionRowsAdded((p) => p + (r.added_rows ?? 0));
    setSessionRowsRemoved((p) => p + (r.rows_removed ?? 0));
    setSessionRowsUpdated((p) => p + (r.updated_rows ?? 0));
    setSessionValuesChanged((p) => p + (r.changed_values ?? 0));
    setSessionTypesConverted((p) => p + (r.types_changed ?? 0));
    setSessionColumnsAdded((p) => p + (r.columns_added ?? 0));
    setSessionColumnsRenamed((p) => p + (r.columns_renamed ?? 0));
  };

  const alignValueDifferencesForColumnNow = async (aColumn: string) => {
    if (!sideA || !sideB || !config || !report) return;
    const cells: { key: unknown; a_column: string }[] = [];
    for (const m of report.modified) {
      for (const d of m.diffs) {
        if (d.a_column === aColumn) cells.push({ key: m.key, a_column: d.a_column });
      }
    }
    if (!cells.length) return;
    setAligningValueColumns((prev) => new Set([...prev, aColumn]));
    setError(null);
    try {
      const applyResult = await applyAlignmentSync(sideA, sideB, config, {
        apply_modified_keys: [],
        add_missing_keys: [],
        apply_cells: cells,
        convert_types: true,
      });
      accumulateSessionMetrics(applyResult);
      await finishApplyAndRecompare(
        applyResult,
        `✔ ${cells.length} difference${cells.length === 1 ? "" : "s"} aligned successfully`
      );
      // Keep preview synced: if the current preview column is fixed, leave it open but the table will show resolved state.
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not align column.");
    } finally {
      setAligningValueColumns((prev) => {
        const next = new Set(prev);
        next.delete(aColumn);
        return next;
      });
    }
  };

  const alignAllValueDifferencesNow = async () => {
    if (!sideA || !sideB || !config || !report) return;
    const cells: { key: unknown; a_column: string }[] = [];
    for (const m of report.modified) {
      for (const d of m.diffs) cells.push({ key: m.key, a_column: d.a_column });
    }
    if (!cells.length) return;
    setTypeFixLoading(true);
    setError(null);
    try {
      const applyResult = await applyAlignmentSync(sideA, sideB, config, {
        apply_modified_keys: [],
        add_missing_keys: [],
        apply_cells: cells,
        convert_types: true,
      });
      accumulateSessionMetrics(applyResult);
      await finishApplyAndRecompare(applyResult, "✔ All differences aligned successfully");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not align all differences.");
    } finally {
      setTypeFixLoading(false);
    }
  };

  /** Strict, validated full-column Fix (never row-level). */
  const fixColumnTypeStrict = async (aColumn: string) => {
    if (!sideA || !sideB || !config) return;
    setTypeFixLoading(true);
    setError(null);
    try {
      const actions: ApplyActions = {
        apply_modified_keys: [],
        add_missing_keys: [],
        convert_types: true,
        strict_convert_columns_only: [aColumn],
      };
      const applyResult = await applyAlignmentSync(sideA, sideB, config, actions);
      accumulateSessionMetrics(applyResult);
      await finishApplyAndRecompare(applyResult, "✔ Fixed");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Fix failed: could not convert values");
    } finally {
      setTypeFixLoading(false);
    }
  };

  const renameColumnToMatchB = async (aColumn: string, bColumn: string) => {
    if (!sideA || !sideB || !config) return;
    setTypeFixLoading(true);
    setError(null);
    try {
      const actions: ApplyActions = {
        apply_modified_keys: [],
        add_missing_keys: [],
        rename_columns: [{ a_column: aColumn, b_column: bColumn }],
        // Do NOT reorder on single-column rename; it would drop still-unrenamed A columns.
      };
      const applyResult = await applyAlignmentSync(sideA, sideB, config, actions);
      accumulateSessionMetrics(applyResult);
      const applied =
        (applyResult.change_log_structured?.columns_renamed?.[0] as { a_column?: string; b_column?: string } | undefined) ??
        undefined;
      const aActual = applied?.a_column ?? aColumn;
      const bActual = applied?.b_column ?? bColumn;
      const renamedCount = applyResult.result.columns_renamed ?? applyResult.change_log_structured?.columns_renamed?.length ?? 0;
      if (renamedCount <= 0) {
        setError("Rename did not apply (column not found).");
        return;
      }
      const { columns, rows } = applyResult.dataset_a;
      const file = datasetAToCsvFile(columns, rows);
      const nextA: AlignSidePayload = { mode: "upload", file, file_type: getDatasetAFileType(sideA) };
      setSideAWorking(nextA);

      const nextConfig: AlignConfig = {
        ...config,
        key_mapping: (config.key_mapping ?? []).map((p) => ({
          ...p,
          a_columns: (p.a_columns ?? []).map((c) => (c === aActual ? bActual : c)),
        })),
        column_mapping: (config.column_mapping ?? []).map((m) => ({
          ...m,
          a_column: m.a_column === aActual ? bActual : m.a_column,
        })),
      };
      setLiveConfig(nextConfig);
      const newReport = await runAlignmentCompare(nextA, sideB, nextConfig);
      setLiveReport(newReport);
      const n = renamedCount;
      setSessionColumnsRenamed((prev) => prev + n);
      setSessionRenameEntries((prev) => [...prev, { a_column: aActual, b_column: bActual }]);
      setToastMessage(`✔ Fixed (${n} column renamed)`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not rename column.");
    } finally {
      setTypeFixLoading(false);
    }
  };

  const addAllMissingRowsNow = async () => {
    if (!sideA || !sideB || !config) return;
    if (zeroMatch) return;
    if (!missingKeys.length) return;
    setTypeFixLoading(true);
    setError(null);
    try {
      const applyResult = await applyAlignmentSync(sideA, sideB, config, {
        apply_modified_keys: [],
        add_missing_keys: missingKeys,
      });
      accumulateSessionMetrics(applyResult);
      setAddMissingKeys([]); // keep granular selection empty (UX is now action-driven)
      await finishApplyAndRecompare(
        applyResult,
        `✔ ${missingKeys.length} row${missingKeys.length === 1 ? "" : "s"} added successfully`
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not add missing rows.");
    } finally {
      setTypeFixLoading(false);
    }
  };

  const removeAllExtraRowsNow = async () => {
    if (!sideA || !sideB || !config) return;
    if (zeroMatch) return;
    if (!extraKeys.length) return;
    setTypeFixLoading(true);
    setError(null);
    try {
      const applyResult = await applyAlignmentSync(sideA, sideB, config, {
        apply_modified_keys: [],
        add_missing_keys: [],
        remove_extra_keys: extraKeys,
      });
      accumulateSessionMetrics(applyResult);
      await finishApplyAndRecompare(
        applyResult,
        `✔ ${extraKeys.length} row${extraKeys.length === 1 ? "" : "s"} removed successfully`
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not remove extra rows.");
    } finally {
      setTypeFixLoading(false);
    }
  };

  const replaceAWithBNow = async () => {
    if (!sideA || !sideB || !config) return;
    setTypeFixLoading(true);
    setError(null);
    try {
      const applyResult = await applyAlignmentSync(sideA, sideB, config, {
        apply_modified_keys: [],
        add_missing_keys: [],
        replace_a_with_b: true,
      });
      accumulateSessionMetrics(applyResult);
      await finishApplyAndRecompare(applyResult, "✔ Dataset A replaced with Dataset B");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not replace Dataset A with Dataset B.");
    } finally {
      setTypeFixLoading(false);
    }
  };

  const buildAlignmentActions = (): ApplyActions => {
    const onlyInB = report.schema?.only_in_b ?? [];
    const syncAll = !hasGranularSelection;
    return {
      apply_modified_keys: syncAll ? [] : applyModifiedKeys,
      add_missing_keys: addMissingKeys,
      apply_cells: syncAll ? undefined : applyCells.length ? applyCells : undefined,
      convert_types: true,
      add_columns_from_b: onlyInB,
      sync_all_matched_values: syncAll,
      // Finalize schema only at the end (safe): align A column order to B.
      reorder_columns_to_b: true,
    };
  };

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
          to="/compare/sync/configure"
          replace
          state={{ sideA, sideB }}
          className="relative z-50 inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to configuration
        </Link>

        <div className="mt-8">
          <div className="text-center">
            <h1 className="text-[26px] font-bold tracking-tight text-white sm:text-[30px]">Data alignment</h1>
            <p className="mt-2 text-[14px] text-[#A0AEC0]">
              Align Dataset A to reference B (working copy & export — original sources are not modified).
            </p>
          </div>

          {error ? (
            <div className="mt-6 rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-[13px] text-[#E2E8F0] backdrop-blur-md">
              {error}
            </div>
          ) : null}

          {zeroMatch ? (
            <div className="mt-6 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-5 py-4 text-[13px] text-[#E2E8F0] backdrop-blur-md">
              <p className="font-semibold text-amber-100">No matching keys found. Datasets appear completely different.</p>
              <p className="mt-1 text-[12px] text-[#A0AEC0]">
                Normal add/remove actions are disabled. You can override by replacing the working copy of Dataset A with Dataset B.
              </p>
              <div className="mt-3">
                <button
                  type="button"
                  disabled={typeFixLoading}
                  onClick={() => void replaceAWithBNow()}
                  className="rounded-full border border-amber-400/35 bg-amber-500/12 px-4 py-2 text-[12px] font-semibold text-amber-100 hover:bg-amber-500/18 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {typeFixLoading ? "Replacing…" : "Replace Dataset A with Dataset B"}
                </button>
              </div>
            </div>
          ) : null}

          {noDifferences ? (
            <div className="mt-8 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-10 text-center backdrop-blur-md">
              <p className="text-[18px] font-bold text-emerald-100">No differences found</p>
              <p className="mt-2 text-[14px] text-[#E2E8F0]">Dataset A already matches Dataset B for this comparison.</p>
            </div>
          ) : null}

          {/* 1. Top analysis */}
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7">
            <Kpi icon={<GitCompare className="h-5 w-5" />} label="Rows A" value={String(report.summary.rows_a)} />
            <Kpi icon={<GitCompare className="h-5 w-5" />} label="Rows B" value={String(report.summary.rows_b)} />
            <Kpi icon={<CheckCircle2 className="h-5 w-5" />} label="Matched" value={String(report.summary.matched_rows)} />
            <Kpi icon={<PlusCircle className="h-5 w-5" />} label="Missing" value={String(report.summary.missing_rows_in_a)} />
            <Kpi icon={<Layers className="h-5 w-5" />} label="Extra" value={String(report.summary.extra_rows_in_a)} />
            <Kpi icon={<ListChecks className="h-5 w-5" />} label="Modified" value={String(report.summary.modified_rows)} />
            <Kpi
              icon={<Columns2 className="h-5 w-5" />}
              label="Selected Columns"
              value={String(selectedAlignColumnCount)}
            />
          </div>

          {/* 2. Matching summary */}
          <section className="mt-10 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 shadow-ds-card backdrop-blur-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-white">Matching summary</h2>
              <span
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  hasStructureBlockingIssues ? "border-red-400/35 bg-red-500/15 text-red-100" : "border-emerald-400/25 bg-emerald-500/10 text-emerald-100"
                }`}
              >
                {hasStructureBlockingIssues ? "Type mismatch" : "Types OK"}
              </span>
            </div>
            {structureIssues?.type_comparison?.length ? (
              <div className="mt-3 overflow-hidden rounded-xl border border-white/[0.08] bg-black/20">
                <div className="max-h-[min(320px,40vh)] overflow-auto">
                  <table className="min-w-full border-collapse text-left text-[12px]">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-white/[0.08] bg-[#0a1a32]/95 backdrop-blur-md">
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">Column</th>
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">A Type</th>
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">B Type</th>
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">Status</th>
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {structureIssues.type_comparison.map((r, i) => {
                        const mismatch = r.status === "MISMATCH";
                        const aLabel = formatTypeLabel(r.a_type);
                        const bLabel = formatTypeLabel(r.b_type);
                        return (
                          <tr key={i} className={`border-b border-white/[0.04] ${mismatch ? "bg-red-500/[0.04]" : ""}`}>
                            <td className="px-3 py-2 align-middle text-[#E2E8F0]">
                              <span className="font-medium">{r.a_column}</span>
                              <span className="text-[#64748B]"> → </span>
                              <span className="font-medium">{r.b_column}</span>
                            </td>
                            <td className="px-3 py-2 align-middle font-mono text-[12px] text-[#94A3B8]">{aLabel}</td>
                            <td className="px-3 py-2 align-middle font-mono text-[12px] text-[#94A3B8]">{bLabel}</td>
                            <td className="px-3 py-2 align-middle">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  mismatch ? "border-red-400/35 bg-red-500/15 text-red-100" : "border-emerald-400/25 bg-emerald-500/10 text-emerald-100"
                                }`}
                              >
                                {mismatch ? "Mismatch" : "Match"}
                              </span>
                            </td>
                            <td className="px-3 py-2 align-middle">
                              {mismatch ? (
                                <div className="flex max-w-[min(100%,420px)] flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={typeFixLoading}
                                    title={typeMismatchHint(r.a_type, r.b_type)}
                                    onClick={() => {
                                      void fixColumnTypeStrict(r.a_column);
                                    }}
                                    className="shrink-0 rounded-full border border-[#42A5F5]/40 bg-[#1E88E5]/20 px-2.5 py-1 text-[11px] font-semibold text-sky-100 hover:bg-[#1E88E5]/30 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {typeFixLoading ? "Fixing…" : "Fix"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const next: AlignConfig = {
                                        ...config,
                                        column_mapping: (config.column_mapping ?? []).filter((m) => m.a_column !== r.a_column),
                                      };
                                      setLiveConfig(next);
                                      try {
                                        const newReport = await runAlignmentCompare(sideA, sideB, next);
                                        setLiveReport(newReport);
                                      } catch (e) {
                                        setError(e instanceof ApiError ? e.message : "Could not re-run comparison.");
                                      }
                                    }}
                                    className="shrink-0 rounded-full border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-white/90 hover:bg-white/[0.06]"
                                  >
                                    Skip column
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[12px] text-[#64748B]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-[13px] text-[#94A3B8]">No mapped columns to compare types.</p>
            )}
          </section>

          {/* 2b. Column Name Alignment */}
          {structureIssues?.column_name_comparison?.length ? (
            <section className="mt-6 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 shadow-ds-card backdrop-blur-[10px]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-white">Column Name Alignment</h2>
              </div>
              <div className="mt-3 overflow-hidden rounded-xl border border-white/[0.08] bg-black/20">
                <div className="max-h-[min(280px,40vh)] overflow-auto">
                  <table className="min-w-full border-collapse text-left text-[12px]">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-white/[0.08] bg-[#0a1a32]/95 backdrop-blur-md">
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">A Column</th>
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">B Column</th>
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">Status</th>
                        <th className="px-3 py-2 font-semibold text-[#E2E8F0]">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {structureIssues.column_name_comparison.map((r, i) => {
                        const mismatch = r.status === "MISMATCH";
                        return (
                          <tr key={i} className={`border-b border-white/[0.04] ${mismatch ? "bg-red-500/[0.04]" : ""}`}>
                            <td className="px-3 py-2 align-middle font-mono text-[12px] text-[#E2E8F0]">{r.a_column}</td>
                            <td className="px-3 py-2 align-middle font-mono text-[12px] text-[#E2E8F0]">{r.b_column}</td>
                            <td className="px-3 py-2 align-middle">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  mismatch ? "border-red-400/35 bg-red-500/15 text-red-100" : "border-emerald-400/25 bg-emerald-500/10 text-emerald-100"
                                }`}
                              >
                                {mismatch ? "Mismatch" : "Match"}
                              </span>
                            </td>
                            <td className="px-3 py-2 align-middle">
                              {mismatch ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={typeFixLoading}
                                    onClick={() => void renameColumnToMatchB(r.a_column, r.b_column)}
                                    className="shrink-0 rounded-full border border-[#42A5F5]/40 bg-[#1E88E5]/20 px-2.5 py-1 text-[11px] font-semibold text-sky-100 hover:bg-[#1E88E5]/30 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {typeFixLoading ? "Fixing…" : "Fix"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      // Skip: remove mapping entries for mapped columns; for key-scope we do nothing.
                                      if (r.scope === "mapped") {
                                        const next: AlignConfig = {
                                          ...config,
                                          column_mapping: (config.column_mapping ?? []).filter((m) => m.a_column !== r.a_column),
                                        };
                                        setLiveConfig(next);
                                        void runAlignmentCompare(sideA, sideB, next).then(setLiveReport).catch((e) => {
                                          setError(e instanceof ApiError ? e.message : "Could not re-run comparison.");
                                        });
                                      }
                                    }}
                                    className="shrink-0 rounded-full border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-white/90 hover:bg-white/[0.06]"
                                  >
                                    Skip
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[12px] text-[#64748B]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          ) : null}

          {/* Missing / Extra — compact */}
          {!noDifferences ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-white">Missing in A</h3>
                  <span className="tabular-nums text-[13px] text-[#94A3B8]">{missingKeys.length}</span>
                </div>
                <p className="mt-2 text-[12px] text-[#64748B]">Rows in B with no match in A.</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={typeFixLoading || missingKeys.length === 0 || zeroMatch}
                    onClick={() => void addAllMissingRowsNow()}
                    className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold ${
                      missingKeys.length === 0
                        ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-100/80 opacity-70"
                        : "border-[#42A5F5]/35 bg-[#1E88E5]/15 text-sky-100 hover:bg-[#1E88E5]/25"
                    } disabled:cursor-not-allowed`}
                  >
                    {missingKeys.length === 0
                      ? "All synced ✔"
                      : `Add ${missingKeys.length} missing row${missingKeys.length === 1 ? "" : "s"}`}
                  </button>
                </div>
                {missingKeys.length > 0 ? (
                  <p className="mt-3 text-[11px] text-[#64748B]">
                    Sample: {missingKeys.slice(0, 3).map(displayValue).join(" · ")}
                    {missingKeys.length > 3 ? ` · +${missingKeys.length - 3} more` : ""}
                  </p>
                ) : null}
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-white">Extra in A</h3>
                  <span className="tabular-nums text-[13px] text-[#94A3B8]">{extraKeys.length}</span>
                </div>
                <p className="mt-2 text-[12px] text-[#64748B]">Rows in A not in reference B. Delete removes them from the working copy only.</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={typeFixLoading || extraKeys.length === 0 || zeroMatch}
                    onClick={() => void removeAllExtraRowsNow()}
                    className={`rounded-full border px-3 py-1.5 text-[12px] font-semibold ${
                      extraKeys.length === 0
                        ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-100/80 opacity-70"
                        : "border-red-400/35 bg-red-500/10 text-red-100 hover:bg-red-500/20"
                    } disabled:cursor-not-allowed`}
                  >
                    {extraKeys.length === 0
                      ? "All synced ✔"
                      : `Remove ${extraKeys.length} extra row${extraKeys.length === 1 ? "" : "s"}`}
                  </button>
                </div>
                {extraKeys.length > 0 ? (
                  <p className="mt-3 text-[11px] text-[#64748B]">
                    Sample: {extraKeys.slice(0, 3).map(displayValue).join(" · ")}
                    {extraKeys.length > 3 ? ` · +${extraKeys.length - 3} more` : ""}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* 3. Value differences — by column */}
          {!noDifferences ? (
            <section className="mt-8 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 shadow-ds-card backdrop-blur-[10px]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-white">Value differences</h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={typeFixLoading || report.modified.length === 0}
                    onClick={() => void alignAllValueDifferencesNow()}
                    className="rounded-full border border-[#42A5F5]/40 bg-[#1E88E5]/15 px-3 py-1.5 text-[12px] font-semibold text-sky-100 hover:bg-[#1E88E5]/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {typeFixLoading ? "Aligning…" : "Align all"}
                  </button>
                </div>
              </div>
              {valueDiffColumnsStable.length && valueDiffColumnsStable.every((r) => r.current === 0) ? (
                <p className="mt-2 text-[12px] text-emerald-200/90">All differences resolved.</p>
              ) : (
                <p className="mt-2 text-[12px] text-[#64748B]">Rows never disappear — they transition from Pending to Fixed.</p>
              )}
              <div className="mt-4 overflow-hidden rounded-xl border border-white/[0.08] bg-black/20">
                <table className="min-w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#0a1a32]/95">
                      <th className="px-3 py-2.5 font-semibold text-[#E2E8F0]">Column</th>
                      <th className="px-3 py-2.5 font-semibold text-[#E2E8F0]">Rows affected</th>
                      <th className="px-3 py-2.5 font-semibold text-[#E2E8F0]">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valueDiffColumnsStable.length ? (
                      valueDiffColumnsStable.map(({ col, baseline, current }) => {
                        const fixed = current === 0 && baseline > 0;
                        const busy = aligningValueColumns.has(col) || typeFixLoading;
                        return (
                          <tr
                            key={col}
                            className={`border-b border-white/[0.04] transition-colors duration-300 ${
                              fixed ? "bg-emerald-500/[0.04]" : ""
                            }`}
                          >
                            <td className="px-3 py-2.5 font-medium text-[#E2E8F0]">{col}</td>
                            <td className="px-3 py-2.5 tabular-nums text-[#94A3B8]">
                            <div className="flex items-center gap-2">
                              <span>{current}</span>
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  busy && !fixed
                                    ? "border-[#42A5F5]/40 bg-[#1E88E5]/15 text-sky-100"
                                    : fixed
                                      ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-100"
                                      : "border-white/[0.10] bg-white/[0.03] text-[#A0AEC0]"
                                }`}
                              >
                                {busy && !fixed ? "Aligning…" : fixed ? "✔ Fixed" : "Pending"}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewColumn(col);
                                  setShowValueDiffPreview(true);
                                }}
                                className="rounded-full border border-[#42A5F5]/40 bg-[#1E88E5]/15 px-3 py-1 text-[11px] font-medium text-sky-100 hover:bg-[#1E88E5]/25 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Review
                              </button>
                              <button
                                type="button"
                                disabled={fixed || aligningValueColumns.has(col) || typeFixLoading}
                                onClick={() => void alignValueDifferencesForColumnNow(col)}
                                className="rounded-full border border-white/[0.10] bg-white/[0.04] px-3 py-1 text-[11px] font-semibold text-white/90 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {fixed ? "Fixed" : aligningValueColumns.has(col) ? "Aligning…" : "Align column"}
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-[13px] text-[#64748B]">
                          No value differences in mapped columns.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {/* 4. Preview (Review) — one column at a time */}
          {!noDifferences && reviewColumn && showValueDiffPreview ? (
            <motion.section
              className="mt-8 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 shadow-ds-card backdrop-blur-[10px]"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-white">Preview: {reviewColumn}</h2>
                  <p className="mt-1 text-[12px] text-[#94A3B8]">A vs B · pick actions per cell</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowValueDiffPreview(false)}
                    disabled={!reviewHighlightKey}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.04] px-3 py-1.5 text-[12px] font-semibold text-white/90 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Hide
                  </button>
                </div>
              </div>
              <div className="mt-4 overflow-hidden rounded-xl border border-white/[0.08] bg-black/25">
                <div className="max-h-[min(480px,55vh)] overflow-auto">
                  <table className="min-w-full border-collapse text-left text-[13px]">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-white/[0.08] bg-[#0a1a32]/95 backdrop-blur-md">
                        <th className="px-3 py-2.5 font-semibold text-[#94A3B8]">Key</th>
                        <th className="px-3 py-2.5 font-semibold text-[#E2E8F0]">A value</th>
                        <th className="px-3 py-2.5 font-semibold text-[#E2E8F0]">B value</th>
                        <th className="px-3 py-2.5 font-semibold text-[#E2E8F0]">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reviewRows.slice(0, 50).map((row, i) => {
                        const d = row.diff;
                        const sev = severityStyles(d.classification);
                        const cellOn = applyCells.some(
                          (c) => JSON.stringify(c.key) === JSON.stringify(row.key) && c.a_column === d.a_column
                        );
                        const highlighted = JSON.stringify(row.key) === JSON.stringify(reviewHighlightKey);
                        return (
                          <tr
                            key={i}
                            className={`border-b border-white/[0.04] ${sev.row} ${highlighted ? "ring-1 ring-inset ring-[#42A5F5]/40" : ""}`}
                          >
                            <td className="max-w-[140px] truncate px-3 py-2 font-mono text-[11px] text-[#94A3B8]" title={displayValue(row.key)}>
                              {displayValue(row.key)}
                            </td>
                            <td className="max-w-[200px] truncate px-3 py-2 text-[#F87171]" title={displayValue(d.a_value)}>
                              {displayValue(d.a_value)}
                            </td>
                            <td className="max-w-[200px] truncate px-3 py-2 text-[#6EE7B7]" title={displayValue(d.b_value)}>
                              <InlineDiff a={d.a_value} b={d.b_value} />
                            </td>
                            <td className="px-3 py-2 align-top">
                              <span className={`mb-2 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sev.badge}`}>{sev.label}</span>
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setApplyCells((prev) => {
                                      const has = prev.some(
                                        (c) => JSON.stringify(c.key) === JSON.stringify(row.key) && c.a_column === d.a_column
                                      );
                                      if (has) {
                                        return prev.filter(
                                          (c) =>
                                            !(JSON.stringify(c.key) === JSON.stringify(row.key) && c.a_column === d.a_column)
                                        );
                                      }
                                      return [...prev, { key: row.key, a_column: d.a_column }];
                                    });
                                  }}
                                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                                    cellOn
                                      ? "border-[#42A5F5]/50 bg-[#1E88E5]/20 text-white"
                                      : "border-white/[0.10] bg-white/[0.04] text-white/90 hover:bg-white/[0.08]"
                                  }`}
                                >
                                  {cellOn ? "Using B" : "Use B"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setApplyCells((prev) =>
                                      prev.filter(
                                        (c) =>
                                          !(JSON.stringify(c.key) === JSON.stringify(row.key) && c.a_column === d.a_column)
                                      )
                                    )
                                  }
                                  className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-[#94A3B8] hover:bg-white/[0.06]"
                                >
                                  Keep A
                                </button>
                                <ManualEditInline
                                  onApply={(val) => {
                                    setApplyCells((prev) => {
                                      const filtered = prev.filter(
                                        (c) =>
                                          !(JSON.stringify(c.key) === JSON.stringify(row.key) && c.a_column === d.a_column)
                                      );
                                      return [...filtered, { key: row.key, a_column: d.a_column, value: val }];
                                    });
                                  }}
                                />
                                {typeMismatchAColumns.has(d.a_column) ? (
                                  <button
                                    type="button"
                                    disabled={typeFixLoading}
                                    title="Strict Fix for this column (full-column conversion + validation)."
                                    onClick={() => void fixColumnTypeStrict(d.a_column)}
                                    className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/18 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    Fix
                                  </button>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewHighlightKey(row.key);
                                  setApplyModifiedKeys((prev) => {
                                    const has = prev.some((x) => JSON.stringify(x) === JSON.stringify(row.key));
                                    if (has) return prev.filter((x) => JSON.stringify(x) !== JSON.stringify(row.key));
                                    return [...prev, row.key];
                                  });
                                }}
                                className="mt-2 text-[10px] text-[#64748B] underline hover:text-[#94A3B8]"
                              >
                                Align entire row
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              {reviewRows.length > 50 ? (
                <p className="mt-2 text-center text-[11px] text-[#64748B]">Showing first 50 rows for this column.</p>
              ) : null}
            </motion.section>
          ) : null}

          {/* Final actions (always shown so the flow never dead-ends) */}
          <div className="mt-10 flex flex-col gap-3 border-t border-white/[0.08] pt-8 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
            {!hasUserSelectionForApply ? (
              <p className="mb-1 w-full text-center text-[12px] text-[#A0AEC0] sm:order-first">
                Select cells, rows, or missing rows above, then preview or apply here.
              </p>
            ) : null}
            {noDifferences ? (
              <p className="mb-1 w-full text-center text-[12px] text-[#A0AEC0] sm:order-first">
                No differences found — you can still continue to preview/export the working copy.
              </p>
            ) : null}
            {hasUserSelectionForApply ? (
              <p className="mb-1 w-full text-center text-[12px] text-[#A0AEC0] sm:order-first">
                You're ready. View the final aligned dataset and results.
              </p>
            ) : null}
            <button
              type="button"
              disabled={!canApply || applyLoading || !hasUserSelectionForApply}
              onClick={() => {
                setConfirmOpen(true);
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] px-6 py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(30,136,229,0.55)] transition hover:scale-[1.02] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none sm:min-w-[280px]"
            >
              {applyLoading ? "Loading results…" : "View Results"}
            </button>
          </div>
        </div>

        {confirmOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-10">
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.10] bg-[#0b1628] shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
                <div>
                  <p className="text-[14px] font-semibold text-white">
                    Confirm view results
                  </p>
                  <p className="mt-1 text-[12px] text-[#A0AEC0]">Press Enter to confirm, Esc to cancel.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="rounded-lg border border-white/[0.10] bg-white/[0.03] p-2 text-white/90 hover:bg-white/[0.06]"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <div className="p-5">
                <p className="text-[13px] leading-relaxed text-[#E2E8F0]">
                  Apply alignment to Dataset A (working copy) and open the results page. Original sources are not modified.
                </p>
                <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(false)}
                    className="rounded-full border border-white/[0.12] bg-white/[0.03] px-5 py-2 text-[13px] font-semibold text-white/90 hover:bg-white/[0.06]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmOpen(false);
                      setApplyLoading(true);
                      setError(null);
                      const act = noDifferences ? { apply_modified_keys: [], add_missing_keys: [] } : buildAlignmentActions();
                      try {
                        const res = await applyAlignmentSync(sideA, sideB, config, act);
                        const finalRes: ApplySyncResult = (() => {
                          const base: ApplySyncResult = baselineBeforeA ? { ...res, before_dataset_a: baselineBeforeA } : res;
                          const addRen = sessionColumnsRenamed;
                          const addRem = sessionRowsRemoved;
                          const addAdd = sessionRowsAdded;
                          const addUpd = sessionRowsUpdated;
                          const addVal = sessionValuesChanged;
                          const addTyp = sessionTypesConverted;
                          const addCol = sessionColumnsAdded;
                          const baseStructured = base.change_log_structured ?? {
                            types_changed: [],
                            columns_added: [],
                            values_updated: [],
                            rows_added: [],
                            rows_removed: [],
                            cell_types_fixed: [],
                          };
                          const mergedRenames = [...(baseStructured.columns_renamed ?? []), ...sessionRenameEntries];
                          const mergedFlat = [
                            ...(base.change_log ?? []),
                            ...(sessionRenameEntries.length ? [{ kind: "columns_renamed", applied: sessionRenameEntries }] : []),
                          ];
                          return {
                            ...base,
                            result: {
                              ...base.result,
                              updated_rows: (base.result.updated_rows ?? 0) + addUpd,
                              changed_values: (base.result.changed_values ?? 0) + addVal,
                              added_rows: (base.result.added_rows ?? 0) + addAdd,
                              rows_removed: (base.result.rows_removed ?? 0) + addRem,
                              types_changed: (base.result.types_changed ?? 0) + addTyp,
                              columns_added: (base.result.columns_added ?? 0) + addCol,
                              columns_renamed: (base.result.columns_renamed ?? 0) + addRen,
                            },
                            change_log: mergedFlat,
                            change_log_structured: { ...baseStructured, columns_renamed: mergedRenames },
                          };
                        })();
                        navigate("/compare/sync/result", {
                          state: {
                            result: finalRes,
                            simulated: false,
                            applied: true,
                            dataset_a_file_type: getDatasetAFileType(sideA),
                          },
                        });
                      } catch (e) {
                        setError(e instanceof ApiError ? e.message : "Action failed.");
                      } finally {
                        setApplyLoading(false);
                      }
                    }}
                    data-align-confirm="true"
                    className="rounded-full bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] px-5 py-2 text-[13px] font-semibold text-white shadow-[0_8px_24px_-10px_rgba(30,136,229,0.55)] transition hover:scale-[1.02] hover:brightness-110"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {toastMessage ? (
          <div
            role="status"
            className="pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-emerald-400/25 bg-[#0b1628]/95 px-5 py-2.5 text-[13px] font-medium text-emerald-100 shadow-lg backdrop-blur-md"
          >
            {toastMessage}
          </div>
        ) : null}
      </motion.div>
    </div>
  );
}

function Kpi({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 shadow-ds-card backdrop-blur-[10px]">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E88E5]/35 to-[#42A5F5]/25 text-[#E3F2FD]">
          {icon}
        </div>
        <div>
          <p className="text-[12px] font-medium uppercase tracking-wide text-[#A0AEC0]">{label}</p>
          <p className="text-xl font-bold text-white">{value}</p>
        </div>
      </div>
    </div>
  );
}

function ManualEditInline({ onApply, disabled }: { onApply: (value: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-100 hover:bg-amber-500/15 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Edit manually
      </button>
    );
  }
  return (
    <span className="flex min-w-[220px] flex-1 items-center gap-2">
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Enter value"
        className="min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-black/30 px-2 py-1 text-[12px] text-white outline-none focus:border-[#42A5F5]/70"
      />
      <button
        type="button"
        onClick={() => {
          onApply(value);
          setOpen(false);
          setValue("");
        }}
        className="rounded-full border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/90 hover:bg-white/[0.06]"
      >
        Apply
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setValue("");
        }}
        className="rounded-full border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/90 hover:bg-white/[0.06]"
      >
        Cancel
      </button>
    </span>
  );
}


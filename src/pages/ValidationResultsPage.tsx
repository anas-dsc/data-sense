import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Loader2,
  RotateCcw,
  Search,
} from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import type { ColumnConfigMap } from "../components/config/columnConfigTypes";
import { ApiError } from "../lib/apiClient";
import { replaceTableData, type DbConnectionPayload } from "../lib/dbApi";
import { runValidation } from "../lib/validation/runValidation";
import { isSafeFixErrorType } from "../lib/validation/safeFixTypes";
import { smartFixValue, type SmartFixOptions } from "../lib/validation/smartFix";
import { validationErrorMessage } from "../lib/validation/validationMessages";
import {
  groupByErrorTypeGlobally,
  groupErrorsByTypeForColumn,
  totalErrorCountForColumn,
  type ValidationErrorRef,
} from "../lib/validation/validationAnalysisGrouping";
import type { ColumnValidationResult, ValidationError } from "../lib/validation/validateDataset";
import { deriveInitialValidationScope, type ValidationScope } from "../lib/validation/validationScope";
import { parseStrictDateString } from "../lib/validation/dateFieldValidation";
import {
  formatUtcMsForDisplay,
  type DateDisplayFormat,
  utcMsFromNativePickerValue,
  utcMsToDateInputValue,
  utcMsToDatetimeLocalValue,
} from "../lib/validation/dateUtcUi";

export type ValidationResultsState = {
  columns: string[];
  previewRows?: Record<string, unknown>[];
  fullData: Record<string, unknown>[];
  columnConfig: ColumnConfigMap;
  validationScope?: ValidationScope;
  source?: "upload" | "database";
  fileName?: string;
  table?: string;
  dbConnection?: DbConnectionPayload;
};

export type ModifiedRows = Record<string, Partial<Record<string, unknown>>>;

const PAGE_SIZE = 25;
const MAX_UNDO = 50;
const HIGHLIGHT_MS = 2800;

export type CellEditTarget =
  | { scope: "column"; column: string; rowIndex: number; errorType: string }
  | { scope: "global"; column: string; rowIndex: number; errorType: string };

type BulkPreviewState =
  | {
      kind: "safe";
      variant: "column";
      column: string;
      errorType: string;
      targets: { rowIndex: number; after: unknown }[];
      changingCount: number;
      sampleBefore: string;
      sampleAfter: string;
      selectionOnly: boolean;
    }
  | {
      kind: "safe";
      variant: "global";
      errorType: string;
      targets: { column: string; rowIndex: number; after: unknown }[];
      changingCount: number;
      sampleBefore: string;
      sampleAfter: string;
      selectionOnly: boolean;
    }
  | null;

function cloneRows(data: Record<string, unknown>[]): Record<string, unknown>[] {
  return JSON.parse(JSON.stringify(data)) as Record<string, unknown>[];
}

function cellValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a == null && b == null) return true;
  return String(a) === String(b);
}

function formatCell(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Value as editable plain text (raw). */
function rawToInputString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function parseInputToCellValue(text: string): unknown {
  const t = text;
  if (t === "") return "";
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try {
      return JSON.parse(t) as unknown;
    } catch {
      return t;
    }
  }
  return t;
}

function dateRulesForColumn(column: string, columnConfig: ColumnConfigMap): { format: DateDisplayFormat; includesTime: boolean } {
  const dr = columnConfig[column]?.rules?.date_rules;
  const format = (dr?.format ?? "YYYY-MM-DD") as DateDisplayFormat;
  const includesTime = Boolean(dr?.includes_time);
  return { format, includesTime };
}

/** Normalize cell text to the configured display string when opening a date edit; invalid → empty (picker from scratch). */
function initialDateEditDraft(raw: unknown, column: string, columnConfig: ColumnConfigMap): string {
  const { format, includesTime } = dateRulesForColumn(column, columnConfig);
  const s = rawToInputString(raw).trim();
  if (!s) return "";
  const d = parseStrictDateString(s, format, includesTime);
  if (!d) return "";
  return formatUtcMsForDisplay(d.getTime(), format, includesTime);
}

function DateCellInlineEditor({
  column,
  columnConfig,
  editDraft,
  setEditDraft,
}: {
  column: string;
  columnConfig: ColumnConfigMap;
  editDraft: string;
  setEditDraft: (s: string) => void;
}) {
  const { format, includesTime } = dateRulesForColumn(column, columnConfig);
  const dateRef = useRef<HTMLInputElement>(null);
  const dtRef = useRef<HTMLInputElement>(null);

  const utcMs = useMemo(() => {
    const t = editDraft.trim();
    if (!t) return null;
    const d = parseStrictDateString(t, format, includesTime);
    return d != null ? d.getTime() : null;
  }, [editDraft, format, includesTime]);

  const display = utcMs != null ? formatUtcMsForDisplay(utcMs, format, includesTime) : "";

  const openPicker = () => {
    if (includesTime) {
      dtRef.current?.showPicker?.();
      dtRef.current?.click();
    } else {
      dateRef.current?.showPicker?.();
      dateRef.current?.click();
    }
  };

  const applyNative = (raw: string) => {
    const ms = utcMsFromNativePickerValue(raw, includesTime);
    if (ms == null) return;
    setEditDraft(formatUtcMsForDisplay(ms, format, includesTime));
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={openPicker}
        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-md border border-white/20 bg-black/50 px-2 py-1.5 text-left transition hover:bg-white/[0.06]"
        aria-label={includesTime ? "Open date and time picker" : "Open date picker"}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-[#42A5F5]" aria-hidden />
          <span className={`truncate font-mono text-[12px] ${display ? "text-white" : "text-[#A0AEC0]/75"}`}>
            {display || "Select date…"}
          </span>
        </span>
      </button>
      {includesTime ? (
        <input
          ref={dtRef}
          type="datetime-local"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          value={utcMs != null ? utcMsToDatetimeLocalValue(utcMs) : ""}
          onChange={(e) => applyNative(e.target.value)}
        />
      ) : (
        <input
          ref={dateRef}
          type="date"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          value={utcMs != null ? utcMsToDateInputValue(utcMs) : ""}
          onChange={(e) => applyNative(e.target.value)}
        />
      )}
    </div>
  );
}

/** Full-row context: included validation columns in scope order, raw cell values only. */
function RowContextPanel({
  rowIndex,
  includedColumns,
  rows,
  highlightColumn,
}: {
  rowIndex: number;
  includedColumns: string[];
  rows: Record<string, unknown>[];
  highlightColumn: string;
}) {
  const row = rows[rowIndex];
  return (
    <div className="border-t border-[#42A5F5]/20 bg-[#070d18]/95 px-2 py-3 sm:px-4">
      <p className="mb-2 text-[12px] font-semibold tracking-wide text-white">Row {rowIndex} details</p>
      <div className="overflow-x-auto rounded-lg border border-white/[0.06]">
        <table className="w-full min-w-[520px] border-separate border-spacing-0 text-left text-[12px]">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#0a1420]/90 text-[11px] text-[#A0AEC0]">
              {includedColumns.map((col) => (
                <th
                  key={col}
                  className={`max-w-[10rem] whitespace-nowrap px-2 py-2 text-left font-semibold ${
                    col === highlightColumn ? "bg-[#1E88E5]/35 text-sky-100" : ""
                  }`}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {includedColumns.map((col) => (
                <td
                  key={col}
                  className={`max-w-[10rem] break-words border-t border-white/[0.05] px-2 py-2 align-top font-mono text-[12px] text-white/90 ${
                    col === highlightColumn ? "bg-[#1E88E5]/25 ring-1 ring-inset ring-[#42A5F5]/40" : ""
                  }`}
                >
                  {formatCell(row?.[col])}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function formatSuggestedFix(
  column: string,
  errorType: string,
  value: unknown,
  explicit: unknown | undefined,
  preview: (c: string, et: string, v: unknown) => string
): string {
  if (explicit !== undefined) return formatCell(explicit);
  return preview(column, errorType, value);
}

export function ValidationResultsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as ValidationResultsState | null;

  const columnConfig = state?.columnConfig ?? {};
  const columns = state?.columns ?? [];
  const validationScope = state?.validationScope ?? deriveInitialValidationScope(columns, columnConfig);

  const [originalFullData, setOriginalFullData] = useState<Record<string, unknown>[] | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>(() => state?.fullData ?? []);
  const [modifiedRows] = useState<ModifiedRows>({});
  const [undoStack, setUndoStack] = useState<Record<string, unknown>[][]>([]);
  const [highlightedCells, setHighlightedCells] = useState<Set<string>>(() => new Set());
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cellEdit, setCellEdit] = useState<CellEditTarget | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [bulkPreview, setBulkPreview] = useState<BulkPreviewState>(null);
  /** Selected cell keys `${column}:${rowIndex}` per group (`column::errorType` or `global::errorType`). */
  const [selectedCellsByGroup, setSelectedCellsByGroup] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!state?.fullData) return;
    setOriginalFullData(cloneRows(state.fullData));
  }, [state?.fullData]);

  const output = useMemo(
    () => runValidation({ columns, columnConfig, validationScope, rows }),
    [columns, columnConfig, validationScope, rows]
  );

  const effectiveColumns = output.effectiveColumns;
  const columnResults = output.columnResults;

  const [viewMode, setViewMode] = useState<"byColumn" | "byErrorType">("byColumn");
  const [selectedColumn, setSelectedColumn] = useState<string | null>(null);
  const [selectedGlobalErrorType, setSelectedGlobalErrorType] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [groupExpanded, setGroupExpanded] = useState<Record<string, boolean>>({});
  const [pageBySection, setPageBySection] = useState<Record<string, number>>({});

  useEffect(() => {
    setSearchQuery("");
  }, [viewMode]);

  useEffect(() => {
    if (!effectiveColumns.length) {
      setSelectedColumn(null);
      return;
    }
    if (selectedColumn && effectiveColumns.includes(selectedColumn)) return;
    const firstBad = effectiveColumns.find((c) => !columnResults[c]?.valid);
    setSelectedColumn(firstBad ?? effectiveColumns[0] ?? null);
  }, [effectiveColumns, columnResults, selectedColumn]);

  const globalErrorGroups = useMemo(
    () => groupByErrorTypeGlobally(columnResults, effectiveColumns),
    [columnResults, effectiveColumns]
  );

  useEffect(() => {
    if (viewMode !== "byErrorType") return;
    if (globalErrorGroups.size === 0) {
      setSelectedGlobalErrorType(null);
      return;
    }
    if (selectedGlobalErrorType && globalErrorGroups.has(selectedGlobalErrorType)) return;
    setSelectedGlobalErrorType([...globalErrorGroups.keys()][0] ?? null);
  }, [viewMode, globalErrorGroups, selectedGlobalErrorType]);

  const stats = useMemo(() => {
    let validCols = 0;
    let invalidCols = 0;
    let totalErrors = 0;
    for (const c of effectiveColumns) {
      const n = totalErrorCountForColumn(columnResults[c]);
      totalErrors += n;
      if (n === 0) validCols += 1;
      else invalidCols += 1;
    }
    return { validCols, invalidCols, totalErrors, totalColumns: effectiveColumns.length };
  }, [effectiveColumns, columnResults]);

  const editedCellCount = useMemo(() => {
    if (originalFullData && originalFullData.length === rows.length) {
      let c = 0;
      for (let i = 0; i < rows.length; i++) {
        for (const col of columns) {
          if (!cellValuesEqual(originalFullData[i]?.[col], rows[i]?.[col])) c++;
        }
      }
      return c;
    }
    return Object.values(modifiedRows).reduce((acc, cells) => acc + Object.keys(cells).length, 0);
  }, [rows, originalFullData, columns, modifiedRows]);

  const smartFixOptionsForColumn = useCallback(
    (col: string): SmartFixOptions => ({
      capitalizeMode: columnConfig[col]?.rules?.string_rules?.capitalize_mode ?? "first_latin",
    }),
    [columnConfig]
  );

  const suggestedFixPreview = useCallback(
    (col: string, errorType: string, value: unknown): string => {
      const opts = smartFixOptionsForColumn(col);
      try {
        const next = smartFixValue(errorType, value, opts);
        if (cellValuesEqual(value, next)) return "—";
        return formatCell(next);
      } catch {
        return "—";
      }
    },
    [smartFixOptionsForColumn]
  );

  const pushUndoSnapshot = useCallback(() => {
    setUndoStack((u) => [...u.slice(-(MAX_UNDO - 1)), cloneRows(rows)]);
  }, [rows]);

  const addHighlights = useCallback((keys: string[]) => {
    setHighlightedCells((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => next.add(k));
      return next;
    });
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedCells(new Set()), HIGHLIGHT_MS);
  }, []);

  const updateCell = useCallback(
    (rowIndex: number, column: string, value: unknown) => {
      pushUndoSnapshot();
      setRows((prev) => {
        const next = [...prev];
        next[rowIndex] = { ...next[rowIndex], [column]: value };
        return next;
      });
      addHighlights([`${rowIndex}:${column}`]);
      setCellEdit(null);
    },
    [pushUndoSnapshot, addHighlights]
  );

  const undoLast = useCallback(() => {
    setUndoStack((u) => {
      if (!u.length) return u;
      const snap = u[u.length - 1]!;
      setRows(snap);
      return u.slice(0, -1);
    });
  }, []);

  const openCellEdit = useCallback(
    (t: CellEditTarget) => {
      const raw = rows[t.rowIndex]?.[t.column];
      if (columnConfig[t.column]?.data_type === "Date") {
        setEditDraft(initialDateEditDraft(raw, t.column, columnConfig));
      } else {
        setEditDraft(rawToInputString(raw));
      }
      setCellEdit(t);
    },
    [rows, columnConfig]
  );

  const closeCellEdit = useCallback(() => setCellEdit(null), []);

  const saveManualEdit = useCallback(() => {
    if (!cellEdit) return;
    updateCell(cellEdit.rowIndex, cellEdit.column, parseInputToCellValue(editDraft));
  }, [cellEdit, editDraft, updateCell]);

  const applyAutomaticFixToDraft = useCallback(() => {
    if (!cellEdit) return;
    const raw = rows[cellEdit.rowIndex]?.[cellEdit.column];
    const opts = smartFixOptionsForColumn(cellEdit.column);
    const next = smartFixValue(cellEdit.errorType, raw, opts);
    const col = cellEdit.column;
    if (columnConfig[col]?.data_type === "Date") {
      setEditDraft(initialDateEditDraft(next, col, columnConfig));
    } else {
      setEditDraft(rawToInputString(next));
    }
  }, [cellEdit, rows, smartFixOptionsForColumn, columnConfig]);

  const startBulkSafePreview = useCallback(
    (column: string, errorType: string, list: ValidationError[], selectionOnly: boolean) => {
      if (!isSafeFixErrorType(errorType)) return;
      const groupKey = `${column}::${errorType}`;
      const selected = selectedCellsByGroup[groupKey];
      const filterSet = selectionOnly && selected?.length ? new Set(selected) : null;
      const opts = smartFixOptionsForColumn(column);
      const targets: { rowIndex: number; after: unknown }[] = [];
      let sampleBefore = "";
      let sampleAfter = "";
      for (const e of list) {
        const ck = `${column}:${e.rowIndex}`;
        if (filterSet && !filterSet.has(ck)) continue;
        const after = smartFixValue(errorType, e.value, opts);
        if (cellValuesEqual(e.value, after)) continue;
        targets.push({ rowIndex: e.rowIndex, after });
        if (!sampleBefore) {
          sampleBefore = rawToInputString(e.value);
          sampleAfter = rawToInputString(after);
        }
      }
      if (targets.length === 0) return;
      setBulkPreview({
        kind: "safe",
        variant: "column",
        column,
        errorType,
        targets,
        changingCount: targets.length,
        sampleBefore,
        sampleAfter,
        selectionOnly,
      });
    },
    [smartFixOptionsForColumn, selectedCellsByGroup]
  );

  const startBulkSafePreviewGlobal = useCallback(
    (errorType: string, list: ValidationErrorRef[], selectionOnly: boolean) => {
      if (!isSafeFixErrorType(errorType)) return;
      const groupKey = `global::${errorType}`;
      const selected = selectedCellsByGroup[groupKey];
      const filterSet = selectionOnly && selected?.length ? new Set(selected) : null;
      const targets: { column: string; rowIndex: number; after: unknown }[] = [];
      let sampleBefore = "";
      let sampleAfter = "";
      for (const e of list) {
        const ck = `${e.column}:${e.rowIndex}`;
        if (filterSet && !filterSet.has(ck)) continue;
        const opts = smartFixOptionsForColumn(e.column);
        const after = smartFixValue(errorType, e.value, opts);
        if (cellValuesEqual(e.value, after)) continue;
        targets.push({ column: e.column, rowIndex: e.rowIndex, after });
        if (!sampleBefore) {
          sampleBefore = rawToInputString(e.value);
          sampleAfter = rawToInputString(after);
        }
      }
      if (targets.length === 0) return;
      setBulkPreview({
        kind: "safe",
        variant: "global",
        errorType,
        targets,
        changingCount: targets.length,
        sampleBefore,
        sampleAfter,
        selectionOnly,
      });
    },
    [smartFixOptionsForColumn, selectedCellsByGroup]
  );

  const confirmBulkPreview = useCallback(() => {
    if (!bulkPreview || bulkPreview.kind !== "safe") return;
    pushUndoSnapshot();
    if (bulkPreview.variant === "column") {
      const { column, targets, errorType } = bulkPreview;
      setRows((prev) => {
        const next = [...prev];
        for (const t of targets) {
          next[t.rowIndex] = { ...next[t.rowIndex], [column]: t.after };
        }
        return next;
      });
      addHighlights(targets.map((t) => `${t.rowIndex}:${column}`));
      const gk = `${column}::${errorType}`;
      setSelectedCellsByGroup((s) => ({ ...s, [gk]: [] }));
    } else {
      const { targets, errorType } = bulkPreview;
      setRows((prev) => {
        const next = [...prev];
        for (const t of targets) {
          next[t.rowIndex] = { ...next[t.rowIndex], [t.column]: t.after };
        }
        return next;
      });
      addHighlights(targets.map((t) => `${t.rowIndex}:${t.column}`));
      const gk = `global::${errorType}`;
      setSelectedCellsByGroup((s) => ({ ...s, [gk]: [] }));
    }
    setBulkPreview(null);
  }, [bulkPreview, pushUndoSnapshot, addHighlights]);

  const toggleCellInGroup = useCallback((groupKey: string, column: string, rowIndex: number) => {
    const id = `${column}:${rowIndex}`;
    setSelectedCellsByGroup((prev) => {
      const cur = new Set(prev[groupKey] ?? []);
      if (cur.has(id)) cur.delete(id);
      else cur.add(id);
      return { ...prev, [groupKey]: [...cur] };
    });
  }, []);

  const selectAllCellsInGroup = useCallback((groupKey: string, cellIds: string[]) => {
    setSelectedCellsByGroup((prev) => ({ ...prev, [groupKey]: [...cellIds] }));
  }, []);

  const exportBaseName = state?.fileName?.replace(/\.[^.]+$/, "") ?? "dataset";

  const exportCleanedFile = useCallback(() => {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Data");
    XLSX.writeFile(wb, `${exportBaseName}_cleaned.xlsx`);
  }, [rows, exportBaseName]);

  const exportErrorReport = useCallback(() => {
    const reportRows: Record<string, unknown>[] = [];
    for (const col of effectiveColumns) {
      const cr = columnResults[col];
      if (cr?.columnConfigurationError) {
        reportRows.push({
          row_index: null,
          column: col,
          value: null,
          error_type: "column_configuration",
          message: cr.columnConfigurationError,
        });
      }
      for (const e of cr?.errors ?? []) {
        reportRows.push({
          row_index: e.rowIndex,
          column: col,
          value: e.value,
          error_type: e.errorType,
          message: validationErrorMessage(e.errorType),
        });
      }
    }
    const ws = XLSX.utils.json_to_sheet(reportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Errors");
    XLSX.writeFile(wb, `${exportBaseName}_errors.xlsx`);
  }, [effectiveColumns, columnResults, exportBaseName]);

  const exportChangeLog = useCallback(() => {
    const orig = originalFullData;
    const logRows: Record<string, unknown>[] = [];
    if (orig) {
      for (let i = 0; i < rows.length; i++) {
        for (const col of columns) {
          const before = orig[i]?.[col];
          const after = rows[i]?.[col];
          if (!cellValuesEqual(before, after)) {
            logRows.push({ row_index: i, column: col, before, after });
          }
        }
      }
    } else {
      for (const [k, cells] of Object.entries(modifiedRows)) {
        const i = Number(k);
        for (const [col, after] of Object.entries(cells)) {
          logRows.push({ row_index: i, column: col, before: "(baseline unavailable)", after });
        }
      }
    }
    const ws = XLSX.utils.json_to_sheet(logRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Changes");
    XLSX.writeFile(wb, `${exportBaseName}_changelog.xlsx`);
  }, [rows, columns, modifiedRows, exportBaseName]);

  const [dbLoading, setDbLoading] = useState(false);
  const [dbMessage, setDbMessage] = useState<string | null>(null);

  const pushToDatabase = useCallback(async () => {
    if (!state?.table || !state.dbConnection) return;
    setDbLoading(true);
    setDbMessage(null);
    try {
      const res = await replaceTableData(state.dbConnection, state.table, columns, rows);
      setDbMessage(`Updated database · ${res.row_count} row(s) written.`);
    } catch (e) {
      setDbMessage(e instanceof ApiError ? e.message : "Could not update the database.");
    } finally {
      setDbLoading(false);
    }
  }, [state?.table, state?.dbConnection, columns, rows]);

  const backToCriteriaState = useMemo(() => {
    if (!state) return null;
    return {
      source: state.source ?? ("upload" as const),
      fileName: state.fileName,
      table: state.table,
      columns: state.columns,
      previewRows: state.previewRows ?? [],
      fullData: rows,
      columnConfig: state.columnConfig,
      validationScope,
      dbConnection: state.dbConnection,
    };
  }, [state, rows, validationScope]);

  const canUndo = undoStack.length > 0;

  const toggleGroup = (key: string) => {
    setGroupExpanded((prev) => {
      const expanded = prev[key] !== false;
      return { ...prev, [key]: !expanded };
    });
  };

  const filterRows = <T extends { value: unknown }>(list: T[]): T[] => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => formatCell(r.value).toLowerCase().includes(q));
  };

  if (!state) {
    return (
      <div className="relative min-h-screen overflow-hidden">
        <DashboardBackground />
        <div className="relative z-10 mx-auto max-w-4xl px-4 py-12 text-center text-[#A0AEC0]">No results to show. Start from Analyze.</div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div
        className="relative z-10 mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-10"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          {backToCriteriaState ? (
            <button
              type="button"
              onClick={() => navigate("/configure", { state: backToCriteriaState })}
              className="inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back to configure
            </button>
          ) : (
            <Link to="/analyze" className="inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back to analyze
            </Link>
          )}
        </div>

        <header className="mt-8 border-b border-white/[0.08] pb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#A0AEC0]">Validation results</p>
          <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex rounded-xl border border-white/[0.1] bg-black/20 p-1">
              <button
                type="button"
                onClick={() => setViewMode("byColumn")}
                className={`rounded-lg px-4 py-2 text-[13px] font-semibold transition ${
                  viewMode === "byColumn"
                    ? "bg-[#1E88E5]/35 text-white shadow-inner"
                    : "text-[#A0AEC0] hover:text-white"
                }`}
              >
                By Column
              </button>
              <button
                type="button"
                onClick={() => setViewMode("byErrorType")}
                className={`rounded-lg px-4 py-2 text-[13px] font-semibold transition ${
                  viewMode === "byErrorType"
                    ? "bg-[#1E88E5]/35 text-white shadow-inner"
                    : "text-[#A0AEC0] hover:text-white"
                }`}
              >
                By Error Type
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#A0AEC0]">
              <span>
                {rows.length} rows · {stats.totalColumns} columns in scope
              </span>
            </div>
          </div>

          {effectiveColumns.length > 0 ? (
            <div className="mt-5 flex flex-wrap gap-2">
              {effectiveColumns.map((c) => {
                const n = totalErrorCountForColumn(columnResults[c]);
                const ok = n === 0;
                return (
                  <div
                    key={c}
                    className={`max-w-[min(100%,220px)] truncate rounded-full border px-3 py-1.5 text-[12px] font-medium ${
                      ok
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                        : "border-red-500/40 bg-red-500/10 text-red-200"
                    }`}
                    title={c}
                  >
                    <span className="mr-1.5">{ok ? "✅" : "❌"}</span>
                    <span className="truncate">{c}</span>
                    {!ok ? <span className="ml-1 tabular-nums opacity-90">({n})</span> : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </header>

        <div className="mx-auto mt-6 grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryCard label="Total columns" value={stats.totalColumns} />
          <SummaryCard label="Valid columns" value={stats.validCols} accent="emerald" />
          <SummaryCard label="Columns with errors" value={stats.invalidCols} accent="rose" />
          <SummaryCard label="Total errors" value={stats.totalErrors} accent="neutral" />
        </div>

        <div className="mx-auto mt-6 flex max-w-4xl flex-col gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#A0AEC0]">
            <span>
              <span className="font-medium text-white/90">{editedCellCount}</span> cell(s) edited
            </span>
            <button
              type="button"
              disabled={!canUndo}
              onClick={undoLast}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Undo last change
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportCleanedFile}
              className="inline-flex items-center gap-2 rounded-lg border border-[#42A5F5]/40 bg-[#1E88E5]/20 px-3 py-2 text-[12px] font-semibold text-[#90CAF9] transition hover:bg-[#1E88E5]/30 sm:text-[13px]"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden />
              Cleaned data
            </button>
            <button
              type="button"
              onClick={exportErrorReport}
              className="inline-flex items-center gap-2 rounded-lg border border-white/[0.14] bg-white/[0.05] px-3 py-2 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.08] sm:text-[13px]"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden />
              Error report
            </button>
            <button
              type="button"
              onClick={exportChangeLog}
              className="inline-flex items-center gap-2 rounded-lg border border-white/[0.14] bg-white/[0.05] px-3 py-2 text-[12px] font-semibold text-white/90 transition hover:bg-white/[0.08] sm:text-[13px]"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden />
              Change log
            </button>
            {state.source === "database" && state.dbConnection && state.table ? (
              <button
                type="button"
                disabled={dbLoading}
                onClick={() => void pushToDatabase()}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-4 py-2 text-[13px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                {dbLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Database className="h-4 w-4" aria-hidden />}
                Update database
              </button>
            ) : null}
          </div>
        </div>
        {dbMessage ? <p className="mx-auto mt-2 max-w-4xl text-center text-[13px] text-[#A0AEC0]">{dbMessage}</p> : null}

        {bulkPreview ? (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-preview-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#0f172a] p-6 shadow-2xl">
              <h3 id="bulk-preview-title" className="text-lg font-semibold text-white">
                Apply safe fix
              </h3>
              <p className="mt-2 text-[13px] text-[#A0AEC0]">
                <span className="font-semibold text-white">{bulkPreview.changingCount}</span> row(s) will be updated
                {bulkPreview.selectionOnly ? <span> (selected only)</span> : null}.
              </p>
              <div className="mt-4 space-y-2 rounded-lg border border-white/[0.08] bg-black/30 px-3 py-3 font-mono text-[12px] leading-relaxed text-white/90">
                <div>
                  <span className="text-[#A0AEC0]">Before — </span>
                  <span className="break-all">{bulkPreview.sampleBefore || "—"}</span>
                </div>
                <div>
                  <span className="text-[#A0AEC0]">After — </span>
                  <span className="break-all text-emerald-200/95">{bulkPreview.sampleAfter || "—"}</span>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBulkPreview(null)}
                  className="rounded-lg border border-white/[0.14] bg-white/[0.05] px-4 py-2 text-[13px] font-semibold text-white/90 hover:bg-white/[0.08]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmBulkPreview}
                  className="rounded-lg border border-[#42A5F5]/40 bg-[#1E88E5]/25 px-4 py-2 text-[13px] font-semibold text-[#90CAF9] hover:bg-[#1E88E5]/35"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {effectiveColumns.length === 0 ? (
          <p className="mt-10 text-center text-[15px] text-[#A0AEC0]">No columns selected for validation. Go back and enable at least one column.</p>
        ) : (
          <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(260px,300px)_1fr]">
            <aside className="rounded-2xl border border-white/[0.08] bg-[#0f172a]/80 p-4 shadow-ds-card backdrop-blur-[10px]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">
                {viewMode === "byColumn" ? "By column" : "By error type"}
              </p>
              {viewMode === "byColumn" ? (
                <ul className="mt-3 space-y-1">
                  {effectiveColumns.map((c) => {
                    const n = totalErrorCountForColumn(columnResults[c]);
                    const ok = n === 0;
                    const active = c === selectedColumn;
                    return (
                      <li key={c}>
                        <button
                          type="button"
                          onClick={() => setSelectedColumn(c)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-[14px] transition ${
                            active
                              ? "border-[#42A5F5]/50 bg-[#1E88E5]/20 text-white"
                              : "border-transparent bg-white/[0.02] text-white/90 hover:bg-white/[0.05]"
                          }`}
                        >
                          <span className="min-w-0 truncate font-medium">{c}</span>
                          <span className={`shrink-0 text-[12px] font-medium ${ok ? "text-emerald-400" : "text-red-400"}`}>
                            {ok ? "OK" : `${n} errors`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : globalErrorGroups.size === 0 ? (
                <p className="mt-3 text-[13px] text-[#A0AEC0]">No errors across validated columns.</p>
              ) : (
                <ul className="mt-3 space-y-1">
                  {[...globalErrorGroups.entries()].map(([et, list]) => {
                    const active = et === selectedGlobalErrorType;
                    return (
                      <li key={et}>
                        <button
                          type="button"
                          onClick={() => setSelectedGlobalErrorType(et)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-[14px] transition ${
                            active
                              ? "border-[#42A5F5]/50 bg-[#1E88E5]/20 text-white"
                              : "border-transparent bg-white/[0.02] text-white/90 hover:bg-white/[0.05]"
                          }`}
                        >
                          <span className="min-w-0 truncate font-mono text-[13px]">{et}</span>
                          <span className="shrink-0 text-[12px] font-medium text-red-400">{list.length} rows</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>

            <section className="min-w-0 rounded-2xl border border-white/[0.08] bg-[#0f172a]/60 p-5 shadow-ds-card backdrop-blur-[10px]">
              {viewMode === "byColumn" && selectedColumn ? (
                <ColumnModePanel
                  column={selectedColumn}
                  columnResult={columnResults[selectedColumn]}
                  columnConfig={columnConfig}
                  effectiveColumns={effectiveColumns}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  groupExpanded={groupExpanded}
                  toggleGroup={toggleGroup}
                  pageBySection={pageBySection}
                  setPageBySection={setPageBySection}
                  suggestedFixPreview={suggestedFixPreview}
                  filterRows={filterRows}
                  rows={rows}
                  highlightedCells={highlightedCells}
                  cellEdit={cellEdit}
                  openCellEdit={openCellEdit}
                  closeCellEdit={closeCellEdit}
                  editDraft={editDraft}
                  setEditDraft={setEditDraft}
                  saveManualEdit={saveManualEdit}
                  applyAutomaticFixToDraft={applyAutomaticFixToDraft}
                  startBulkSafePreview={startBulkSafePreview}
                  selectedCellsByGroup={selectedCellsByGroup}
                  toggleCellInGroup={toggleCellInGroup}
                  selectAllCellsInGroup={selectAllCellsInGroup}
                />
              ) : viewMode === "byErrorType" && selectedGlobalErrorType ? (
                <ErrorTypeModePanel
                  errorType={selectedGlobalErrorType}
                  errorRefs={globalErrorGroups.get(selectedGlobalErrorType) ?? []}
                  columnConfig={columnConfig}
                  effectiveColumns={effectiveColumns}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  pageBySection={pageBySection}
                  setPageBySection={setPageBySection}
                  suggestedFixPreview={suggestedFixPreview}
                  filterRows={filterRows}
                  dataRows={rows}
                  highlightedCells={highlightedCells}
                  cellEdit={cellEdit}
                  openCellEdit={openCellEdit}
                  closeCellEdit={closeCellEdit}
                  editDraft={editDraft}
                  setEditDraft={setEditDraft}
                  saveManualEdit={saveManualEdit}
                  applyAutomaticFixToDraft={applyAutomaticFixToDraft}
                  startBulkSafePreviewGlobal={startBulkSafePreviewGlobal}
                  selectedCellsByGroup={selectedCellsByGroup}
                  toggleCellInGroup={toggleCellInGroup}
                  selectAllCellsInGroup={selectAllCellsInGroup}
                />
              ) : (
                <p className="text-center text-[14px] text-[#A0AEC0]">Select an item from the list.</p>
              )}
            </section>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function ColumnModePanel({
  column,
  columnResult,
  columnConfig,
  effectiveColumns,
  searchQuery,
  setSearchQuery,
  groupExpanded,
  toggleGroup,
  pageBySection,
  setPageBySection,
  suggestedFixPreview,
  filterRows,
  rows,
  highlightedCells,
  cellEdit,
  openCellEdit,
  closeCellEdit,
  editDraft,
  setEditDraft,
  saveManualEdit,
  applyAutomaticFixToDraft,
  startBulkSafePreview,
  selectedCellsByGroup,
  toggleCellInGroup,
  selectAllCellsInGroup,
}: {
  column: string;
  columnResult: ColumnValidationResult | undefined;
  columnConfig: ColumnConfigMap;
  effectiveColumns: string[];
  searchQuery: string;
  setSearchQuery: (s: string) => void;
  groupExpanded: Record<string, boolean>;
  toggleGroup: (key: string) => void;
  pageBySection: Record<string, number>;
  setPageBySection: Dispatch<SetStateAction<Record<string, number>>>;
  suggestedFixPreview: (col: string, errorType: string, value: unknown) => string;
  filterRows: <T extends { value: unknown }>(list: T[]) => T[];
  rows: Record<string, unknown>[];
  highlightedCells: Set<string>;
  cellEdit: CellEditTarget | null;
  openCellEdit: (t: CellEditTarget) => void;
  closeCellEdit: () => void;
  editDraft: string;
  setEditDraft: (s: string) => void;
  saveManualEdit: () => void;
  applyAutomaticFixToDraft: () => void;
  startBulkSafePreview: (column: string, errorType: string, list: ValidationError[], selectionOnly: boolean) => void;
  selectedCellsByGroup: Record<string, string[]>;
  toggleCellInGroup: (groupKey: string, column: string, rowIndex: number) => void;
  selectAllCellsInGroup: (groupKey: string, cellIds: string[]) => void;
}) {
  const errors = columnResult?.errors ?? [];
  const cfgErr = columnResult?.columnConfigurationError;
  const n = totalErrorCountForColumn(columnResult);
  const grouped = useMemo(() => groupErrorsByTypeForColumn(errors), [errors]);
  const [rowDetailOpen, setRowDetailOpen] = useState<Set<string>>(() => new Set());
  const toggleRowDetail = (detailKey: string) => {
    setRowDetailOpen((prev) => {
      const next = new Set(prev);
      if (next.has(detailKey)) next.delete(detailKey);
      else next.add(detailKey);
      return next;
    });
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
        <h2 className="text-lg font-semibold text-white">
          {column}
          {n === 0 ? (
            <span className="ml-2 text-[14px] font-medium text-emerald-300">— OK</span>
          ) : (
            <span className="ml-2 text-[14px] font-medium text-red-300">
              — {n} error{n === 1 ? "" : "s"}
            </span>
          )}
        </h2>
        <p className="text-[13px] text-[#A0AEC0]">
          Type: <span className="text-white/90">{columnConfig[column]?.data_type ?? "—"}</span>
        </p>
      </div>

      {cfgErr ? (
        <div className="mt-4 rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-[13px] text-red-100" role="alert">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-red-200/90">Column configuration issue</p>
          <p className="mt-1">{cfgErr}</p>
        </div>
      ) : null}

      <div className="mt-4 border-b border-white/[0.06] pb-4">
        <label className="relative flex min-w-[200px] max-w-xl items-center gap-2 rounded-lg border border-white/[0.1] bg-black/25 px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[#A0AEC0]" aria-hidden />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter rows…"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-[#A0AEC0]/70"
          />
        </label>
      </div>

      {errors.length === 0 && !cfgErr ? (
        <p className="mt-8 text-center text-[15px] text-emerald-300/90">No errors in this column.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {[...grouped.entries()].map(([errorType, list]) => {
            const key = `col:${column}:${errorType}`;
            const expanded = groupExpanded[key] !== false;
            const filtered = filterRows(list.map((e) => ({ ...e, value: e.value })));
            const page = pageBySection[key] ?? 0;
            const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
            const safePage = Math.min(page, totalPages - 1);
            const slice = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
            const safe = isSafeFixErrorType(errorType);
            const selKey = `${column}::${errorType}`;
            const selected = selectedCellsByGroup[selKey] ?? [];
            const allIds = list.map((e) => `${column}:${e.rowIndex}`);
            const allSelected = list.length > 0 && selected.length === allIds.length && allIds.every((id) => selected.includes(id));

            return (
              <div key={errorType} className="overflow-hidden rounded-xl border border-white/[0.08] bg-black/20">
                <button
                  type="button"
                  onClick={() => toggleGroup(key)}
                  className="flex w-full items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3 text-left"
                >
                  <span className="flex min-w-0 items-center gap-2 font-semibold text-white">
                    {expanded ? <ChevronDown className="h-4 w-4 shrink-0 text-[#A0AEC0]" /> : <ChevronRight className="h-4 w-4 shrink-0 text-[#A0AEC0]" />}
                    <span className="font-mono text-[13px] text-red-200/95">{errorType}</span>
                    <span className="text-[13px] font-normal text-[#A0AEC0]">({list.length} rows)</span>
                  </span>
                </button>
                {expanded ? (
                  <>
                    {safe ? (
                      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] bg-[#0a1420]/50 px-4 py-2">
                        <button
                          type="button"
                          onClick={() => startBulkSafePreview(column, errorType, list, false)}
                          className="rounded-lg border border-[#42A5F5]/35 bg-[#1E88E5]/20 px-3 py-1.5 text-[12px] font-semibold text-[#90CAF9] hover:bg-[#1E88E5]/30"
                        >
                          Apply to all rows
                        </button>
                        <button
                          type="button"
                          disabled={selected.length === 0}
                          onClick={() => startBulkSafePreview(column, errorType, list, true)}
                          className="rounded-lg border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-[12px] font-semibold text-white/90 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Apply to selected
                        </button>
                        <span className="text-[11px] text-[#A0AEC0]">
                          {selected.length} selected · {list.length} in group
                        </span>
                      </div>
                    ) : null}
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-[13px]">
                        <thead className="border-b border-white/[0.08] bg-[#0a1420]/90">
                          <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#A0AEC0]">
                            <th className="w-10 px-3 py-2">
                              <input
                                type="checkbox"
                                className="h-3.5 w-3.5 rounded border-white/30"
                                checked={allSelected}
                                onChange={() => selectAllCellsInGroup(selKey, allSelected ? [] : allIds)}
                                title="Select all in group"
                                disabled={list.length === 0}
                              />
                            </th>
                            <th className="px-3 py-2">Row</th>
                            <th className="px-3 py-2">Current value</th>
                            <th className="px-3 py-2">Suggested fix</th>
                            <th className="px-3 py-2 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {slice.map((e, i) => {
                            const cellKey = `${e.rowIndex}:${column}`;
                            const hi = highlightedCells.has(cellKey);
                            const isEditing =
                              cellEdit?.scope === "column" &&
                              cellEdit.column === column &&
                              cellEdit.rowIndex === e.rowIndex &&
                              cellEdit.errorType === errorType;
                            const cid = `${column}:${e.rowIndex}`;
                            const rowSelected = selected.includes(cid);
                            const detailKey = `${errorType}::${e.rowIndex}`;
                            const detailExpanded = rowDetailOpen.has(detailKey);
                            return (
                              <Fragment key={`${e.rowIndex}-${errorType}-${i}`}>
                                <tr className="border-t border-white/[0.05]">
                                  <td className="px-3 py-2 align-top">
                                    <input
                                      type="checkbox"
                                      className="h-3.5 w-3.5 rounded border-white/30"
                                      checked={rowSelected}
                                      onChange={() => toggleCellInGroup(selKey, column, e.rowIndex)}
                                    />
                                  </td>
                                  <td className="px-3 py-2 align-top tabular-nums text-[#A0AEC0]">{e.rowIndex}</td>
                                  <td
                                    className={`max-w-[min(100%,18rem)] break-words px-3 py-2 text-white/90 ${
                                      hi ? "bg-amber-500/15 ring-1 ring-inset ring-amber-400/35" : ""
                                    }`}
                                  >
                                    {isEditing ? (
                                      <div className="flex flex-col gap-2">
                                        {columnConfig[column]?.data_type === "Date" ? (
                                          <DateCellInlineEditor
                                            column={column}
                                            columnConfig={columnConfig}
                                            editDraft={editDraft}
                                            setEditDraft={setEditDraft}
                                          />
                                        ) : (
                                          <input
                                            value={editDraft}
                                            onChange={(ev) => setEditDraft(ev.target.value)}
                                            className="w-full min-w-0 rounded-md border border-white/20 bg-black/50 px-2 py-1.5 font-mono text-[12px] text-white outline-none focus:border-[#42A5F5]/50"
                                          />
                                        )}
                                        <div className="flex flex-wrap gap-2">
                                          {safe ? (
                                            <button
                                              type="button"
                                              onClick={applyAutomaticFixToDraft}
                                              className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-200"
                                            >
                                              Apply automatic fix
                                            </button>
                                          ) : null}
                                          <button
                                            type="button"
                                            onClick={saveManualEdit}
                                            className="rounded border border-[#42A5F5]/40 bg-[#1E88E5]/25 px-2 py-1 text-[11px] font-medium text-[#90CAF9]"
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            onClick={closeCellEdit}
                                            className="rounded border border-white/[0.12] px-2 py-1 text-[11px] text-[#A0AEC0] hover:text-white"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      formatCell(rows[e.rowIndex]?.[column] ?? e.value)
                                    )}
                                  </td>
                                  <td className="max-w-[14rem] break-words px-3 py-2 text-emerald-200/90">
                                    {formatSuggestedFix(column, errorType, e.value, e.suggestedFix, suggestedFixPreview)}
                                  </td>
                                  <td className="px-3 py-2 text-right align-top">
                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => toggleRowDetail(detailKey)}
                                        className="rounded-md border border-white/[0.14] bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-[#A0AEC0] hover:bg-white/[0.1] hover:text-white"
                                        aria-expanded={detailExpanded}
                                      >
                                        {detailExpanded ? "Hide row" : "View Row"}
                                      </button>
                                      {!isEditing ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openCellEdit({
                                              scope: "column",
                                              column,
                                              rowIndex: e.rowIndex,
                                              errorType,
                                            })
                                          }
                                          className="rounded-md border border-[#42A5F5]/35 bg-[#1E88E5]/20 px-2.5 py-1 text-[12px] font-medium text-[#90CAF9] hover:bg-[#1E88E5]/35"
                                        >
                                          {safe ? "Fix" : "Edit"}
                                        </button>
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                                {detailExpanded ? (
                                  <tr className="border-t border-white/[0.06]">
                                    <td colSpan={5} className="p-0">
                                      <RowContextPanel
                                        rowIndex={e.rowIndex}
                                        includedColumns={effectiveColumns}
                                        rows={rows}
                                        highlightColumn={column}
                                      />
                                    </td>
                                  </tr>
                                ) : null}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                      {totalPages > 1 ? (
                        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/[0.06] px-3 py-2 text-[12px] text-[#A0AEC0]">
                          <button
                            type="button"
                            disabled={safePage <= 0}
                            onClick={() => setPageBySection((p) => ({ ...p, [key]: Math.max(0, safePage - 1) }))}
                            className="rounded border border-white/[0.1] px-2 py-1 disabled:opacity-30"
                          >
                            Previous
                          </button>
                          <span className="tabular-nums">
                            {safePage + 1} / {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safePage >= totalPages - 1}
                            onClick={() => setPageBySection((p) => ({ ...p, [key]: Math.min(totalPages - 1, safePage + 1) }))}
                            className="rounded border border-white/[0.1] px-2 py-1 disabled:opacity-30"
                          >
                            Next
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function ErrorTypeModePanel({
  errorType,
  errorRefs,
  columnConfig,
  effectiveColumns,
  searchQuery,
  setSearchQuery,
  pageBySection,
  setPageBySection,
  suggestedFixPreview,
  filterRows,
  dataRows,
  highlightedCells,
  cellEdit,
  openCellEdit,
  closeCellEdit,
  editDraft,
  setEditDraft,
  saveManualEdit,
  applyAutomaticFixToDraft,
  startBulkSafePreviewGlobal,
  selectedCellsByGroup,
  toggleCellInGroup,
  selectAllCellsInGroup,
}: {
  errorType: string;
  errorRefs: ValidationErrorRef[];
  columnConfig: ColumnConfigMap;
  effectiveColumns: string[];
  searchQuery: string;
  setSearchQuery: (s: string) => void;
  pageBySection: Record<string, number>;
  setPageBySection: Dispatch<SetStateAction<Record<string, number>>>;
  suggestedFixPreview: (col: string, errorType: string, value: unknown) => string;
  filterRows: <T extends { value: unknown }>(list: T[]) => T[];
  dataRows: Record<string, unknown>[];
  highlightedCells: Set<string>;
  cellEdit: CellEditTarget | null;
  openCellEdit: (t: CellEditTarget) => void;
  closeCellEdit: () => void;
  editDraft: string;
  setEditDraft: (s: string) => void;
  saveManualEdit: () => void;
  applyAutomaticFixToDraft: () => void;
  startBulkSafePreviewGlobal: (errorType: string, list: ValidationErrorRef[], selectionOnly: boolean) => void;
  selectedCellsByGroup: Record<string, string[]>;
  toggleCellInGroup: (groupKey: string, column: string, rowIndex: number) => void;
  selectAllCellsInGroup: (groupKey: string, cellIds: string[]) => void;
}) {
  const key = `global:${errorType}`;
  const filtered = filterRows(errorRefs);
  const page = pageBySection[key] ?? 0;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const slice = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const safe = isSafeFixErrorType(errorType);
  const selKey = `global::${errorType}`;
  const selected = selectedCellsByGroup[selKey] ?? [];
  const allIds = errorRefs.map((r) => `${r.column}:${r.rowIndex}`);
  const allSelected =
    errorRefs.length > 0 && selected.length === allIds.length && allIds.every((id) => selected.includes(id));

  const [rowDetailOpen, setRowDetailOpen] = useState<Set<string>>(() => new Set());
  const toggleRowDetail = (detailKey: string) => {
    setRowDetailOpen((prev) => {
      const next = new Set(prev);
      if (next.has(detailKey)) next.delete(detailKey);
      else next.add(detailKey);
      return next;
    });
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
        <h2 className="text-lg font-semibold text-white">
          <span className="font-mono text-red-200/95">{errorType}</span>
          <span className="ml-2 text-[14px] font-medium text-red-300">— {errorRefs.length} rows</span>
        </h2>
      </div>
      {safe ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-white/[0.06] pb-4">
          <button
            type="button"
            onClick={() => startBulkSafePreviewGlobal(errorType, errorRefs, false)}
            className="rounded-lg border border-[#42A5F5]/35 bg-[#1E88E5]/20 px-3 py-1.5 text-[12px] font-semibold text-[#90CAF9] hover:bg-[#1E88E5]/30"
          >
            Apply to all rows
          </button>
          <button
            type="button"
            disabled={selected.length === 0}
            onClick={() => startBulkSafePreviewGlobal(errorType, errorRefs, true)}
            className="rounded-lg border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-[12px] font-semibold text-white/90 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Apply to selected
          </button>
          <span className="text-[11px] text-[#A0AEC0]">
            {selected.length} selected · {errorRefs.length} total
          </span>
        </div>
      ) : null}
      <div className="mt-4 border-b border-white/[0.06] pb-4">
        <label className="relative flex min-w-[200px] max-w-xl items-center gap-2 rounded-lg border border-white/[0.1] bg-black/25 px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-[#A0AEC0]" aria-hidden />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter rows…"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-[#A0AEC0]/70"
          />
        </label>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-[13px]">
          <thead className="border-b border-white/[0.08] bg-[#0a1420]/90">
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#A0AEC0]">
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded border-white/30"
                  checked={allSelected}
                  onChange={() => selectAllCellsInGroup(selKey, allSelected ? [] : allIds)}
                  disabled={errorRefs.length === 0}
                  title="Select all"
                />
              </th>
              <th className="px-3 py-2">Column</th>
              <th className="px-3 py-2">Row</th>
              <th className="px-3 py-2">Value</th>
              <th className="px-3 py-2">Suggested fix</th>
              <th className="px-3 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((r, i) => {
              const cellKey = `${r.rowIndex}:${r.column}`;
              const hi = highlightedCells.has(cellKey);
              const isEditing =
                cellEdit?.scope === "global" &&
                cellEdit.column === r.column &&
                cellEdit.rowIndex === r.rowIndex &&
                cellEdit.errorType === errorType;
              const cid = `${r.column}:${r.rowIndex}`;
              const rowSelected = selected.includes(cid);
              const detailKey = `${r.column}::${r.rowIndex}`;
              const detailExpanded = rowDetailOpen.has(detailKey);
              return (
                <Fragment key={`${r.column}-${r.rowIndex}-${i}`}>
                  <tr className="border-t border-white/[0.05]">
                    <td className="px-3 py-2 align-top">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-white/30"
                        checked={rowSelected}
                        onChange={() => toggleCellInGroup(selKey, r.column, r.rowIndex)}
                      />
                    </td>
                    <td className="px-3 py-2 font-medium text-white/90">{r.column}</td>
                    <td className="px-3 py-2 tabular-nums text-[#A0AEC0]">{r.rowIndex}</td>
                    <td
                      className={`max-w-[12rem] break-words px-3 py-2 ${
                        hi ? "bg-amber-500/15 ring-1 ring-inset ring-amber-400/35" : ""
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex flex-col gap-2">
                          {columnConfig[r.column]?.data_type === "Date" ? (
                            <DateCellInlineEditor
                              column={r.column}
                              columnConfig={columnConfig}
                              editDraft={editDraft}
                              setEditDraft={setEditDraft}
                            />
                          ) : (
                            <input
                              value={editDraft}
                              onChange={(ev) => setEditDraft(ev.target.value)}
                              className="w-full min-w-0 rounded-md border border-white/20 bg-black/50 px-2 py-1.5 font-mono text-[12px] text-white outline-none focus:border-[#42A5F5]/50"
                            />
                          )}
                          <div className="flex flex-wrap gap-2">
                            {safe ? (
                              <button
                                type="button"
                                onClick={applyAutomaticFixToDraft}
                                className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-200"
                              >
                                Apply automatic fix
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={saveManualEdit}
                              className="rounded border border-[#42A5F5]/40 bg-[#1E88E5]/25 px-2 py-1 text-[11px] font-medium text-[#90CAF9]"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={closeCellEdit}
                              className="rounded border border-white/[0.12] px-2 py-1 text-[11px] text-[#A0AEC0] hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        formatCell(dataRows[r.rowIndex]?.[r.column] ?? r.value)
                      )}
                    </td>
                    <td className="max-w-[12rem] break-words px-3 py-2 text-emerald-200/90">
                      {formatSuggestedFix(r.column, errorType, r.value, r.suggestedFix, suggestedFixPreview)}
                    </td>
                    <td className="px-3 py-2 text-right align-top">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleRowDetail(detailKey)}
                          className="rounded-md border border-white/[0.14] bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-[#A0AEC0] hover:bg-white/[0.1] hover:text-white"
                          aria-expanded={detailExpanded}
                        >
                          {detailExpanded ? "Hide row" : "View Row"}
                        </button>
                        {!isEditing ? (
                          <button
                            type="button"
                            onClick={() =>
                              openCellEdit({
                                scope: "global",
                                column: r.column,
                                rowIndex: r.rowIndex,
                                errorType,
                              })
                            }
                            className="rounded-md border border-[#42A5F5]/35 bg-[#1E88E5]/20 px-2.5 py-1 text-[12px] font-medium text-[#90CAF9] hover:bg-[#1E88E5]/35"
                          >
                            {safe ? "Fix" : "Edit"}
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                  {detailExpanded ? (
                    <tr className="border-t border-white/[0.06]">
                      <td colSpan={6} className="p-0">
                        <RowContextPanel
                          rowIndex={r.rowIndex}
                          includedColumns={effectiveColumns}
                          rows={dataRows}
                          highlightColumn={r.column}
                        />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/[0.06] py-2 text-[12px] text-[#A0AEC0]">
            <button
              type="button"
              disabled={safePage <= 0}
              onClick={() => setPageBySection((p) => ({ ...p, [key]: Math.max(0, safePage - 1) }))}
              className="rounded border border-white/[0.1] px-2 py-1 disabled:opacity-30"
            >
              Previous
            </button>
            <span className="tabular-nums">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPageBySection((p) => ({ ...p, [key]: Math.min(totalPages - 1, safePage + 1) }))}
              className="rounded border border-white/[0.1] px-2 py-1 disabled:opacity-30"
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}

function SummaryCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent?: "emerald" | "rose" | "neutral";
}) {
  const valueClass =
    accent === "emerald" ? "text-emerald-300" : accent === "rose" ? "text-red-300" : "text-slate-100";
  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-center backdrop-blur-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A0AEC0]">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

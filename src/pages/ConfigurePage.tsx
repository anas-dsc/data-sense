import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Calendar, ChevronDown, ChevronRight, HelpCircle, Table2 } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { TableDataPreview } from "../components/analyze/TableDataPreview";
import type { ColumnConfigMap } from "../components/config/columnConfigTypes";
import {
  COLUMN_DATA_TYPES,
  ensureColumnConfig,
  type ColumnDataType,
  type NumberLocale,
} from "../components/config/columnConfigTypes";
import {
  countValidationSummary,
  deriveInitialValidationScope,
  hasDateRangeConfigured,
  type ValidationScope,
} from "../lib/validation/validationScope";
import {
  formatUtcMsForDisplay,
  utcMsFromNativePickerValue,
  utcMsToDateInputValue,
  utcMsToDatetimeLocalValue,
} from "../lib/validation/dateUtcUi";
import type { DbConnectionPayload } from "../lib/dbApi";
import {
  dateRangeFormatHint,
  dateRangePlaceholder,
  inactiveDateRangeSuffix,
  inactiveRuleSuffix,
  isRuleInactiveInScope,
  deriveNumericLengthState,
  deriveNumericUiKind,
  deriveStringContentChoice,
  deriveStringFormContent,
  deriveStringLengthState,
  patternForStringFormContent,
  type DateFormatChoice,
  type NumericUiKind,
} from "./configureUiMapping";

export type ConfigurePageState = {
  source: "upload" | "database";
  fileName?: string;
  table?: string;
  columns: string[];
  previewRows: Record<string, unknown>[];
  fullData?: Record<string, unknown>[];
  columnConfig?: ColumnConfigMap;
  validationScope?: ValidationScope;
  dbConnection?: DbConnectionPayload;
};

function initialColumnConfig(s: ConfigurePageState | null): ColumnConfigMap {
  if (!s?.columns?.length) return s?.columnConfig ?? {};
  const base = s.columnConfig ?? {};
  const next: ColumnConfigMap = {};
  for (const c of s.columns) next[c] = base[c] ?? { data_type: "String", rules: {} };
  return next;
}

function Toggle({
  label,
  checked,
  onChange,
  right,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.10] bg-white/[0.02] px-3 py-2">
      <p className="text-[14px] font-medium text-white/90">{label}</p>
      <div className="flex items-center gap-3">
        {right}
        <button
          type="button"
          onClick={() => onChange(!checked)}
          className={`relative h-6 w-11 rounded-full border transition ${
            checked ? "border-[#42A5F5]/60 bg-[#1E88E5]/40" : "border-white/[0.12] bg-white/[0.04]"
          }`}
          aria-pressed={checked}
        >
          <span className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white transition ${checked ? "left-6" : "left-1"}`} />
        </button>
      </div>
    </div>
  );
}

function NumInput({
  value,
  onChange,
  placeholder,
  inputMin,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder: string;
  /** Omit for unbounded (e.g. signed amounts). */
  inputMin?: number;
}) {
  return (
    <input
      type="number"
      {...(inputMin !== undefined ? { min: inputMin } : {})}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => {
        const raw = e.target.value;
        if (!raw.trim()) return onChange(undefined);
        const n = Number(raw);
        onChange(Number.isFinite(n) ? n : undefined);
      }}
      className="w-24 rounded-md border border-white/[0.12] bg-black/20 px-2 py-1.5 text-[13px] text-white outline-none placeholder:text-[#A0AEC0]/70 focus:border-[#42A5F5]/70"
    />
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A0AEC0]">{children}</p>;
}

function Collapsible({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-black/10">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-[14px] font-medium text-white/90 hover:bg-white/[0.04]"
      >
        <span>{title}</span>
        {open ? <ChevronDown className="h-4 w-4 shrink-0 text-[#A0AEC0]" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0 text-[#A0AEC0]" aria-hidden />}
      </button>
      {open ? <div className="space-y-3 border-t border-white/[0.06] px-3 py-3">{children}</div> : null}
    </div>
  );
}

/** One empty row after the last value so users can type the next prefix. */
function PrefixListEditor({
  values,
  onChange,
  helper,
  firstPlaceholder = "e.g. 05",
}: {
  values: string[];
  onChange: (next: string[]) => void;
  helper: string;
  /** First row placeholder (string prefixes vs numeric codes). */
  firstPlaceholder?: string;
}) {
  const rows = values.length === 0 ? [""] : [...values, ""];
  return (
    <div className="space-y-2">
      {rows.map((_, i) => (
        <input
          key={i}
          type="text"
          value={i < values.length ? values[i]! : ""}
          onChange={(e) => {
            const t = e.target.value;
            let next: string[];
            if (i < values.length) {
              next = [...values];
              next[i] = t;
            } else {
              next = t.trim() ? [...values, t] : [...values];
            }
            onChange(next.map((s) => s.trim()).filter(Boolean));
          }}
          placeholder={i === 0 ? firstPlaceholder : "Add another…"}
          className="w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[13px] text-white outline-none placeholder:text-[#A0AEC0]/70 focus:border-[#42A5F5]/70"
        />
      ))}
      <p className="text-[12px] leading-relaxed text-[#A0AEC0]">{helper}</p>
    </div>
  );
}

function DateBoundPicker({
  label,
  utcMs,
  onChangeMs,
  format,
  includesTime,
}: {
  label: string;
  utcMs: number | undefined;
  onChangeMs: (ms: number | undefined) => void;
  format: DateFormatChoice;
  includesTime: boolean;
}) {
  const dateRef = useRef<HTMLInputElement>(null);
  const dtRef = useRef<HTMLInputElement>(null);
  const display =
    typeof utcMs === "number" && Number.isFinite(utcMs) ? formatUtcMsForDisplay(utcMs, format, includesTime) : "";

  const openPicker = () => {
    if (includesTime) {
      dtRef.current?.showPicker?.();
      dtRef.current?.click();
    } else {
      dateRef.current?.showPicker?.();
      dateRef.current?.click();
    }
  };

  return (
    <div className="relative flex min-w-[12rem] flex-1 flex-col gap-1">
      <span className="text-[12px] text-[#A0AEC0]">{label}</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={openPicker}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-left transition hover:bg-white/[0.06]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-[#42A5F5]" aria-hidden />
            <span className={`truncate font-mono text-[13px] ${display ? "text-white" : "text-[#A0AEC0]/75"}`}>
              {display || dateRangePlaceholder(format, includesTime)}
            </span>
          </span>
        </button>
        {utcMs != null ? (
          <button
            type="button"
            onClick={() => onChangeMs(undefined)}
            className="shrink-0 rounded-lg border border-white/[0.10] px-2.5 py-2 text-[12px] text-[#A0AEC0] hover:bg-white/[0.06] hover:text-white"
          >
            Clear
          </button>
        ) : null}
      </div>
      {includesTime ? (
        <input
          ref={dtRef}
          type="datetime-local"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          value={utcMs != null ? utcMsToDatetimeLocalValue(utcMs) : ""}
          onChange={(e) => {
            const ms = utcMsFromNativePickerValue(e.target.value, true);
            onChangeMs(ms ?? undefined);
          }}
        />
      ) : (
        <input
          ref={dateRef}
          type="date"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          value={utcMs != null ? utcMsToDateInputValue(utcMs) : ""}
          onChange={(e) => {
            const ms = utcMsFromNativePickerValue(e.target.value, false);
            onChangeMs(ms ?? undefined);
          }}
        />
      )}
    </div>
  );
}

export function ConfigurePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as ConfigurePageState | null;

  const columns = state?.columns ?? [];
  const previewRows = state?.previewRows ?? [];
  const fullData = state?.fullData ?? [];

  const [selectedColumn, setSelectedColumn] = useState<string | null>(null);
  const [columnConfig, setColumnConfig] = useState<ColumnConfigMap>(() => initialColumnConfig(state));
  const [validationScope, setValidationScope] = useState<ValidationScope>(() => state?.validationScope ?? {});
  const [stringAdvOpen, setStringAdvOpen] = useState(false);
  const [numericAdvOpen, setNumericAdvOpen] = useState(false);

  const subtitle = useMemo(() => {
    if (!state) return "Select a dataset first.";
    if (state.source === "upload") return state.fileName ? `File: ${state.fileName}` : "Uploaded file";
    return state.table ? `Table: ${state.table}` : "Database table";
  }, [state]);

  useEffect(() => {
    if (columns.length === 0) {
      setSelectedColumn(null);
      setColumnConfig({});
      setValidationScope({});
      return;
    }
    setColumnConfig((prev) => {
      const next: ColumnConfigMap = {};
      for (const c of columns) {
        next[c] = prev[c] ?? state?.columnConfig?.[c] ?? { data_type: "String", rules: {} };
      }
      return next;
    });
    setSelectedColumn((prev) => (prev && columns.includes(prev) ? prev : columns[0] ?? null));
  }, [columns]);

  useEffect(() => {
    if (columns.length === 0) return;
    setValidationScope((prev) => {
      const fresh = deriveInitialValidationScope(columns, columnConfig);
      const out: ValidationScope = {};
      for (const c of columns) {
        const f = fresh[c];
        if (!f) continue;
        out[c] = { ...f, enabled: prev[c]?.enabled ?? f.enabled };
      }
      return out;
    });
  }, [columns, columnConfig]);

  const activeColumn = selectedColumn && columns.includes(selectedColumn) ? selectedColumn : null;
  const type = activeColumn ? columnConfig[activeColumn]?.data_type : undefined;
  const rules = activeColumn ? (columnConfig[activeColumn]?.rules ?? {}) : {};
  const scopeActiveRules = activeColumn ? validationScope[activeColumn]?.active_rules : undefined;

  /** Columns included in validation (`validationScope[].enabled`). Independent from `selectedColumn` (navigation). */
  const selectedColumns = useMemo(
    () => columns.filter((c) => validationScope[c]?.enabled !== false),
    [columns, validationScope]
  );

  const selectAllCheckboxRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = selectAllCheckboxRef.current;
    if (!el) return;
    const total = columns.length;
    const n = selectedColumns.length;
    el.indeterminate = total > 0 && n > 0 && n < total;
  }, [columns.length, selectedColumns.length]);

  const patchRules = (fn: (prev: NonNullable<ColumnConfigMap[string]["rules"]>) => NonNullable<ColumnConfigMap[string]["rules"]>) => {
    if (!activeColumn) return;
    setColumnConfig((prev) => {
      const current = prev[activeColumn] ?? { data_type: "String", rules: {} };
      return { ...prev, [activeColumn]: { ...current, rules: fn(current.rules ?? {}) } };
    });
  };

  const summary = useMemo(
    () => countValidationSummary(columns, columnConfig, validationScope),
    [columns, columnConfig, validationScope]
  );

  const stringPatternKind = deriveStringContentChoice(rules.string_rules?.pattern);
  const stringFormContent = deriveStringFormContent(rules.string_rules?.pattern);
  const stringLen = deriveStringLengthState(rules.string_rules ?? {});
  const numericLen = deriveNumericLengthState(rules.numeric_rules ?? {});
  const numericKind: NumericUiKind = deriveNumericUiKind(rules.numeric_rules ?? {});

  const stringPrefixValues = rules.string_rules?.prefix_rule?.values ?? [];
  const numericPrefixValues = rules.numeric_rules?.prefix_rule?.values ?? (rules.numeric_rules?.starts_with ? [rules.numeric_rules.starts_with] : []);

  if (!state) {
    return (
      <div className="relative min-h-screen overflow-hidden">
        <DashboardBackground />
        <motion.div className="relative z-10 mx-auto max-w-4xl px-4 py-12" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-10 text-center backdrop-blur-md">
            <h1 className="text-2xl font-bold text-white">No dataset loaded</h1>
            <p className="mt-3 text-[15px] text-[#A0AEC0]">Go back and start from Analyze.</p>
            <Link to="/analyze" className="mt-6 inline-block text-[#42A5F5] hover:text-[#64B5F6]">
              Back to analyze
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <Link to="/analyze" className="relative z-50 inline-flex items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to analysis
        </Link>

        <div className="mt-8 text-center">
          <h1 className="text-[28px] font-bold tracking-tight text-white sm:text-[32px]">Configure checks</h1>
          <p className="mt-2 text-[15px] text-[#A0AEC0]">{subtitle} · Set rules in plain language.</p>
          <p className="mt-2 text-[13px] text-[#A0AEC0]/90">Step 1 of 2 · Next: review and fix</p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2 lg:items-start">
          <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">
              <Table2 className="h-5 w-5 text-[#42A5F5]" aria-hidden />
              Preview (first 10 rows)
            </h2>
            <TableDataPreview columns={columns} rows={previewRows.slice(0, 10)} />
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 shadow-ds-card backdrop-blur-[10px]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-white/70">Columns</p>
              <p className="text-[13px] text-[#A0AEC0]">
                Selected for validation:{" "}
                <span className="font-medium tabular-nums text-white/90">
                  {selectedColumns.length} / {columns.length}
                </span>{" "}
                columns
              </p>
            </div>
            <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-lg border border-white/[0.08] bg-black/15 px-3 py-2 text-[13px] text-white/90 transition hover:bg-white/[0.04]">
              <input
                ref={selectAllCheckboxRef}
                type="checkbox"
                className="h-4 w-4 rounded border-white/30 bg-black/40 accent-[#42A5F5]"
                checked={columns.length > 0 && selectedColumns.length === columns.length}
                disabled={columns.length === 0}
                onChange={(e) => {
                  const on = e.target.checked;
                  setValidationScope((prev) => {
                    const freshScope = deriveInitialValidationScope(columns, columnConfig);
                    const next: ValidationScope = { ...prev };
                    for (const col of columns) {
                      const fresh = freshScope[col];
                      if (!fresh) continue;
                      next[col] = { ...(prev[col] ?? fresh), enabled: on };
                    }
                    return next;
                  });
                }}
              />
              <span>Select all columns</span>
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              {columns.map((c) => {
                const isActive = c === activeColumn;
                const colIncluded = validationScope[c]?.enabled !== false;
                return (
                  <div
                    key={c}
                    className={`flex max-w-full min-w-0 items-center gap-1 rounded-full border py-0.5 pl-1 pr-1.5 transition ${
                      colIncluded
                        ? "border-[#42A5F5]/35 bg-[#1E88E5]/12 shadow-[inset_0_0_0_1px_rgba(66,165,245,0.2)]"
                        : "border-white/[0.08] bg-white/[0.02] opacity-[0.85]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 shrink-0 rounded border-white/35 bg-black/40 accent-[#42A5F5]"
                      checked={colIncluded}
                      aria-label={`Include ${c} in validation`}
                      title="Include in validation"
                      onChange={(e) => {
                        const on = e.target.checked;
                        setValidationScope((prev) => {
                          const fresh = deriveInitialValidationScope(columns, columnConfig)[c];
                          if (!fresh) return prev;
                          return {
                            ...prev,
                            [c]: { ...(prev[c] ?? fresh), enabled: on },
                          };
                        });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setColumnConfig((m) => ensureColumnConfig(m, c));
                        setSelectedColumn(c);
                      }}
                      aria-current={isActive ? "true" : undefined}
                      className={`min-w-0 max-w-[240px] truncate rounded-full px-2 py-1 text-left text-[13px] font-medium transition ${
                        isActive
                          ? "text-white shadow-[0_0_0_2px_rgba(66,165,245,0.55),0_0_12px_rgba(30,136,229,0.35)] ring-1 ring-[#42A5F5]/60"
                          : colIncluded
                            ? "text-white/95 hover:text-white"
                            : "text-[#A0AEC0] hover:text-white"
                      }`}
                      title={`${c} — open configuration (navigation only)`}
                    >
                      {c}
                    </button>
                  </div>
                );
              })}
            </div>

            {activeColumn ? (
              <div className="mt-6 space-y-5 border-t border-white/[0.08] pt-6">
                <div>
                  <h3 className="text-[15px] font-semibold text-white">
                    Column: <span className="text-[#42A5F5]">{activeColumn}</span>
                  </h3>
                  <div className="mt-3">
                    <Toggle
                      label="Include this column when checking data"
                      checked={validationScope[activeColumn]?.enabled !== false}
                      onChange={(next) => {
                        setValidationScope((prev) => {
                          const fresh = deriveInitialValidationScope(columns, columnConfig)[activeColumn];
                          return {
                            ...prev,
                            [activeColumn]: { ...(prev[activeColumn] ?? fresh), enabled: next },
                          };
                        });
                      }}
                    />
                  </div>
                </div>

                <div>
                  <SectionTitle>Column type</SectionTitle>
                  <p className="mt-1 text-[12px] text-[#A0AEC0]">What kind of values are stored here?</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {COLUMN_DATA_TYPES.map((t) => {
                      const checked = (columnConfig[activeColumn]?.data_type ?? "String") === t;
                      return (
                        <label
                          key={t}
                          className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-[14px] transition ${
                            checked
                              ? "border-[#42A5F5]/60 bg-[#1E88E5]/15 text-white"
                              : "border-white/[0.10] bg-white/[0.02] text-[#A0AEC0] hover:bg-white/[0.05] hover:text-white"
                          }`}
                        >
                          <span className="font-medium">{t}</span>
                          <input
                            type="radio"
                            name={`dtype-${activeColumn}`}
                            checked={checked}
                            onChange={() => {
                              setColumnConfig((prev) => {
                                const cur = prev[activeColumn] ?? { data_type: "String" as ColumnDataType, rules: {} };
                                const nextRules = { ...(cur.rules ?? {}) } as NonNullable<(typeof cur)["rules"]>;
                                if (t === "Boolean" || t === "Date") {
                                  delete nextRules.unique;
                                }
                                if (t === "Boolean") {
                                  nextRules.boolean_rules = {
                                    ...nextRules.boolean_rules,
                                    value_mode: nextRules.boolean_rules?.value_mode ?? "yes_no",
                                  };
                                }
                                if (t === "Date") {
                                  nextRules.date_rules = {
                                    ...nextRules.date_rules,
                                    format: nextRules.date_rules?.format ?? "YYYY-MM-DD",
                                    includes_time: nextRules.date_rules?.includes_time ?? false,
                                  };
                                }
                                return { ...prev, [activeColumn]: { ...cur, data_type: t, rules: nextRules } };
                              });
                            }}
                            className="h-4 w-4 accent-[#42A5F5]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <SectionTitle>Basic</SectionTitle>
                  <Toggle
                    label="This field cannot be empty"
                    checked={Boolean(rules.required)}
                    onChange={(next) => patchRules((prev) => ({ ...prev, required: next ? true : undefined }))}
                  />
                  {type === "String" || type === "Numeric" ? (
                    <Toggle
                      label="Must be unique (no duplicates)"
                      checked={Boolean(rules.unique)}
                      onChange={(next) => patchRules((prev) => ({ ...prev, unique: next ? true : undefined }))}
                    />
                  ) : null}
                </div>

                {type === "String" ? (
                  <div className="space-y-5">
                    <div>
                      <SectionTitle>Content</SectionTitle>
                      <p className="mt-1 text-[12px] text-[#A0AEC0]">What characters are allowed?</p>
                      <div className="mt-3 space-y-2">
                        {(
                          [
                            ["none", "Any text"],
                            ["letters", "Letters only"],
                            ["alnum", "Letters and numbers"],
                          ] as const
                        ).map(([key, lab]) => (
                          <label
                            key={key}
                            className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] px-3 py-2 text-[14px] text-white/90 hover:bg-white/[0.03]"
                          >
                            <input
                              type="radio"
                              name={`scontent-${activeColumn}`}
                              checked={key === "none" ? stringFormContent === "none" : stringFormContent === key}
                              onChange={() => {
                                if (key === "none") {
                                  patchRules((prev) => ({
                                    ...prev,
                                    string_rules: { ...(prev.string_rules ?? {}), pattern: undefined },
                                  }));
                                } else {
                                  const p = patternForStringFormContent(key);
                                  patchRules((prev) => ({
                                    ...prev,
                                    string_rules: { ...(prev.string_rules ?? {}), pattern: p },
                                  }));
                                }
                              }}
                              className="h-4 w-4 accent-[#42A5F5]"
                            />
                            {lab}
                          </label>
                        ))}
                      </div>
                      {stringPatternKind === "digits" ? (
                        <p className="mt-2 text-[12px] text-amber-200/90">
                          This text column uses a digits-only pattern. For clearer controls, use column type <span className="font-medium text-white/90">Numeric</span>.
                        </p>
                      ) : stringFormContent === "custom" ? (
                        <p className="mt-2 text-[12px] text-amber-200/90">A custom pattern is set — adjust it under Advanced (regex).</p>
                      ) : null}
                    </div>

                    <div>
                      <SectionTitle>Format</SectionTitle>
                      <Toggle
                        label={`Remove extra spaces at the start and end${inactiveRuleSuffix(scopeActiveRules, "trim", Boolean(rules.string_rules?.trim))}`}
                        checked={Boolean(rules.string_rules?.trim)}
                        onChange={(next) =>
                          patchRules((prev) => ({
                            ...prev,
                            string_rules: { ...(prev.string_rules ?? {}), trim: next ? true : undefined },
                          }))
                        }
                      />
                      <Toggle
                        label={`Capitalize the first letter${inactiveRuleSuffix(scopeActiveRules, "capitalize", Boolean(rules.string_rules?.capitalize))}`}
                        checked={Boolean(rules.string_rules?.capitalize)}
                        onChange={(next) =>
                          patchRules((prev) => ({
                            ...prev,
                            string_rules: {
                              ...(prev.string_rules ?? {}),
                              capitalize: next ? true : undefined,
                              capitalize_mode: next ? prev.string_rules?.capitalize_mode ?? "first_latin" : undefined,
                            },
                          }))
                        }
                      />
                      {rules.string_rules?.capitalize ? (
                        <div className="mt-2">
                          <label className="text-[12px] font-medium text-white/80">Style</label>
                          <select
                            value={rules.string_rules?.capitalize_mode ?? "first_latin"}
                            onChange={(e) =>
                              patchRules((prev) => ({
                                ...prev,
                                string_rules: {
                                  ...(prev.string_rules ?? {}),
                                  capitalize_mode: e.target.value as "first_latin" | "title",
                                },
                              }))
                            }
                            className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[13px] text-white outline-none focus:border-[#42A5F5]/70"
                          >
                            <option value="first_latin">First word only</option>
                            <option value="title">Each word</option>
                          </select>
                        </div>
                      ) : null}
                      <div className="mt-2 flex items-start gap-2 rounded-lg border border-white/[0.06] bg-black/15 px-3 py-2">
                        <Toggle
                          label={`Unify Arabic alif shapes (إ أ آ → ا) for length checks${inactiveRuleSuffix(scopeActiveRules, "normalize_arabic_alef", Boolean(rules.string_rules?.normalize_arabic_alef))}`}
                          checked={Boolean(rules.string_rules?.normalize_arabic_alef)}
                          onChange={(next) =>
                            patchRules((prev) => ({
                              ...prev,
                              string_rules: {
                                ...(prev.string_rules ?? {}),
                                normalize_arabic_alef: next ? true : undefined,
                              },
                            }))
                          }
                        />
                        <span className="group relative mt-2 inline-flex text-[#A0AEC0]" title="Helps compare Arabic names consistently.">
                          <HelpCircle className="h-4 w-4" aria-hidden />
                          <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-48 -translate-x-1/2 rounded-md border border-white/10 bg-[#0c1829] px-2 py-1.5 text-[11px] text-[#C5D4E8] shadow-lg group-hover:block">
                            Useful for Arabic names consistency.
                          </span>
                        </span>
                      </div>
                    </div>

                    <div>
                      <SectionTitle>Structure</SectionTitle>
                      {stringLen.mode !== "none" &&
                      (isRuleInactiveInScope(scopeActiveRules, "string_min_length") ||
                        isRuleInactiveInScope(scopeActiveRules, "string_max_length")) ? (
                        <p className="mt-1 text-[11px] text-amber-200/90">
                          Length limits are configured but not applied in validation (scope).
                        </p>
                      ) : null}
                      <p className="mt-1 text-[12px] text-[#A0AEC0]">Length (characters)</p>
                      <div className="mt-2 space-y-2">
                        <label className="flex cursor-pointer items-center gap-2 text-[14px] text-white/90">
                          <input
                            type="radio"
                            name={`slen-${activeColumn}`}
                            checked={stringLen.mode === "none"}
                            onChange={() =>
                              patchRules((prev) => ({
                                ...prev,
                                string_rules: { ...(prev.string_rules ?? {}), min_length: undefined, max_length: undefined },
                              }))
                            }
                            className="h-4 w-4 accent-[#42A5F5]"
                          />
                          No length rule
                        </label>
                        <label className="flex flex-wrap items-center gap-2 text-[14px] text-white/90">
                          <input
                            type="radio"
                            name={`slen-${activeColumn}`}
                            checked={stringLen.mode === "exact"}
                            onChange={() =>
                              patchRules((prev) => ({
                                ...prev,
                                string_rules: {
                                  ...(prev.string_rules ?? {}),
                                  min_length: 1,
                                  max_length: 1,
                                },
                              }))
                            }
                            className="h-4 w-4 accent-[#42A5F5]"
                          />
                          Exact length
                          <NumInput
                            value={stringLen.mode === "exact" ? stringLen.exact : undefined}
                            placeholder="count"
                            inputMin={0}
                            onChange={(v) => {
                              if (typeof v === "number") {
                                patchRules((prev) => ({
                                  ...prev,
                                  string_rules: { ...(prev.string_rules ?? {}), min_length: v, max_length: v },
                                }));
                              }
                            }}
                          />
                        </label>
                        <label className="flex flex-wrap items-center gap-2 text-[14px] text-white/90">
                          <input
                            type="radio"
                            name={`slen-${activeColumn}`}
                            checked={stringLen.mode === "range"}
                            onChange={() =>
                              patchRules((prev) => ({
                                ...prev,
                                string_rules: {
                                  ...(prev.string_rules ?? {}),
                                  min_length: 1,
                                  max_length: 100,
                                },
                              }))
                            }
                            className="h-4 w-4 accent-[#42A5F5]"
                          />
                          From
                          <NumInput
                            value={stringLen.mode === "range" ? stringLen.from : undefined}
                            placeholder="min"
                            inputMin={0}
                            onChange={(v) =>
                              patchRules((prev) => ({
                                ...prev,
                                string_rules: {
                                  ...(prev.string_rules ?? {}),
                                  min_length: v,
                                  max_length: prev.string_rules?.max_length ?? v ?? 100,
                                },
                              }))
                            }
                          />
                          to
                          <NumInput
                            value={stringLen.mode === "range" ? stringLen.to : undefined}
                            placeholder="max"
                            inputMin={0}
                            onChange={(v) =>
                              patchRules((prev) => ({
                                ...prev,
                                string_rules: {
                                  ...(prev.string_rules ?? {}),
                                  max_length: v,
                                  min_length: prev.string_rules?.min_length ?? 1,
                                },
                              }))
                            }
                          />
                        </label>
                      </div>

                      <p className="mt-4 text-[12px] text-[#A0AEC0]">
                        Starts with (string prefix)
                        {inactiveRuleSuffix(scopeActiveRules, "string_prefix_rule", (stringPrefixValues?.length ?? 0) > 0)}
                      </p>
                      {(stringPrefixValues?.length ?? 0) > 0 && isRuleInactiveInScope(scopeActiveRules, "string_prefix_rule") ? (
                        <p className="mt-1 text-[11px] text-amber-200/90">Prefix rules are configured but not applied in validation (scope).</p>
                      ) : null}
                      <div className="mt-1">
                        <PrefixListEditor
                          values={stringPrefixValues}
                          firstPlaceholder="e.g. TX"
                          onChange={(cleaned) =>
                            patchRules((prev) => ({
                              ...prev,
                              string_rules: {
                                ...(prev.string_rules ?? {}),
                                prefix_rule:
                                  cleaned.length > 0
                                    ? {
                                        values: cleaned,
                                        mode: prev.string_rules?.prefix_rule?.mode ?? "any",
                                        case_sensitive: prev.string_rules?.prefix_rule?.case_sensitive,
                                        ignore_spaces: prev.string_rules?.prefix_rule?.ignore_spaces,
                                      }
                                    : undefined,
                              },
                            }))
                          }
                          helper="Example: TX, ID, A — one allowed prefix per row (text, not treated as a number)."
                        />
                      </div>
                    </div>

                    <Collapsible title="Advanced" open={stringAdvOpen} onToggle={() => setStringAdvOpen((o) => !o)}>
                      <div>
                        <label className="text-[12px] font-medium text-white/80">
                          Regex (optional)
                          {inactiveRuleSuffix(scopeActiveRules, "pattern", Boolean(rules.string_rules?.pattern?.trim()))}
                        </label>
                        <p className="mt-0.5 text-[11px] text-[#A0AEC0]">Full-string pattern when the presets above are not enough.</p>
                        <input
                          type="text"
                          value={rules.string_rules?.pattern ?? ""}
                          placeholder=""
                          onChange={(e) =>
                            patchRules((prev) => ({
                              ...prev,
                              string_rules: {
                                ...(prev.string_rules ?? {}),
                                pattern: e.target.value.trim() ? e.target.value : undefined,
                              },
                            }))
                          }
                          className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 font-mono text-[12px] text-white outline-none focus:border-[#42A5F5]/70"
                        />
                      </div>
                    </Collapsible>
                  </div>
                ) : null}

                {type === "Numeric" ? (
                  <div className="space-y-5">
                    <div>
                      <SectionTitle>What is this number?</SectionTitle>
                      <p className="mt-1 text-[12px] text-[#A0AEC0]">We show only the checks that match your choice.</p>
                      <div className="mt-3 space-y-2">
                        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.08] px-3 py-2.5 text-[14px] text-white/90 hover:bg-white/[0.03]">
                          <input
                            type="radio"
                            name={`nkind-${activeColumn}`}
                            checked={numericKind === "regular"}
                            onChange={() =>
                              patchRules((prev) => {
                                const nr = { ...(prev.numeric_rules ?? {}) };
                                return {
                                  ...prev,
                                  numeric_rules: {
                                    ...nr,
                                    numeric_ui_kind: "regular",
                                    fixed_length: undefined,
                                    min_length: undefined,
                                    max_length: undefined,
                                    prefix_rule: undefined,
                                    starts_with: undefined,
                                    digits_only: undefined,
                                    structured_numeric: undefined,
                                    numeric_preset: undefined,
                                    identifier_alphanumeric: undefined,
                                  },
                                };
                              })
                            }
                            className="mt-0.5 h-4 w-4 shrink-0 accent-[#42A5F5]"
                          />
                          <span>
                            <span className="font-medium text-white">Regular number</span>
                            <span className="mt-0.5 block text-[12px] font-normal text-[#A0AEC0]">
                              Amounts, quantities, measurements — compare values and decimals.
                            </span>
                          </span>
                        </label>
                        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.08] px-3 py-2.5 text-[14px] text-white/90 hover:bg-white/[0.03]">
                          <input
                            type="radio"
                            name={`nkind-${activeColumn}`}
                            checked={numericKind === "identifier"}
                            onChange={() =>
                              patchRules((prev) => {
                                const nr = { ...(prev.numeric_rules ?? {}) };
                                return {
                                  ...prev,
                                  numeric_rules: {
                                    ...nr,
                                    numeric_ui_kind: "identifier",
                                    min: undefined,
                                    max: undefined,
                                    integer_only: undefined,
                                    no_negative: undefined,
                                    max_decimal_places: undefined,
                                    structured_numeric: true,
                                  },
                                };
                              })
                            }
                            className="mt-0.5 h-4 w-4 shrink-0 accent-[#42A5F5]"
                          />
                          <span>
                            <span className="font-medium text-white">Identifier / code</span>
                            <span className="mt-0.5 block text-[12px] font-normal text-[#A0AEC0]">
                              Phone numbers, national IDs, SKUs — length, prefix, and digit rules.
                            </span>
                          </span>
                        </label>
                      </div>
                    </div>

                    {numericKind === "regular" ? (
                      <div className="space-y-5">
                        <div>
                          <SectionTitle>Value range</SectionTitle>
                          <p className="mt-1 text-[12px] text-[#A0AEC0]">Optional bounds after the value is parsed.</p>
                          <div className="mt-2 space-y-2">
                            <Toggle
                              label="Minimum value"
                              checked={typeof rules.numeric_rules?.min === "number"}
                              onChange={(next) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: { ...(prev.numeric_rules ?? {}), min: next ? prev.numeric_rules?.min ?? 0 : undefined },
                                }))
                              }
                              right={
                                typeof rules.numeric_rules?.min === "number" ? (
                                  <NumInput
                                    value={rules.numeric_rules?.min}
                                    placeholder="0"
                                    onChange={(v) =>
                                      patchRules((prev) => ({ ...prev, numeric_rules: { ...(prev.numeric_rules ?? {}), min: v } }))
                                    }
                                  />
                                ) : null
                              }
                            />
                            <Toggle
                              label="Maximum value"
                              checked={typeof rules.numeric_rules?.max === "number"}
                              onChange={(next) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: { ...(prev.numeric_rules ?? {}), max: next ? prev.numeric_rules?.max ?? 0 : undefined },
                                }))
                              }
                              right={
                                typeof rules.numeric_rules?.max === "number" ? (
                                  <NumInput
                                    value={rules.numeric_rules?.max}
                                    placeholder="100"
                                    onChange={(v) =>
                                      patchRules((prev) => ({ ...prev, numeric_rules: { ...(prev.numeric_rules ?? {}), max: v } }))
                                    }
                                  />
                                ) : null
                              }
                            />
                          </div>
                        </div>

                        <div>
                          <SectionTitle>Decimals</SectionTitle>
                          <p className="mt-1 text-[12px] text-[#A0AEC0]">How strict to be about fractional parts.</p>
                          <div className="mt-2 space-y-2">
                            <Toggle
                              label="Whole numbers only"
                              checked={Boolean(rules.numeric_rules?.integer_only)}
                              onChange={(next) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: { ...(prev.numeric_rules ?? {}), integer_only: next ? true : undefined },
                                }))
                              }
                            />
                            <Toggle
                              label="Limit decimal places"
                              checked={typeof rules.numeric_rules?.max_decimal_places === "number"}
                              onChange={(next) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: {
                                    ...(prev.numeric_rules ?? {}),
                                    max_decimal_places: next ? prev.numeric_rules?.max_decimal_places ?? 2 : undefined,
                                  },
                                }))
                              }
                              right={
                                typeof rules.numeric_rules?.max_decimal_places === "number" ? (
                                  <NumInput
                                    value={rules.numeric_rules?.max_decimal_places}
                                    placeholder="2"
                                    inputMin={0}
                                    onChange={(v) =>
                                      patchRules((prev) => ({
                                        ...prev,
                                        numeric_rules: { ...(prev.numeric_rules ?? {}), max_decimal_places: v },
                                      }))
                                    }
                                  />
                                ) : null
                              }
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        <div>
                          <SectionTitle>Templates</SectionTitle>
                          <p className="mt-1 text-[12px] text-[#A0AEC0]">Common Saudi formats — you can still edit details below.</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: {
                                    ...(prev.numeric_rules ?? {}),
                                    numeric_ui_kind: "identifier",
                                    structured_numeric: true,
                                    identifier_alphanumeric: undefined,
                                    numeric_preset: "phone_sa",
                                  },
                                }))
                              }
                              className="rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-[12px] font-medium text-white/90 hover:bg-white/[0.1]"
                            >
                              Saudi phone
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: {
                                    ...(prev.numeric_rules ?? {}),
                                    numeric_ui_kind: "identifier",
                                    structured_numeric: true,
                                    identifier_alphanumeric: undefined,
                                    numeric_preset: "id_sa",
                                  },
                                }))
                              }
                              className="rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-[12px] font-medium text-white/90 hover:bg-white/[0.1]"
                            >
                              National ID
                            </button>
                          </div>
                        </div>

                        <div>
                          <SectionTitle>Length (digit count)</SectionTitle>
                          <p className="mt-1 text-[12px] text-[#A0AEC0]">For digit-only codes, or digit length after normalization.</p>
                          <div className="mt-2 space-y-2">
                            <label className="flex cursor-pointer items-center gap-2 text-[14px] text-white/90">
                              <input
                                type="radio"
                                name={`nlen-${activeColumn}`}
                                checked={numericLen.mode === "none"}
                                onChange={() =>
                                  patchRules((prev) => ({
                                    ...prev,
                                    numeric_rules: {
                                      ...(prev.numeric_rules ?? {}),
                                      fixed_length: undefined,
                                      min_length: undefined,
                                      max_length: undefined,
                                    },
                                  }))
                                }
                                className="h-4 w-4 accent-[#42A5F5]"
                              />
                              No fixed length
                            </label>
                            <label className="flex flex-wrap items-center gap-2 text-[14px] text-white/90">
                              <input
                                type="radio"
                                name={`nlen-${activeColumn}`}
                                checked={numericLen.mode === "exact"}
                                onChange={() =>
                                  patchRules((prev) => ({
                                    ...prev,
                                    numeric_rules: {
                                      ...(prev.numeric_rules ?? {}),
                                      fixed_length: 10,
                                      min_length: undefined,
                                      max_length: undefined,
                                    },
                                  }))
                                }
                                className="h-4 w-4 accent-[#42A5F5]"
                              />
                              Exact length
                              <NumInput
                                value={numericLen.mode === "exact" ? numericLen.exact : undefined}
                                placeholder="digits"
                                inputMin={0}
                                onChange={(v) => {
                                  if (typeof v === "number") {
                                    patchRules((prev) => ({
                                      ...prev,
                                      numeric_rules: {
                                        ...(prev.numeric_rules ?? {}),
                                        fixed_length: v,
                                        min_length: undefined,
                                        max_length: undefined,
                                      },
                                    }));
                                  }
                                }}
                              />
                            </label>
                            <label className="flex flex-wrap items-center gap-2 text-[14px] text-white/90">
                              <input
                                type="radio"
                                name={`nlen-${activeColumn}`}
                                checked={numericLen.mode === "range"}
                                onChange={() =>
                                  patchRules((prev) => ({
                                    ...prev,
                                    numeric_rules: {
                                      ...(prev.numeric_rules ?? {}),
                                      fixed_length: undefined,
                                      min_length: 1,
                                      max_length: 20,
                                    },
                                  }))
                                }
                                className="h-4 w-4 accent-[#42A5F5]"
                              />
                              From
                              <NumInput
                                value={numericLen.mode === "range" ? numericLen.from : undefined}
                                placeholder="min"
                                inputMin={0}
                                onChange={(v) =>
                                  patchRules((prev) => ({
                                    ...prev,
                                    numeric_rules: {
                                      ...(prev.numeric_rules ?? {}),
                                      fixed_length: undefined,
                                      min_length: v,
                                      max_length: prev.numeric_rules?.max_length ?? v ?? 20,
                                    },
                                  }))
                                }
                              />
                              to
                              <NumInput
                                value={numericLen.mode === "range" ? numericLen.to : undefined}
                                placeholder="max"
                                inputMin={0}
                                onChange={(v) =>
                                  patchRules((prev) => ({
                                    ...prev,
                                    numeric_rules: {
                                      ...(prev.numeric_rules ?? {}),
                                      fixed_length: undefined,
                                      max_length: v,
                                      min_length: prev.numeric_rules?.min_length ?? 1,
                                    },
                                  }))
                                }
                              />
                            </label>
                          </div>
                        </div>

                        <div>
                          <SectionTitle>
                            Starts with
                            {inactiveRuleSuffix(scopeActiveRules, "numeric_prefix_rule", (numericPrefixValues?.length ?? 0) > 0)}
                          </SectionTitle>
                          {(numericPrefixValues?.length ?? 0) > 0 && isRuleInactiveInScope(scopeActiveRules, "numeric_prefix_rule") ? (
                            <p className="mt-1 text-[11px] text-amber-200/90">Prefix rules are configured but not applied in validation (scope).</p>
                          ) : null}
                          <p className="mt-1 text-[12px] text-[#A0AEC0]">Allowed leading digits or symbols (after normalization).</p>
                          <div className="mt-1">
                            <PrefixListEditor
                              values={numericPrefixValues}
                              firstPlaceholder="e.g. 05"
                              onChange={(cleaned) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: {
                                    ...(prev.numeric_rules ?? {}),
                                    starts_with: undefined,
                                    prefix_rule:
                                      cleaned.length > 0
                                        ? {
                                            values: cleaned,
                                            mode: prev.numeric_rules?.prefix_rule?.mode ?? "any",
                                            case_sensitive: prev.numeric_rules?.prefix_rule?.case_sensitive,
                                            ignore_spaces: prev.numeric_rules?.prefix_rule?.ignore_spaces,
                                          }
                                        : undefined,
                                  },
                                }))
                              }
                              helper="Example: 05 for mobile. +966 is normalized when parsing phone-style values."
                            />
                          </div>
                        </div>

                        <Toggle
                          label={`Digits only (no decimal point)${inactiveRuleSuffix(scopeActiveRules, "digits_only", Boolean(rules.numeric_rules?.digits_only))}`}
                          checked={Boolean(rules.numeric_rules?.digits_only)}
                          onChange={(next) =>
                            patchRules((prev) => ({
                              ...prev,
                              numeric_rules: {
                                ...(prev.numeric_rules ?? {}),
                                digits_only: next ? true : undefined,
                                identifier_alphanumeric: next ? undefined : prev.numeric_rules?.identifier_alphanumeric,
                              },
                            }))
                          }
                        />

                        <Toggle
                          label={`Allow letters and numbers${inactiveRuleSuffix(scopeActiveRules, "identifier_alphanumeric", Boolean(rules.numeric_rules?.identifier_alphanumeric))}`}
                          checked={Boolean(rules.numeric_rules?.identifier_alphanumeric)}
                          onChange={(next) =>
                            patchRules((prev) => ({
                              ...prev,
                              numeric_rules: {
                                ...(prev.numeric_rules ?? {}),
                                identifier_alphanumeric: next ? true : undefined,
                                digits_only: next ? undefined : prev.numeric_rules?.digits_only,
                              },
                            }))
                          }
                        />
                        <p className="text-[11px] leading-relaxed text-[#A0AEC0]/90">
                          Use for product or document codes with mixed letters and digits. Length and prefix apply to the full code.
                        </p>
                      </div>
                    )}

                    <Collapsible title="Advanced" open={numericAdvOpen} onToggle={() => setNumericAdvOpen((o) => !o)}>
                      <p className="text-[12px] text-[#A0AEC0]">Optional — only if you need extra control.</p>
                      <div className="mt-3">
                        <label className="text-[12px] font-medium text-white/80">
                          Regex (optional)
                          {inactiveRuleSuffix(scopeActiveRules, "pattern", Boolean(rules.numeric_rules?.pattern?.trim()))}
                        </label>
                        <input
                          type="text"
                          value={rules.numeric_rules?.pattern ?? ""}
                          onChange={(e) =>
                            patchRules((prev) => ({
                              ...prev,
                              numeric_rules: {
                                ...(prev.numeric_rules ?? {}),
                                pattern: e.target.value.trim() ? e.target.value : undefined,
                              },
                            }))
                          }
                          className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 font-mono text-[12px] text-white outline-none focus:border-[#42A5F5]/70"
                        />
                      </div>
                      <div>
                        <label className="text-[12px] font-medium text-white/80">Number format</label>
                        <p className="mt-0.5 text-[11px] text-[#A0AEC0]">How commas and dots are read before validation.</p>
                        <select
                          value={(rules.numeric_rules?.number_locale ?? "en-US") as NumberLocale | "en-US"}
                          onChange={(e) => {
                            const v = e.target.value as NumberLocale | "en-US";
                            patchRules((prev) => ({
                              ...prev,
                              numeric_rules: {
                                ...(prev.numeric_rules ?? {}),
                                number_locale: v === "en-US" ? undefined : v,
                              },
                            }));
                          }}
                          className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[13px] text-white outline-none focus:border-[#42A5F5]/70"
                        >
                          <option value="en-US">1,234.56 (US-style)</option>
                          <option value="eu">1.234,56 (EU-style)</option>
                        </select>
                      </div>
                      {numericKind === "identifier" && rules.numeric_rules?.prefix_rule?.values?.length ? (
                        <>
                          <div>
                            <label className="text-[12px] font-medium text-white/80">Prefix matching</label>
                            <select
                              value={rules.numeric_rules?.prefix_rule?.mode ?? "any"}
                              onChange={(e) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  numeric_rules: {
                                    ...(prev.numeric_rules ?? {}),
                                    prefix_rule: {
                                      ...(prev.numeric_rules?.prefix_rule ?? { values: [], mode: "any" }),
                                      mode: e.target.value as "any" | "all",
                                    },
                                  },
                                }))
                              }
                              className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[13px] text-white outline-none focus:border-[#42A5F5]/70"
                            >
                              <option value="any">Match any prefix</option>
                              <option value="all">Match all (nested)</option>
                            </select>
                          </div>
                          <Toggle
                            label="Case-sensitive prefixes"
                            checked={rules.numeric_rules?.prefix_rule?.case_sensitive !== false}
                            onChange={(next) =>
                              patchRules((prev) => ({
                                ...prev,
                                numeric_rules: {
                                  ...(prev.numeric_rules ?? {}),
                                  prefix_rule: prev.numeric_rules?.prefix_rule?.values?.length
                                    ? { ...prev.numeric_rules.prefix_rule, case_sensitive: next ? true : false }
                                    : undefined,
                                },
                              }))
                            }
                          />
                          <Toggle
                            label="Ignore spaces for prefixes"
                            checked={Boolean(rules.numeric_rules?.prefix_rule?.ignore_spaces)}
                            onChange={(next) =>
                              patchRules((prev) => ({
                                ...prev,
                                numeric_rules: {
                                  ...(prev.numeric_rules ?? {}),
                                  prefix_rule: prev.numeric_rules?.prefix_rule?.values?.length
                                    ? { ...prev.numeric_rules.prefix_rule, ignore_spaces: next ? true : undefined }
                                    : undefined,
                                },
                              }))
                            }
                          />
                        </>
                      ) : null}
                    </Collapsible>
                  </div>
                ) : null}

                {type === "Boolean" ? (
                  <div className="space-y-5">
                    <div>
                      <SectionTitle>Values</SectionTitle>
                      <p className="mt-1 text-[12px] text-[#A0AEC0]">Only these spellings count as true or false.</p>
                      <div className="mt-3 space-y-2">
                        {(
                          [
                            ["yes_no", "Yes / No"],
                            ["true_false", "True / False"],
                            ["one_zero", "1 / 0"],
                            ["custom", "Custom"],
                          ] as const
                        ).map(([key, lab]) => (
                          <label
                            key={key}
                            className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] px-3 py-2 text-[14px] text-white/90 hover:bg-white/[0.03]"
                          >
                            <input
                              type="radio"
                              name={`bmode-${activeColumn}`}
                              checked={(rules.boolean_rules?.value_mode ?? "yes_no") === key}
                              onChange={() =>
                                patchRules((prev) => ({
                                  ...prev,
                                  boolean_rules: {
                                    ...(prev.boolean_rules ?? {}),
                                    value_mode: key,
                                    true_values: key === "custom" ? prev.boolean_rules?.true_values : undefined,
                                    false_values: key === "custom" ? prev.boolean_rules?.false_values : undefined,
                                  },
                                }))
                              }
                              className="h-4 w-4 accent-[#42A5F5]"
                            />
                            {lab}
                          </label>
                        ))}
                      </div>
                    </div>
                    {(rules.boolean_rules?.value_mode ?? "yes_no") === "custom" ? (
                      <div className="space-y-4">
                        <div>
                          <p className="text-[12px] font-medium text-white/85">True values</p>
                          <p className="mt-0.5 text-[11px] text-[#A0AEC0]">Compared without case sensitivity.</p>
                          <div className="mt-2">
                            <PrefixListEditor
                              values={rules.boolean_rules?.true_values ?? []}
                              onChange={(cleaned) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  boolean_rules: { ...(prev.boolean_rules ?? {}), true_values: cleaned.length ? cleaned : undefined },
                                }))
                              }
                              firstPlaceholder="e.g. Y"
                              helper="One allowed true spelling per row."
                            />
                          </div>
                        </div>
                        <div>
                          <p className="text-[12px] font-medium text-white/85">False values</p>
                          <div className="mt-2">
                            <PrefixListEditor
                              values={rules.boolean_rules?.false_values ?? []}
                              onChange={(cleaned) =>
                                patchRules((prev) => ({
                                  ...prev,
                                  boolean_rules: { ...(prev.boolean_rules ?? {}), false_values: cleaned.length ? cleaned : undefined },
                                }))
                              }
                              firstPlaceholder="e.g. N"
                              helper="One allowed false spelling per row."
                            />
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {type === "Date" ? (
                  <div className="space-y-5">
                    <div>
                      <SectionTitle>Type</SectionTitle>
                      <div className="mt-3 space-y-2">
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] px-3 py-2 text-[14px] text-white/90 hover:bg-white/[0.03]">
                          <input
                            type="radio"
                            name={`datetype-${activeColumn}`}
                            checked={!rules.date_rules?.includes_time}
                            onChange={() =>
                              patchRules((prev) => ({
                                ...prev,
                                date_rules: {
                                  ...(prev.date_rules ?? {}),
                                  format: prev.date_rules?.format ?? "YYYY-MM-DD",
                                  includes_time: false,
                                  range_from_ms: undefined,
                                  range_to_ms: undefined,
                                  range_from: undefined,
                                  range_to: undefined,
                                },
                              }))
                            }
                            className="h-4 w-4 accent-[#42A5F5]"
                          />
                          Date only
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] px-3 py-2 text-[14px] text-white/90 hover:bg-white/[0.03]">
                          <input
                            type="radio"
                            name={`datetype-${activeColumn}`}
                            checked={Boolean(rules.date_rules?.includes_time)}
                            onChange={() =>
                              patchRules((prev) => ({
                                ...prev,
                                date_rules: {
                                  ...(prev.date_rules ?? {}),
                                  format: prev.date_rules?.format ?? "YYYY-MM-DD",
                                  includes_time: true,
                                  range_from_ms: undefined,
                                  range_to_ms: undefined,
                                  range_from: undefined,
                                  range_to: undefined,
                                },
                              }))
                            }
                            className="h-4 w-4 accent-[#42A5F5]"
                          />
                          Date and time
                        </label>
                      </div>
                    </div>

                    <div>
                      <SectionTitle>Format (required)</SectionTitle>
                      <p className="mt-1 text-[12px] text-[#A0AEC0]">Values must match exactly, including separators.</p>
                      <select
                        value={rules.date_rules?.format ?? "YYYY-MM-DD"}
                        onChange={(e) =>
                          patchRules((prev) => ({
                            ...prev,
                            date_rules: {
                              ...(prev.date_rules ?? {}),
                              format: e.target.value as DateFormatChoice,
                              range_from_ms: undefined,
                              range_to_ms: undefined,
                              range_from: undefined,
                              range_to: undefined,
                            },
                          }))
                        }
                        className="mt-2 w-full rounded-lg border border-white/[0.12] bg-black/20 px-3 py-2 text-[13px] text-white outline-none focus:border-[#42A5F5]/70"
                      >
                        <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                        <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                        <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      </select>
                      <p className="mt-2 text-[11px] leading-relaxed text-[#A0AEC0]">
                        Cell values must match:{" "}
                        <span className="font-mono text-white/85">
                          {dateRangeFormatHint((rules.date_rules?.format ?? "YYYY-MM-DD") as DateFormatChoice, Boolean(rules.date_rules?.includes_time))}
                        </span>
                      </p>
                    </div>

                    <div>
                      <SectionTitle>
                        Range
                        {inactiveDateRangeSuffix(scopeActiveRules, rules)}
                      </SectionTitle>
                      {hasDateRangeConfigured(rules) && isRuleInactiveInScope(scopeActiveRules, "date_range") ? (
                        <p className="mt-1 text-[11px] text-amber-200/90">
                          Bounds are configured but not applied in validation (scope). Format checks still run.
                        </p>
                      ) : null}
                      <p className="mt-1 text-[12px] text-[#A0AEC0]">
                        Optional inclusive bounds. Click the field to open the calendar
                        {rules.date_rules?.includes_time ? " and time" : ""} picker. Values are stored in UTC and shown using your
                        format. Changing format above clears bounds.
                      </p>
                      <div className="mt-2 flex flex-wrap items-start gap-3">
                        <DateBoundPicker
                          label="From"
                          utcMs={rules.date_rules?.range_from_ms}
                          onChangeMs={(ms) =>
                            patchRules((prev) => ({
                              ...prev,
                              date_rules: {
                                ...(prev.date_rules ?? {}),
                                range_from_ms: ms,
                                range_from: undefined,
                              },
                            }))
                          }
                          format={(rules.date_rules?.format ?? "YYYY-MM-DD") as DateFormatChoice}
                          includesTime={Boolean(rules.date_rules?.includes_time)}
                        />
                        <DateBoundPicker
                          label="To"
                          utcMs={rules.date_rules?.range_to_ms}
                          onChangeMs={(ms) =>
                            patchRules((prev) => ({
                              ...prev,
                              date_rules: {
                                ...(prev.date_rules ?? {}),
                                range_to_ms: ms,
                                range_to: undefined,
                              },
                            }))
                          }
                          format={(rules.date_rules?.format ?? "YYYY-MM-DD") as DateFormatChoice}
                          includesTime={Boolean(rules.date_rules?.includes_time)}
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-6 text-[13px] text-[#A0AEC0]">Select a column to set rules.</p>
            )}

            <div className="mt-8 flex flex-col gap-4 border-t border-white/[0.08] pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] text-[#A0AEC0]">
                {summary.selectedColumns} column{summary.selectedColumns === 1 ? "" : "s"} in scope · {summary.activeRules} active rule
                {summary.activeRules === 1 ? "" : "s"}
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate("/results", {
                    state: {
                      source: state.source,
                      fileName: state.fileName,
                      table: state.table,
                      columns,
                      previewRows,
                      fullData,
                      columnConfig,
                      validationScope,
                      dbConnection: state.dbConnection,
                    },
                  })
                }
                className="inline-flex items-center gap-2 self-end rounded-full bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] px-8 py-3.5 text-[16px] font-semibold text-white shadow-[0_8px_32px_-6px_rgba(30,136,229,0.55)] transition hover:scale-[1.02] hover:brightness-110 sm:self-auto"
              >
                Go to results
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </section>
        </div>
      </motion.div>
    </div>
  );
}

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ChevronDown,
  CloudUpload,
  Cylinder,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Server,
  Settings2,
  Table2,
  User,
} from "lucide-react";
import { ApiError } from "../../lib/apiClient";
import {
  connectDatabase,
  fetchTableData,
  fetchTableFullData,
  type DbConnectionPayload,
  type TablePreviewData,
} from "../../lib/dbApi";
import { parseFile } from "../../lib/localFilePreview";
import { TableDataPreview } from "./TableDataPreview";

type TabId = "upload" | "database";

export type DbType = "postgresql" | "mysql" | "sqlserver";

const DB_OPTIONS: { id: DbType; label: string }[] = [
  { id: "postgresql", label: "PostgreSQL" },
  { id: "mysql", label: "MySQL" },
  { id: "sqlserver", label: "SQL Server" },
];

function DbTypeIcon({ type }: { type: DbType }) {
  const map: Record<DbType, string> = {
    postgresql: "bg-[#336791]",
    mysql: "bg-[#00758F]",
    sqlserver: "bg-[#A91D22]",
  };
  const letter: Record<DbType, string> = {
    postgresql: "P",
    mysql: "M",
    sqlserver: "S",
  };
  return (
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[13px] font-bold text-white ${map[type]}`}
      aria-hidden
    >
      {letter[type]}
    </span>
  );
}

const fieldShellBase =
  "group relative flex min-h-[46px] items-center gap-3 rounded-[10px] border bg-white/[0.03] px-3 transition-[border-color,box-shadow] duration-200 ease-in-out";

function fieldShellClass(hasError: boolean) {
  return `${fieldShellBase} border-white/[0.08] ${
    hasError
      ? "border-red-400/50 focus-within:border-red-400/60 focus-within:shadow-[0_0_0_3px_rgba(248,113,113,0.18)]"
      : "focus-within:border-[#1E88E5] focus-within:shadow-[0_0_0_3px_rgba(30,136,229,0.2)]"
  }`;
}

const inputClass =
  "ds-input-autofill w-full min-w-0 border-0 bg-transparent py-2.5 text-[15px] text-white placeholder:text-[#A0AEC0] outline-none ring-0";

export function ChooseDataSourceCard() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const formId = useId();

  const [tab, setTab] = useState<TabId>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [dbType, setDbType] = useState<DbType>("postgresql");
  const [host, setHost] = useState("");
  const [dbName, setDbName] = useState("");
  const [dbUser, setDbUser] = useState("");
  const [dbPassword, setDbPassword] = useState("");
  const [connString, setConnString] = useState("");
  const [touched, setTouched] = useState(false);
  const [dbErrors, setDbErrors] = useState<Partial<Record<"host" | "dbName" | "password" | "user", string>>>({});
  const [showDbPassword, setShowDbPassword] = useState(false);

  const [dbConnected, setDbConnected] = useState(false);
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState("");
  const [preview, setPreview] = useState<TablePreviewData | null>(null);
  const [connectLoading, setConnectLoading] = useState(false);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analyzeLoading, setAnalyzeLoading] = useState(false);
  const payloadRef = useRef<DbConnectionPayload | null>(null);

  const buildConnectionPayload = useCallback((): DbConnectionPayload => {
    return {
      type: dbType,
      host: host.trim(),
      database: dbName.trim(),
      username: dbUser.trim(),
      password: dbPassword,
    };
  }, [dbType, host, dbName, dbUser, dbPassword]);

  const invalidateConnection = useCallback(() => {
    setDbConnected(false);
    setTables([]);
    setSelectedTable("");
    setPreview(null);
    setConnectError(null);
    setFetchError(null);
  }, []);

  const canProcess = useMemo(() => {
    if (tab === "upload") return file !== null;
    return (
      dbConnected &&
      Boolean(selectedTable) &&
      preview !== null &&
      !connectLoading &&
      !fetchLoading
    );
  }, [tab, file, dbConnected, selectedTable, preview, connectLoading, fetchLoading]);

  useEffect(() => {
    payloadRef.current = buildConnectionPayload();
  });

  useEffect(() => {
    if (!dbConnected || !selectedTable) {
      if (!selectedTable) setPreview(null);
      return;
    }
    let cancelled = false;
    async function load() {
      setFetchLoading(true);
      setFetchError(null);
      setPreview(null);
      try {
        const p = payloadRef.current;
        if (!p) return;
        const data = await fetchTableData(p, selectedTable);
        if (!cancelled) setPreview(data);
      } catch (e) {
        if (!cancelled) {
          setFetchError(e instanceof ApiError ? e.message : "Could not load table preview.");
        }
      } finally {
        if (!cancelled) setFetchLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [dbConnected, selectedTable]);

  const validateDb = useCallback(() => {
    const e: typeof dbErrors = {};
    if (!host.trim()) e.host = "Host is required.";
    if (!dbName.trim()) e.dbName = "Database name is required.";
    if (!dbUser.trim()) e.user = "Username is required.";
    if (!dbPassword) e.password = "Password is required.";
    setDbErrors(e);
    return Object.keys(e).length === 0;
  }, [host, dbName, dbUser, dbPassword]);

  const handleConnect = async () => {
    setTouched(true);
    if (!validateDb()) return;
    setConnectLoading(true);
    setConnectError(null);
    try {
      const payload = buildConnectionPayload();
      const list = await connectDatabase(payload);
      payloadRef.current = payload;
      setTables([...list].sort((a, b) => a.localeCompare(b)));
      setDbConnected(true);
      setSelectedTable("");
      setPreview(null);
      setFetchError(null);
    } catch (e) {
      setDbConnected(false);
      setTables([]);
      setSelectedTable("");
      setPreview(null);
      setConnectError(e instanceof ApiError ? e.message : "Connection failed.");
    } finally {
      setConnectLoading(false);
    }
  };

  const onProcess = async () => {
    if (tab === "upload") {
      if (!file) return;
      setAnalyzeLoading(true);
      setAnalyzeError(null);
      try {
        const { columns, previewRows, fullData } = await parseFile(file);
        navigate("/configure", {
          replace: false,
          state: {
            source: "upload",
            fileName: file.name,
            columns,
            previewRows,
            fullData,
          },
        });
      } catch {
        setAnalyzeError("Failed to read file locally.");
      } finally {
        setAnalyzeLoading(false);
      }
      return;
    }
    if (!preview || !selectedTable) return;
    setAnalyzeLoading(true);
    setAnalyzeError(null);
    try {
      const payload = buildConnectionPayload();
      const full = await fetchTableFullData(payload, selectedTable);
      navigate("/configure", {
        replace: false,
        state: {
          source: "database",
          table: selectedTable,
          columns: full.columns,
          previewRows: full.rows.slice(0, 10),
          fullData: full.rows,
          dbConnection: payload,
        },
      });
    } catch (e) {
      setAnalyzeError(e instanceof ApiError ? e.message : "Could not load the full table for validation.");
    } finally {
      setAnalyzeLoading(false);
    }
  };

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const ok = /\.(csv|xlsx|xls|parquet)$/i.test(f.name);
    if (!ok) return;
    setFile(f);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    pickFile(e.dataTransfer.files[0]);
  };

  const handleSampleDataset = () => {
    const csv = "id,name,score\n1,Alice,98\n2,Bob,87\n";
    setFile(new File([csv], "sample_dataset.csv", { type: "text/csv" }));
    setTab("upload");
  };

  return (
    <div className="w-full max-w-[900px] rounded-2xl border border-white/[0.08] bg-white/[0.03] shadow-ds-card backdrop-blur-[10px]">
      {/* Tabs */}
      <div className="flex border-b border-white/[0.08]">
        {(
          [
            { id: "upload" as const, label: "Upload File" },
            { id: "database" as const, label: "Connect Database" },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative flex-1 px-4 py-4 text-[15px] font-semibold transition-all duration-[250ms] ease-in-out ${
                active ? "text-white" : "text-[#A0AEC0]/60 hover:text-[#A0AEC0]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="tabGlow"
                  className="absolute inset-x-0 top-0 h-[3px] rounded-b-sm bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] shadow-[0_0_24px_rgba(66,165,245,0.55)]"
                  transition={{ type: "spring", stiffness: 400, damping: 35 }}
                />
              )}
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="p-6 sm:p-8">
        <AnimatePresence mode="wait">
          {tab === "upload" ? (
            <motion.div
              key="upload"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
              className="grid gap-8 lg:grid-cols-[1fr_280px] lg:items-start"
            >
              <div>
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 transition-all duration-[250ms] ease-in-out ${
                    dragOver
                      ? "border-[#42A5F5]/80 bg-[#1E88E5]/10 shadow-[0_0_40px_-8px_rgba(30,136,229,0.45)]"
                      : "border-[rgba(66,165,245,0.35)] bg-black/20 hover:border-[#42A5F5]/50"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.xls,.parquet"
                    className="hidden"
                    onChange={(e) => pickFile(e.target.files?.[0])}
                  />
                  <CloudUpload
                    className="mx-auto h-14 w-14 text-[#42A5F5] drop-shadow-[0_0_20px_rgba(66,165,245,0.5)]"
                    strokeWidth={1.25}
                    aria-hidden
                  />
                  <p className="mt-4 text-center text-[17px] font-semibold text-white">Drag &amp; Drop a file here</p>
                  <button
                    type="button"
                    className="mt-6 rounded-full bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] px-10 py-2.5 text-[15px] font-semibold text-white shadow-[0_8px_32px_-6px_rgba(30,136,229,0.55)] transition duration-[250ms] hover:scale-[1.02] hover:brightness-110"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                  >
                    Upload
                  </button>
                  {file ? (
                    <p className="mt-4 max-w-full truncate text-center text-[14px] font-medium text-emerald-300">
                      Selected: {file.name}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                <p className="text-[13px] leading-relaxed text-[#A0AEC0]">
                  <span className="font-medium text-white/90">Supported formats:</span>
                  <br />
                  CSV, Excel (.xlsx), Parquet (.parquet)
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="database"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
              className="space-y-5"
            >
              <form
                autoComplete="off"
                onSubmit={(e) => e.preventDefault()}
                className="space-y-5"
              >
                {/* Prevent Chrome from linking this form to login credentials */}
                <input type="text" name="prevent_autofill" className="hidden" tabIndex={-1} autoComplete="off" readOnly aria-hidden />
                <p className="text-[13px] font-semibold uppercase tracking-wider text-white/90">Database connection details</p>

              <div>
                <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-db`}>
                  Select database type
                </label>
                <div className={`${fieldShellClass(false)} min-h-[46px] pl-2`}>
                  <DbTypeIcon type={dbType} />
                  <select
                    id={`${formId}-db`}
                    value={dbType}
                    onChange={(e) => {
                      setDbType(e.target.value as DbType);
                      if (dbConnected) invalidateConnection();
                    }}
                    className="ds-input-autofill min-h-[46px] w-full flex-1 cursor-pointer appearance-none border-0 bg-transparent py-2.5 pr-8 text-[15px] text-white outline-none ring-0"
                  >
                    {DB_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id} className="bg-[#132F5C]">
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A0AEC0]"
                    aria-hidden
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-host`}>
                  Host / Server IP
                </label>
                <div className={fieldShellClass(Boolean(touched && dbErrors.host))}>
                  <Settings2 className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                  <input
                    id={`${formId}-host`}
                    name={`datasense-host-${formId}`}
                    className={inputClass}
                    autoComplete="off"
                    placeholder="e.g. db.example.com"
                    value={host}
                    onChange={(e) => {
                      setHost(e.target.value);
                      if (dbConnected) invalidateConnection();
                    }}
                  />
                </div>
                {touched && dbErrors.host ? <p className="mt-1 text-[13px] text-red-300">{dbErrors.host}</p> : null}
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-dbname`}>
                  Database name
                </label>
                <div className={fieldShellClass(Boolean(touched && dbErrors.dbName))}>
                  <Cylinder className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                  <input
                    id={`${formId}-dbname`}
                    name={`datasense-dbname-${formId}`}
                    className={inputClass}
                    autoComplete="off"
                    placeholder="Database name"
                    value={dbName}
                    onChange={(e) => {
                      setDbName(e.target.value);
                      if (dbConnected) invalidateConnection();
                    }}
                  />
                </div>
                {touched && dbErrors.dbName ? <p className="mt-1 text-[13px] text-red-300">{dbErrors.dbName}</p> : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-user`}>
                    Username
                  </label>
                  <div className={fieldShellClass(Boolean(touched && dbErrors.user))}>
                    <User className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                    <input
                      id={`${formId}-user`}
                      name={`datasense-db-user-${formId}`}
                      className={inputClass}
                      autoComplete="off"
                      placeholder="Username"
                    value={dbUser}
                    onChange={(e) => {
                      setDbUser(e.target.value);
                      if (dbConnected) invalidateConnection();
                    }}
                  />
                  </div>
                  {touched && dbErrors.user ? <p className="mt-1 text-[13px] text-red-300">{dbErrors.user}</p> : null}
                </div>
                <div className="min-w-0">
                  <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-pw`}>
                    Password
                  </label>
                  <div className={fieldShellClass(Boolean(touched && dbErrors.password))}>
                    <Lock className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                    <input
                      id={`${formId}-pw`}
                      name={`datasense-db-password-${formId}`}
                      type={showDbPassword ? "text" : "password"}
                      className={`${inputClass} flex-1 pr-2`}
                      autoComplete="new-password"
                      placeholder="••••••••"
                    value={dbPassword}
                    onChange={(e) => {
                      setDbPassword(e.target.value);
                      if (dbConnected) invalidateConnection();
                    }}
                  />
                    <div className="flex shrink-0 items-center gap-1">
                      {touched && dbErrors.password ? (
                        <AlertCircle className="h-[18px] w-[18px] text-red-400" aria-hidden />
                      ) : null}
                      <button
                        type="button"
                        tabIndex={-1}
                        className="rounded-lg p-1.5 text-[#A0AEC0] transition hover:bg-white/[0.06] hover:text-white"
                        onClick={() => setShowDbPassword((s) => !s)}
                        aria-label={showDbPassword ? "Hide password" : "Show password"}
                      >
                        {showDbPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                      </button>
                    </div>
                  </div>
                  {touched && dbErrors.password ? (
                    <p className="mt-1 text-[13px] text-red-300">{dbErrors.password}</p>
                  ) : null}
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  disabled={connectLoading || fetchLoading}
                  onClick={handleConnect}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#42A5F5]/40 bg-gradient-to-r from-[#1E88E5]/90 to-[#42A5F5]/90 py-3 text-[15px] font-semibold text-white shadow-[0_0_24px_-6px_rgba(30,136,229,0.45)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {connectLoading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                      Connecting…
                    </>
                  ) : (
                    <>
                      <Database className="h-5 w-5 opacity-90" aria-hidden />
                      Connect
                    </>
                  )}
                </button>
                {connectError ? (
                  <p className="mt-2 text-center text-[13px] text-red-300" role="alert">
                    {connectError}
                  </p>
                ) : null}
              </div>

              {dbConnected && tables.length > 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4"
                >
                  <label className="mb-1.5 block text-[13px] font-medium text-white" htmlFor={`${formId}-table`}>
                    Select table
                  </label>
                  <div className={`${fieldShellClass(false)} relative`}>
                    <Table2 className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#A0AEC0]" aria-hidden />
                    <select
                      id={`${formId}-table`}
                      value={selectedTable}
                      disabled={fetchLoading || connectLoading}
                      onChange={(e) => setSelectedTable(e.target.value)}
                      className="ds-input-autofill min-h-[46px] w-full cursor-pointer appearance-none border-0 bg-transparent py-2.5 pl-10 pr-10 text-[15px] text-white outline-none ring-0 disabled:opacity-50"
                    >
                      <option value="" className="bg-[#132F5C]">
                        Choose a table…
                      </option>
                      {tables.map((t) => (
                        <option key={t} value={t} className="bg-[#132F5C]">
                          {t}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A0AEC0]" aria-hidden />
                  </div>

                  {fetchLoading ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-[14px] text-[#A0AEC0]">
                      <Loader2 className="h-6 w-6 animate-spin text-[#42A5F5]" aria-hidden />
                      Loading preview…
                    </div>
                  ) : null}

                  {fetchError ? (
                    <p className="text-center text-[13px] text-red-300" role="alert">
                      {fetchError}
                    </p>
                  ) : null}

                  {preview && preview.rows.length > 0 && !fetchLoading ? (
                    <div className="space-y-2">
                      <p className="text-[12px] font-medium uppercase tracking-wide text-[#A0AEC0]">Data preview (first 10 rows)</p>
                      <TableDataPreview columns={preview.columns} rows={preview.rows.slice(0, 10)} />
                    </div>
                  ) : null}

                  {preview && preview.rows.length === 0 && !fetchLoading && selectedTable ? (
                    <p className="py-4 text-center text-[14px] text-[#A0AEC0]">This table has no rows in the preview window.</p>
                  ) : null}
                </motion.div>
              ) : null}

              {dbConnected && tables.length === 0 && !connectLoading ? (
                <p className="text-center text-[13px] text-[#A0AEC0]">No tables found in this database.</p>
              ) : null}

              <div>
                <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-cs`}>
                  Direct connection string <span className="text-[#A0AEC0]/70">(optional)</span>
                </label>
                <div className={`${fieldShellClass(false)} min-h-0 items-start py-2`}>
                  <Server className="mt-2.5 h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                  <textarea
                    id={`${formId}-cs`}
                    name={`datasense-conn-${formId}`}
                    rows={3}
                    className={`ds-input-autofill min-h-[5rem] w-full resize-none border-0 bg-transparent py-2 text-[15px] text-white placeholder:text-[#A0AEC0] outline-none ring-0`}
                    autoComplete="off"
                    placeholder="Optional JDBC / connection string"
                    value={connString}
                    onChange={(e) => setConnString(e.target.value)}
                  />
                </div>
              </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer / CTA */}
      <div className="border-t border-white/[0.08] px-6 py-4 sm:px-8">
        <div className="flex flex-col items-center gap-2">
          <div className="relative flex min-h-[52px] w-full max-w-md items-center justify-center">
            <ProcessButtonWrapper
              disabled={!canProcess || analyzeLoading}
              loading={analyzeLoading}
              onClick={() => void onProcess()}
              tooltip={
                tab === "upload"
                  ? "Choose and configure a data source to proceed."
                  : "Connect to your database, select a table, and load a preview first."
              }
            />
          </div>
          {analyzeError ? (
            <p className="max-w-md text-center text-[13px] text-red-300" role="alert">
              {analyzeError}
            </p>
          ) : null}
          <p className="text-center text-[14px] text-[#A0AEC0]">
            Need help?{" "}
            <button
              type="button"
              onClick={handleSampleDataset}
              className="font-medium text-[#42A5F5] underline-offset-4 transition hover:text-[#64B5F6] hover:underline"
            >
              Get a Sample Dataset
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}

function ProcessButtonWrapper({
  disabled,
  loading,
  onClick,
  tooltip,
}: {
  disabled: boolean;
  loading?: boolean;
  onClick: () => void;
  tooltip: string;
}) {
  const [hover, setHover] = useState(false);

  return (
    <span
      className="relative flex w-full max-w-md justify-center"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        disabled={disabled || Boolean(loading)}
        title={disabled && !loading ? tooltip : undefined}
        onClick={onClick}
        className={`relative w-full rounded-full px-8 py-3.5 text-[16px] font-semibold transition-all duration-[250ms] ease-in-out ${
          disabled
            ? "cursor-not-allowed bg-white/[0.08] text-[#A0AEC0]/50 opacity-60"
            : "cursor-pointer bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] text-white shadow-[0_8px_32px_-6px_rgba(30,136,229,0.55)] hover:scale-[1.02] hover:brightness-110"
        }`}
      >
        {loading ? (
          <span className="inline-flex items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            Analyzing…
          </span>
        ) : (
          "Process & Analyze"
        )}
      </button>
      {disabled && hover ? (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-1/2 top-full z-50 mt-3 w-[min(calc(100vw-2rem),280px)] -translate-x-1/2 rounded-lg border border-white/10 bg-[#0f1f33]/95 px-3 py-2 text-center text-[12px] font-normal leading-snug text-[#E2E8F0] shadow-xl backdrop-blur-md sm:left-full sm:top-1/2 sm:mt-0 sm:ml-3 sm:w-[260px] sm:translate-x-0 sm:-translate-y-1/2 sm:text-left"
        >
          <span className="flex items-start justify-center gap-2 sm:justify-start">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A0AEC0]" aria-hidden />
            {tooltip}
          </span>
        </span>
      ) : null}
    </span>
  );
}

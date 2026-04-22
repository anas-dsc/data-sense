import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
import { connectDatabase, fetchTableData, type DbConnectionPayload, type TablePreviewData } from "../../lib/dbApi";
import { TableDataPreview } from "../analyze/TableDataPreview";

export type SourceTabId = "upload" | "database";
export type DbType = "postgresql" | "mysql" | "sqlserver";

export type CompareSourceState = {
  tab: SourceTabId;
  file: File | null;
  dragOver: boolean;
  dbType: DbType;
  host: string;
  database: string;
  username: string;
  password: string;
  connectionString: string;
  showPassword: boolean;
  tables: string[];
  selectedTable: string;
  preview: TablePreviewData | null;
  connectLoading: boolean;
  fetchLoading: boolean;
  connectError: string | null;
  fetchError: string | null;
  connected: boolean;
};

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

type Props = {
  label: string;
  sourceId: "source1" | "source2";
  onConnectionChange: (connected: boolean, details: CompareSourceState) => void;
};

export function CompareSourceCard({ label, sourceId, onConnectionChange }: Props) {
  const formId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** Parent may pass an inline handler; keep latest without listing it in effect deps (avoids render loops). */
  const onConnectionChangeRef = useRef(onConnectionChange);
  onConnectionChangeRef.current = onConnectionChange;

  const [tab, setTab] = useState<SourceTabId>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [dbType, setDbType] = useState<DbType>("postgresql");
  const [host, setHost] = useState("");
  const [database, setDatabase] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [connectionString, setConnectionString] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [touched, setTouched] = useState(false);
  const [dbErrors, setDbErrors] = useState<Partial<Record<"host" | "database" | "password" | "username", string>>>({});

  const [connectLoading, setConnectLoading] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [dbConnected, setDbConnected] = useState(false);
  const lastPayloadRef = useRef<DbConnectionPayload | null>(null);

  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState("");
  const [preview, setPreview] = useState<TablePreviewData | null>(null);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const connected = useMemo(() => {
    if (tab === "upload") return file !== null;
    return dbConnected && Boolean(selectedTable) && preview !== null && !connectLoading && !fetchLoading;
  }, [tab, file, dbConnected, selectedTable, preview, connectLoading, fetchLoading]);

  useEffect(() => {
    const snapshot: CompareSourceState = {
      tab,
      file,
      dragOver,
      dbType,
      host,
      database,
      username,
      password,
      connectionString,
      showPassword,
      tables,
      selectedTable,
      preview,
      connectLoading,
      fetchLoading,
      connectError,
      fetchError,
      connected,
    };
    onConnectionChangeRef.current(connected, snapshot);
  }, [
    tab,
    file,
    dragOver,
    dbType,
    host,
    database,
    username,
    password,
    connectionString,
    showPassword,
    tables,
    selectedTable,
    preview,
    connectLoading,
    fetchLoading,
    connectError,
    fetchError,
    connected,
  ]);

  const invalidateDbConnection = useCallback(() => {
    setDbConnected(false);
    setConnectError(null);
    lastPayloadRef.current = null;
    setTables([]);
    setSelectedTable("");
    setPreview(null);
    setFetchLoading(false);
    setFetchError(null);
  }, []);

  const validateDb = useCallback(() => {
    const e: typeof dbErrors = {};
    if (!host.trim()) e.host = "Host is required.";
    if (!database.trim()) e.database = "Database name is required.";
    if (!username.trim()) e.username = "Username is required.";
    if (!password) e.password = "Password is required.";
    setDbErrors(e);
    return Object.keys(e).length === 0;
  }, [host, database, username, password]);

  const canConnect = useMemo(() => {
    if (connectLoading) return false;
    return Boolean(host.trim() && database.trim() && username.trim() && password);
  }, [connectLoading, host, database, username, password]);

  const handleConnect = async () => {
    setTouched(true);
    if (!validateDb()) return;
    setConnectLoading(true);
    setConnectError(null);
    setFetchError(null);
    setPreview(null);
    setSelectedTable("");
    try {
      const payload: DbConnectionPayload = {
        type: dbType,
        host: host.trim(),
        database: database.trim(),
        username: username.trim(),
        password,
      };
      const list = await connectDatabase(payload);
      lastPayloadRef.current = payload;
      setDbConnected(true);
      setTables([...list].sort((a, b) => a.localeCompare(b)));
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

  useEffect(() => {
    if (tab !== "database") return;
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
        const p = lastPayloadRef.current;
        if (!p) return;
        const data = await fetchTableData(p, selectedTable);
        if (!cancelled) setPreview(data);
      } catch (e) {
        if (!cancelled) setFetchError(e instanceof ApiError ? e.message : "Could not load table preview.");
      } finally {
        if (!cancelled) setFetchLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [tab, dbConnected, selectedTable]);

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

  return (
    <motion.section
      whileHover={{ y: -2 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] shadow-ds-card backdrop-blur-[10px]"
    >
      <div
        className="pointer-events-none absolute -inset-4 rounded-[22px] opacity-0 blur-2xl transition-opacity duration-300 ease-in-out group-hover:opacity-100"
        style={{
          background: "radial-gradient(ellipse 70% 45% at 50% 0%, rgba(66,165,245,0.22) 0%, transparent 65%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/[0.06] transition-shadow duration-300 group-hover:shadow-[inset_0_0_28px_rgba(255,255,255,0.06)]"
        aria-hidden
      />

      <div className="relative z-10">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-5">
          <div>
            <p className="text-[12px] font-semibold tracking-[0.18em] text-white/70">{label}</p>
            <p className="mt-1 text-[14px] text-[#A0AEC0]">Choose how to connect this source.</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-white/[0.10] bg-black/20 px-3 py-1.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                connected ? "bg-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.65)]" : "bg-white/20"
              }`}
              aria-hidden
            />
            <span className="text-[12px] font-medium text-[#A0AEC0]">{connected ? "Connected" : "Not connected"}</span>
          </div>
        </div>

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
                onClick={() => {
                  setTab(t.id);
                  if (t.id === "upload") {
                    // Upload readiness is computed from `file`.
                    return;
                  }
                  // Database readiness is computed from `dbConnected + selectedTable + preview`.
                }}
                className={`relative flex-1 px-4 py-4 text-[15px] font-semibold transition-all duration-[250ms] ease-in-out ${
                  active ? "text-white" : "text-[#A0AEC0]/60 hover:text-[#A0AEC0]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`${sourceId}-tabGlow`}
                    className="absolute inset-x-0 top-0 h-[3px] rounded-b-sm bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] shadow-[0_0_24px_rgba(66,165,245,0.55)]"
                    transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  />
                )}
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="p-6">
          <AnimatePresence mode="wait">
            {tab === "upload" ? (
              <motion.div
                key="upload"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                className="space-y-4"
              >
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
                  onDragLeave={() => {
                    setDragOver(false);
                  }}
                  onDrop={onDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 transition-all duration-[250ms] ease-in-out ${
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
                    className="mx-auto h-12 w-12 text-[#42A5F5] drop-shadow-[0_0_20px_rgba(66,165,245,0.5)]"
                    strokeWidth={1.25}
                    aria-hidden
                  />
                  <p className="mt-4 text-center text-[16px] font-semibold text-white">Drag &amp; Drop a file here</p>
                  <button
                    type="button"
                    className="mt-5 rounded-full bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] px-10 py-2.5 text-[15px] font-semibold text-white shadow-[0_8px_32px_-6px_rgba(30,136,229,0.55)] transition duration-[250ms] hover:scale-[1.02] hover:brightness-110"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                  >
                    Upload
                  </button>
                  <p className="mt-3 text-center text-[12px] text-[#A0AEC0]">Supported formats: CSV, Excel (.xlsx), Parquet</p>
                </div>

                {file ? (
                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                    <p className="truncate text-[13px] font-medium text-emerald-300">Selected: {file.name}</p>
                  </div>
                ) : null}
              </motion.div>
            ) : (
              <motion.div
                key="database"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                className="space-y-5"
              >
                <form autoComplete="off" onSubmit={(e) => e.preventDefault()} className="space-y-4">
                  {/* Prevent Chrome from linking this form to login credentials */}
                  <input type="text" name="prevent_autofill" className="hidden" tabIndex={-1} autoComplete="off" readOnly aria-hidden />

                  <div>
                    <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-db-${sourceId}`}>
                      Database type
                    </label>
                    <div className={`${fieldShellClass(false)} min-h-[46px] pl-2`}>
                      <DbTypeIcon type={dbType} />
                      <select
                        id={`${formId}-db-${sourceId}`}
                        value={dbType}
                        onChange={(e) => {
                          setDbType(e.target.value as DbType);
                          if (dbConnected) invalidateDbConnection();
                        }}
                        className="ds-input-autofill min-h-[46px] w-full flex-1 cursor-pointer appearance-none border-0 bg-transparent py-2.5 pr-8 text-[15px] text-white outline-none ring-0"
                      >
                        {DB_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id} className="bg-[#132F5C]">
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A0AEC0]" aria-hidden />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-host-${sourceId}`}>
                      Host / Server IP
                    </label>
                    <div className={fieldShellClass(Boolean(touched && dbErrors.host))}>
                      <Settings2 className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                      <input
                        id={`${formId}-host-${sourceId}`}
                        name={`datasense-host-${formId}-${sourceId}`}
                        className={inputClass}
                        autoComplete="off"
                        placeholder="e.g. db.example.com"
                        value={host}
                        onChange={(e) => {
                          setHost(e.target.value);
                          if (dbConnected) invalidateDbConnection();
                        }}
                      />
                    </div>
                    {touched && dbErrors.host ? <p className="mt-1 text-[13px] text-red-300">{dbErrors.host}</p> : null}
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-dbname-${sourceId}`}>
                      Database name
                    </label>
                    <div className={fieldShellClass(Boolean(touched && dbErrors.database))}>
                      <Cylinder className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                      <input
                        id={`${formId}-dbname-${sourceId}`}
                        name={`datasense-dbname-${formId}-${sourceId}`}
                        className={inputClass}
                        autoComplete="off"
                        placeholder="Database name"
                        value={database}
                        onChange={(e) => {
                          setDatabase(e.target.value);
                          if (dbConnected) invalidateDbConnection();
                        }}
                      />
                    </div>
                    {touched && dbErrors.database ? <p className="mt-1 text-[13px] text-red-300">{dbErrors.database}</p> : null}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="min-w-0">
                      <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-user-${sourceId}`}>
                        Username
                      </label>
                      <div className={fieldShellClass(Boolean(touched && dbErrors.username))}>
                        <User className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                        <input
                          id={`${formId}-user-${sourceId}`}
                          name={`datasense-db-user-${formId}-${sourceId}`}
                          className={inputClass}
                          autoComplete="off"
                          placeholder="Username"
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value);
                            if (dbConnected) invalidateDbConnection();
                          }}
                        />
                      </div>
                      {touched && dbErrors.username ? <p className="mt-1 text-[13px] text-red-300">{dbErrors.username}</p> : null}
                    </div>
                    <div className="min-w-0">
                      <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-pw-${sourceId}`}>
                        Password
                      </label>
                      <div className={fieldShellClass(Boolean(touched && dbErrors.password))}>
                        <Lock className="h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                        <input
                          id={`${formId}-pw-${sourceId}`}
                          name={`datasense-db-password-${formId}-${sourceId}`}
                          type={showPassword ? "text" : "password"}
                          className={`${inputClass} flex-1 pr-2`}
                          autoComplete="new-password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (dbConnected) invalidateDbConnection();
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
                            onClick={() => {
                              setShowPassword((s) => !s);
                            }}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                          </button>
                        </div>
                      </div>
                      {touched && dbErrors.password ? <p className="mt-1 text-[13px] text-red-300">{dbErrors.password}</p> : null}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[13px] text-[#A0AEC0]" htmlFor={`${formId}-cs-${sourceId}`}>
                      Direct connection string <span className="text-[#A0AEC0]/70">(optional)</span>
                    </label>
                    <div className={`${fieldShellClass(false)} min-h-0 items-start py-2`}>
                      <Server className="mt-2.5 h-[18px] w-[18px] shrink-0 text-[#A0AEC0]" aria-hidden />
                      <textarea
                        id={`${formId}-cs-${sourceId}`}
                        name={`datasense-conn-${formId}-${sourceId}`}
                        rows={3}
                        className="ds-input-autofill min-h-[5rem] w-full resize-none border-0 bg-transparent py-2 text-[15px] text-white placeholder:text-[#A0AEC0] outline-none ring-0"
                        autoComplete="off"
                        placeholder="Optional JDBC / connection string"
                        value={connectionString}
                        onChange={(e) => {
                          setConnectionString(e.target.value);
                        }}
                      />
                    </div>
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={!canConnect}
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
                </form>

                {dbConnected && tables.length > 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3 }}
                    className="space-y-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4"
                  >
                    <label className="mb-1.5 block text-[13px] font-medium text-white" htmlFor={`${formId}-table-${sourceId}`}>
                      Select Table
                    </label>
                    <div className={`${fieldShellClass(false)} relative`}>
                      <Table2 className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#A0AEC0]" aria-hidden />
                      <select
                        id={`${formId}-table-${sourceId}`}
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
                        <p className="text-[12px] font-medium uppercase tracking-wide text-[#A0AEC0]">Data preview</p>
                        <TableDataPreview columns={preview.columns} rows={preview.rows} />
                      </div>
                    ) : null}

                    {preview && preview.rows.length === 0 && !fetchLoading && selectedTable ? (
                      <p className="py-4 text-center text-[14px] text-[#A0AEC0]">No data returned for this table preview.</p>
                    ) : null}
                  </motion.div>
                ) : null}

                {dbConnected && tables.length === 0 && !connectLoading ? (
                  <p className="text-center text-[13px] text-[#A0AEC0]">No tables found in this database.</p>
                ) : null}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.section>
  );
}


import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Lock } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { CompareSourceCard, type CompareSourceState } from "../components/compare/CompareSourceCard";
import { inferDatasetAFileTypeFromFile, type AlignSidePayload } from "../lib/alignmentApi";

function buildSidePayload(details: CompareSourceState): AlignSidePayload | null {
  if (details.tab === "upload") {
    if (!details.file) return null;
    return { mode: "upload", file: details.file, file_type: inferDatasetAFileTypeFromFile(details.file) };
  }
  if (!details.connected || !details.selectedTable) return null;
  return {
    mode: "database",
    connection: {
      type: details.dbType,
      host: details.host.trim(),
      database: details.database.trim(),
      username: details.username.trim(),
      password: details.password,
    },
    table: details.selectedTable,
  };
}

export function ComparePage() {
  const navigate = useNavigate();
  const [source1Connected, setSource1Connected] = useState(false);
  const [source2Connected, setSource2Connected] = useState(false);
  const [source1Details, setSource1Details] = useState<CompareSourceState | null>(null);
  const [source2Details, setSource2Details] = useState<CompareSourceState | null>(null);

  const canCompare = useMemo(() => source1Connected && source2Connected, [source1Connected, source2Connected]);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div
        className="relative z-10 mx-auto flex min-h-screen max-w-[1100px] flex-col px-4 py-8 sm:px-6 sm:py-12"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <Link
          to="/dashboard"
          replace
          className="relative z-50 mb-8 inline-flex w-fit items-center gap-2 text-[14px] font-medium text-[#42A5F5] transition hover:text-[#64B5F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to dashboard
        </Link>

        <div className="mx-auto w-full text-center">
          <h1 className="text-[32px] font-bold tracking-tight text-white">Compare &amp; Sync Data</h1>
          <p className="mt-2 text-[16px] text-[#A0AEC0]">
            Select your editable dataset (A) and a read-only reference dataset (B).
          </p>
        </div>

        <div className="mx-auto mt-10 w-full max-w-[1000px] rounded-2xl border border-white/[0.08] bg-white/[0.03] shadow-ds-card backdrop-blur-[10px]">
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-5">
            <p className="text-[12px] font-semibold tracking-[0.22em] text-white/70">YOUR DATASET (A)</p>
            <p className="text-[12px] font-semibold tracking-[0.22em] text-white/70">REFERENCE DATASET (B)</p>
          </div>

          <div className="grid gap-6 p-6 md:grid-cols-2 md:gap-8 md:p-8">
            <CompareSourceCard
              label="DATASET A"
              sourceId="source1"
              onConnectionChange={(connected, details) => {
                setSource1Connected(connected);
                setSource1Details(details);
              }}
            />
            <CompareSourceCard
              label="DATASET B"
              sourceId="source2"
              onConnectionChange={(connected, details) => {
                setSource2Connected(connected);
                setSource2Details(details);
              }}
            />
          </div>

          <div className="border-t border-white/[0.08] px-6 py-6 md:px-8">
            <div className="flex flex-col items-center gap-4">
              <div className="relative flex min-h-[54px] w-full max-w-md items-center justify-center">
                <CompareButton
                  disabled={!canCompare}
                  tooltip="Configure both sources to enable comparison."
                  onClick={() => {
                    if (!source1Details || !source2Details) return;
                    const sideA = buildSidePayload(source1Details);
                    const sideB = buildSidePayload(source2Details);
                    if (!sideA || !sideB) return;
                    navigate("/compare/sync/configure", { state: { sideA, sideB } });
                  }}
                />
              </div>
              <div className="flex w-full max-w-3xl flex-col items-center justify-between gap-3 text-[13px] text-[#A0AEC0] sm:flex-row">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${source1Connected ? "bg-emerald-400" : "bg-white/20"}`}
                    aria-hidden
                  />
                  <span className="font-medium text-white/90">Dataset A:</span>
                  <span>{source1Connected ? "✔" : "—"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${source2Connected ? "bg-emerald-400" : "bg-white/20"}`}
                    aria-hidden
                  />
                  <span className="font-medium text-white/90">Dataset B:</span>
                  <span>{source2Connected ? "✔" : "—"}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function CompareButton({
  disabled,
  tooltip,
  onClick,
}: {
  disabled: boolean;
  tooltip: string;
  onClick: () => void;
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
        disabled={disabled}
        title={disabled ? tooltip : undefined}
        onClick={onClick}
        className={`relative w-full rounded-full px-8 py-3.5 text-[16px] font-semibold transition-all duration-[250ms] ease-in-out ${
          disabled
            ? "cursor-not-allowed bg-white/[0.08] text-[#A0AEC0]/50 opacity-60"
            : "cursor-pointer bg-gradient-to-r from-[#1E88E5] to-[#42A5F5] text-white shadow-[0_8px_32px_-6px_rgba(30,136,229,0.55)] hover:scale-[1.02] hover:brightness-110"
        }`}
      >
        Compare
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

import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { DashboardBackground } from "../components/dashboard/DashboardBackground";
import { LogoMark } from "../components/DataSenseLogo";
import { ApiError } from "../lib/apiClient";
import { runCompareQuality, type CompareSidePayload } from "../lib/compareApi";

type LocationState = {
  compare?: { sideA: CompareSidePayload; sideB: CompareSidePayload };
};

export function ProcessingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const [hint, setHint] = useState("Preparing comparison…");

  useEffect(() => {
    const payload = state?.compare;
    if (!payload) {
      navigate("/compare", { replace: true });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setHint("Running schema, drift, and quality analysis…");
        const report = await runCompareQuality(payload.sideA, payload.sideB);
        if (!cancelled) {
          navigate("/compare/results", { replace: true, state: { report } });
        }
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : "Comparison failed.";
        if (!cancelled) {
          navigate("/compare/results", { replace: true, state: { error: msg } });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, state?.compare]);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <DashboardBackground />
      <motion.div
        className="relative z-10 flex min-h-screen flex-col items-center justify-center px-6 py-16"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45 }}
      >
        <LogoMark className="h-12 w-auto object-contain" />
        <h1 className="mt-8 text-center text-[26px] font-bold tracking-tight text-white">Comparing sources</h1>
        <p className="mt-3 max-w-md text-center text-[15px] leading-relaxed text-[#A0AEC0]">{hint}</p>
        <div className="mt-10 flex items-center gap-3 text-[14px] text-[#42A5F5]">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
          <span>This may take a minute for large tables.</span>
        </div>
      </motion.div>
    </div>
  );
}
